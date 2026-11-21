<script lang="ts">
	import Avatar from '../components/Avatar.svelte';
	import EmojiText from '../components/EmojiText.svelte';
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import { onDestroy } from 'svelte';
	import { displayName, profiles, refreshProfile, requestProfile } from '../nostr/cache.svelte';
	import { fetchLatest } from '../nostr/client';
	import { Feed } from '../nostr/feed.svelte';
	import { profileFilters, profileMediaFilters, profileReactionFilters } from '../nostr/feeds.svelte';
	import { hasMedia } from '../nostr/content';
	import { npubOf } from '../nostr/nip19';
	import { searchNotes } from '../nostr/search';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import { auth } from '../stores/auth.svelte';
	import { mutedPubkeys, muteState } from '../nostr/mutes.svelte';
	import { muteUser, unmuteUser } from '../stores/mute';
	import UserStatus from '../components/UserStatus.svelte';
	import StatusEditor from '../components/StatusEditor.svelte';
	import ZapButton from '../components/ZapButton.svelte';
	import Icon from '../components/Icon.svelte';
	import { refreshStatus, statuses } from '../nostr/statuses.svelte';
	import { isActiveStatus } from '../nostr/status';
	import { clock } from '../stores/ui.svelte';
	import { provideTimelineSource } from '../stores/timelineSource';

	let { pubkey }: { pubkey: string } = $props();

	$effect(() => requestProfile(pubkey));
	const profile = $derived(profiles.get(pubkey));
	const npub = $derived(npubOf(pubkey));
	// display_name と name が両方あって違うときは name も出す
	const handle = $derived.by(() => {
		const disp = profile?.display_name?.trim();
		const name = profile?.name?.trim();
		return disp && name && disp !== name ? name : undefined;
	});
	const isMe = $derived(auth.pubkey === pubkey);
	let statusEditorOpen = $state(false);
	const hasStatus = $derived(isActiveStatus(statuses.get(pubkey)?.general, clock.now));
	const muted = $derived(mutedPubkeys.has(pubkey));

	// その人の書き込みリレー（NIP-65）も使って投稿を探す
	let writeRelays: string[] = [];
	const feedOpts = {
		relays: () => (writeRelays.length ? writeRelays : undefined),
		withDefault: true
	};
	const feed = new Feed(() => profileFilters(pubkey), feedOpts);
	// 「前後のタイムライン」は、この人の投稿の前後（同じリレーで探す）
	provideTimelineSource(() => ({ type: 'profile', pubkey, relays: [...writeRelays] }));
	// 「メディア」タブ：その人の投稿のうち、本文に画像・動画があるもの（リレーでは絞れないので手元で絞る。
	// 1回に多めに読み、出せた件数が少なければ続けて遡る）
	const media = new Feed(() => profileMediaFilters(pubkey), {
		...feedOpts,
		accept: hasMedia,
		sparse: true,
		pageSize: 100
	});
	// 「記事」タブ：その人の長文記事（NIP-23 kind:30023）だけ
	const articles = new Feed(() => [{ kinds: [30023], authors: [pubkey] }], feedOpts);
	// 「リアクション」タブ：その人が付けたリアクション（NIP-25 kind:7）
	const reactions = new Feed(() => profileReactionFilters(pubkey), feedOpts);

	type Tab = 'notes' | 'media' | 'articles' | 'reactions';
	const TABS: { id: Tab; label: string; feed: Feed; empty: string }[] = [
		{ id: 'notes', label: '投稿', feed, empty: 'まだ何もありません' },
		{ id: 'media', label: 'メディア', feed: media, empty: '画像・動画のある投稿はまだありません' },
		{ id: 'articles', label: '記事', feed: articles, empty: '長文記事はまだありません' },
		{ id: 'reactions', label: 'リアクション', feed: reactions, empty: 'リアクションはまだありません' }
	];
	let tab = $state<Tab>('notes');
	const current = $derived(TABS.find((t) => t.id === tab) ?? TABS[0]);
	let relaysReady = $state(false);
	// 「投稿」以外のタブは、開いたときに読み込む（書き込みリレーが分かってから）。
	// 再読み込みで止めたタブも、次に開いたときにここで読み込む（「投稿」も含む）
	$effect(() => {
		if (relaysReady) void current.feed.start();
	});

	/** 画面を閉じた（閉じたあとに読み込みを始めない） */
	let closed = false;
	onDestroy(() => (closed = true));

	/** その人の書き込みリレー（NIP-65、最大4つ）を調べる。見つからなければ前の値のまま */
	async function loadWriteRelays() {
		const ev = await fetchLatest(
			{ kinds: [10002], authors: [pubkey] },
			{ relays: settings.indexRelays, withDefault: true, timeout: 5000 }
		);
		if (!ev || closed) return;
		writeRelays = ev.tags
			.filter((t) => t[0] === 'r' && t[1]?.startsWith('wss://') && (!t[2] || t[2] === 'write'))
			.map((t) => t[1])
			.slice(0, 4);
	}

	$effect(() => {
		let alive = true;
		void loadWriteRelays().finally(() => {
			if (!alive || closed) return;
			relaysReady = true;
			void feed.start();
		});
		return () => {
			alive = false;
			for (const t of TABS) t.feed.stop();
		};
	});

	/**
	 * 画面の再読み込み（引っ張って更新・ヘッダーのボタン）。ステータス・書き込みリレーを取り直し、
	 * 開いているタブを読み直す（ほかのタブは次に開いたとき）。プロフィールは、前に見つからなかった人でも
	 * その人の書き込みリレーまで探し直す。取れたプロフィールはアプリ全体で使うので、ホームなどの表示も変わる
	 */
	async function refresh() {
		const status = refreshStatus(pubkey);
		await loadWriteRelays();
		if (closed) return;
		relaysReady = true;
		for (const t of TABS) t.feed.stop();
		void current.feed.start();
		await Promise.all([refreshProfile(pubkey, writeRelays), status]);
	}

	// 個人ページ内検索（NIP-50、authors にこの人だけ）
	let query = $state('');
	let results = $state<NostrEvent[] | null>(null);
	let searching = $state(false);

	async function search(e: SubmitEvent) {
		e.preventDefault();
		if (!query.trim()) {
			results = null;
			return;
		}
		searching = true;
		try {
			results = await searchNotes(query, [pubkey]);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			searching = false;
		}
	}

	async function copyNpub() {
		try {
			await navigator.clipboard.writeText(npub);
			toast('npub をコピーしました');
		} catch {
			toast('コピーできませんでした', true);
		}
	}
</script>

<ViewFrame title={displayName(pubkey)} onrefresh={refresh}>
	<div>
		{#if profile?.banner && !settings.dataSaver}
			<img class="banner" src={profile.banner} alt="" referrerpolicy="no-referrer" />
		{/if}
		<div class="profile">
			<Avatar {pubkey} size={72} />
			<div class="names">
				<strong><EmojiText text={displayName(pubkey)} emojis={profile?.emojis} /></strong>
				{#if handle}<span class="sub">@<EmojiText text={handle} emojis={profile?.emojis} /></span>{/if}
				{#if profile?.nip05}<span class="sub">{profile.nip05}</span>{/if}
				<button type="button" class="npub" onclick={copyNpub} title="コピー">{npub.slice(0, 16)}…</button>
			</div>
			{#if auth.pubkey && !isMe}
				<div class="actions">
					<ZapButton {pubkey} variant="pill" />
					<button
						type="button"
						class="mute"
						class:on={muted}
						disabled={muteState.busy}
						onclick={() => (muted ? unmuteUser(pubkey) : muteUser(pubkey))}
						>{muted ? 'ミュート解除' : 'ミュート'}</button
					>
				</div>
			{/if}
		</div>
		<div class="status-row">
			<UserStatus {pubkey} always wrap />
			{#if isMe}
				<button type="button" class="edit-status" onclick={() => (statusEditorOpen = true)}>
					<Icon name={hasStatus ? 'pencil' : 'plus'} size="1.05em" />{hasStatus ? 'ステータスを編集' : 'ステータスを設定'}
				</button>
			{/if}
		</div>
		{#if muted}
			<p class="muted-note">この人をミュートしています。タイムラインや通知には出しません（このページでは表示します）。</p>
		{/if}
		{#if profile?.about}
			<p class="about"><EmojiText text={profile.about} emojis={profile.emojis} /></p>
		{/if}

		<form class="search" onsubmit={search}>
			<input
				type="search"
				bind:value={query}
				placeholder="この人の投稿から検索"
				aria-label="この人の投稿から検索"
				enterkeyhint="search"
			/>
			<button type="submit" disabled={searching}>検索</button>
			{#if results}
				<button type="button" class="ghost" onclick={() => ((results = null), (query = ''))}>戻す</button>
			{/if}
		</form>

		<div class="tabs" role="tablist" aria-label="表示するもの">
			{#each TABS as t (t.id)}
				<button type="button" role="tab" aria-selected={tab === t.id} onclick={() => (tab = t.id)}>{t.label}</button>
			{/each}
		</div>

		{#if results}
			{#if results.length === 0}
				<p class="msg">見つかりませんでした</p>
			{/if}
			{#each results as event (event.id)}
				<Note {event} />
			{/each}
		{:else}
			{@const shown = current.feed}
			<!-- 読み込みを始める前（書き込みリレーを調べている間）も「読み込み中」にする -->
			<FeedList
				feed={shown}
				items={shown.items}
				loading={shown.loading || !shown.started}
				exhausted={shown.exhausted}
				onmore={() => shown.loadMore()}
				empty={current.empty}
				muteExcept={pubkey}
			>
				{#snippet item(event: NostrEvent)}
					<Note {event} />
				{/snippet}
			</FeedList>
		{/if}
	</div>
</ViewFrame>

{#if isMe}
	<StatusEditor bind:open={statusEditorOpen} />
{/if}

<style>
	.banner {
		display: block;
		width: 100%;
		max-height: 160px;
		object-fit: cover;
	}
	.profile {
		display: flex;
		gap: 0.8rem;
		align-items: center;
		padding: 0.8rem 1rem 0.4rem;
	}
	.names {
		display: flex;
		flex-direction: column;
		min-width: 0;
		gap: 0.1rem;
	}
	.actions {
		margin-left: auto;
		align-self: flex-start;
		flex: none;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.4rem;
	}
	.mute {
		font: inherit;
		font-size: 0.85rem;
		padding: 0.3rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 34px;
	}
	.mute.on {
		border-color: var(--danger);
		color: var(--danger);
	}
	.mute:disabled {
		opacity: 0.5;
	}
	.status-row {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.2rem;
		padding: 0 1rem 0.4rem;
		font-size: 1.05rem;
	}
	.status-row:empty {
		display: none;
	}
	.edit-status {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font: inherit;
		font-size: 0.8rem;
		padding: 0.2rem 0.75rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 30px;
	}
	.muted-note {
		margin: 0;
		padding: 0.2rem 1rem 0.6rem;
		color: var(--muted);
		font-size: 0.85rem;
	}
	.names strong {
		font-size: 1.1rem;
		overflow-wrap: anywhere;
	}
	.sub {
		color: var(--muted);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}
	.npub {
		all: unset;
		cursor: pointer;
		color: var(--muted);
		font-size: 0.8rem;
		font-family: ui-monospace, monospace;
	}
	.about {
		margin: 0;
		padding: 0.2rem 1rem 0.6rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		font-size: 0.92rem;
	}
	.search {
		display: flex;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}
	.search input {
		flex: 1;
		min-width: 0;
		font: inherit;
		padding: 0.4rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.search button {
		font: inherit;
		padding: 0.4rem 0.9rem;
		border-radius: 10px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.search .ghost {
		background: none;
		color: var(--text);
		border: 1px solid var(--border-strong);
	}
	.tabs {
		display: flex;
		border-bottom: 1px solid var(--border);
	}
	.tabs button {
		/* 4つ並ぶので、文字数の違う見出しが狭い画面でも1行に収まるよう、文字の幅に合わせて分ける */
		flex: 1 1 auto;
		white-space: nowrap;
		font: inherit;
		padding: 0.55rem 0.4rem;
		background: none;
		border: none;
		border-bottom: 2px solid transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.tabs button[aria-selected='true'] {
		color: var(--text);
		font-weight: 600;
		border-bottom-color: var(--accent);
	}
	.msg {
		padding: 1rem;
		margin: 0;
		color: var(--muted);
	}
</style>
