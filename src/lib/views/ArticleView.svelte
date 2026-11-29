<script lang="ts">
	// 長文記事（NIP-23 kind:30023）の全文。本文は Markdown で表示する
	import Avatar from '../components/Avatar.svelte';
	import Icon from '../components/Icon.svelte';
	import MarkdownBody from '../components/MarkdownBody.svelte';
	import Media from '../components/Media.svelte';
	import ReactionSummary from '../components/ReactionSummary.svelte';
	import UserName from '../components/UserName.svelte';
	import { repost } from '../nostr/actions';
	import { articleMeta, naddrOf, parseAddress } from '../nostr/article';
	import { addressCache, missingAddresses, putEvent, requestAddress } from '../nostr/cache.svelte';
	import { clientName } from '../nostr/tags';
	import { auth } from '../stores/auth.svelte';
	import { openQuote } from '../stores/composer.svelte';
	import { openView } from '../stores/nav.svelte';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { errorText, fullTime, toast } from '../stores/ui.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import Note from '../components/Note.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { deleteEvents, isDeleted } from '../nostr/deletions.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { mutedPubkeys, muteState } from '../nostr/mutes.svelte';
	import { muteUser, unmuteUser } from '../stores/mute';
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import { timelineSourceGetter } from '../stores/timelineSource';
	import BookmarkMenuItems from '../components/BookmarkMenuItems.svelte';
	import MenuItem from '../components/MenuItem.svelte';
	import MenuSection from '../components/MenuSection.svelte';
	import PopupMenu from '../components/PopupMenu.svelte';

	let { address, relays = [] }: { address: string; relays?: string[] } = $props();

	const parsed = $derived(parseAddress(address));
	$effect(() => {
		if (parsed) requestAddress(parsed.kind, parsed.pubkey, parsed.identifier, relays);
	});
	const event = $derived(addressCache.get(address));
	const meta = $derived(event ? articleMeta(event) : undefined);
	const updated = $derived(!!event && !!meta && event.created_at - meta.publishedAt > 60);
	const mine = $derived(!!event && event.pubkey === auth.pubkey);
	// 送ったクライアントの名前（NIP-89 の client タグ）。投稿と同じく、ボタンの行の下に「via 〇〇」で出す
	const via = $derived(event ? clientName(event) : undefined);
	// 自分がリポストした記事は、リポストのボタンに色を付ける
	const reposted = $derived(!!event && !!auth.pubkey && repostedByMe(reactionKey(event)));
	const repostLabel = $derived(reposted ? 'リポスト済み・引用' : 'リポスト・引用');
	// ボタンの行は投稿（Note）と同じ：「リポスト・引用」「リアクション・zap・▽（一覧）」と、右端の「その他」。
	// 「リポスト・引用」と「その他」は、ボタンのそばに浮かせたメニュー（PopupMenu）で出す
	const uid = $props.id();
	let repostOpen = $state(false);
	let repostButton = $state<HTMLElement>();
	let moreOpen = $state(false);
	let moreButton = $state<HTMLElement>();
	const userMuted = $derived(!!event && mutedPubkeys.has(event.pubkey));

	// 前後のタイムライン：この画面はどのタイムラインにも属さないので、投稿のスレッド画面と同じくホーム
	const timelineSource = timelineSourceGetter();
	function openAround() {
		if (!event) return;
		putEvent(event);
		openView({ type: 'around', id: event.id, at: event.created_at, source: $state.snapshot(timelineSource()) });
	}

	function toggleUserMute() {
		if (!event) return;
		void (userMuted ? unmuteUser(event.pubkey) : muteUser(event.pubkey));
	}

	// コメント（NIP-22 kind:1111）：スレッドの元（A タグ）がこの記事のもの。古い順に出す
	const comments = new Feed(() => [{ kinds: [1111], '#A': [address] }], {
		relays: () => (relays.length ? relays : undefined),
		withDefault: true,
		pageSize: 200,
		noPaging: true
	});
	$effect(() => {
		void comments.start();
		return () => comments.stop();
	});
	const commentList = $derived(
		comments.items.filter((c) => !isDeleted(c) && !mutedPubkeys.has(c.pubkey)).toReversed()
	);

	async function remove() {
		if (!event) return;
		moreOpen = false;
		const ok = await confirmAction({
			title: 'この記事を削除しますか？',
			message: '削除要求（NIP-09）を送信します。リレーやほかのクライアントによっては残ることがあります。',
			okLabel: '削除する',
			danger: true
		});
		if (!ok) return;
		try {
			await deleteEvents([event]);
			toast('記事を削除しました');
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function doRepost() {
		if (!event) return;
		repostOpen = false;
		try {
			await repost(event);
			toast('リポストしました');
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function copyLink() {
		if (!event) return;
		moreOpen = false;
		try {
			await navigator.clipboard.writeText(`nostr:${naddrOf(event)}`);
			toast('naddr をコピーしました');
		} catch {
			toast('コピーできませんでした', true);
		}
	}
</script>

<ViewFrame title={meta?.title ?? '記事'}>
	<div class="article">
		{#if event && isDeleted(event)}
			<p class="msg">この記事は削除されました</p>
		{:else if event && meta}
			<h1>{meta.title}</h1>
			<div class="byline">
				<Avatar pubkey={event.pubkey} seenIn={event.id} size={32} link />
				<div class="who">
					<UserName pubkey={event.pubkey} seenIn={event.id} full />
					<span class="date">
						{fullTime(meta.publishedAt)}{#if updated}（更新 {fullTime(event.created_at)}）{/if}
					</span>
				</div>
			</div>
			{#if meta.topics.length > 0}
				<p class="topics">
					{#each meta.topics as t (t)}
						<button type="button" onclick={() => openView({ type: 'search', query: `#${t}` })}>#{t}</button>
					{/each}
				</p>
			{/if}
			{#if meta.image}
				<div class="hero"><Media url={meta.image} type="image" /></div>
			{/if}
			<MarkdownBody content={event.content} />

			{#if auth.pubkey}
				<footer>
					<button
						bind:this={repostButton}
						type="button"
						class:reposted
						aria-label={repostLabel}
						title={repostLabel}
						aria-expanded={repostOpen}
						popovertarget="{uid}-repost"><Icon name="repost" /></button
					>
					<PopupMenu id="{uid}-repost" anchor={repostButton} bind:open={repostOpen} label="リポスト・引用">
						<MenuItem icon="repost" onclick={doRepost}>リポスト</MenuItem>
						<MenuItem icon="quote" onclick={() => openQuote(event)}>引用</MenuItem>
					</PopupMenu>
					<!-- 投稿と同じく「リアクション・zap・▽（一覧）」。スレッド画面で開いた投稿と同じく、一覧を最初から開く -->
					<ReactionSummary {event} zap open />
					<button
						bind:this={moreButton}
						type="button"
						class="more"
						aria-label="その他"
						title="その他"
						aria-expanded={moreOpen}
						popovertarget="{uid}-more"><Icon name="more" /></button
					>
					<PopupMenu id="{uid}-more" anchor={moreButton} bind:open={moreOpen} label="その他">
						<MenuItem icon="around" onclick={openAround}>前後のタイムラインを表示</MenuItem>
						<MenuItem icon="copy" onclick={copyLink}>naddr をコピー</MenuItem>
						<MenuItem icon="code" onclick={() => showEventInfo(event)}>JSON・リレー</MenuItem>
						<MenuItem icon="external" href="https://njump.me/{naddrOf(event)}">njump で開く</MenuItem>
						<!-- ブックマーク（NIP-51 kind:10003 の a タグ） -->
						<BookmarkMenuItems {event} />
						{#if mine}
							<MenuItem icon="trash" danger onclick={remove}>削除</MenuItem>
						{:else}
							<MenuSection title="ミュート">
								<MenuItem icon="mute" disabled={muteState.busy} onclick={toggleUserMute}
									>{userMuted ? 'ユーザーのミュートを解除' : 'ユーザーをミュート'}</MenuItem
								>
							</MenuSection>
						{/if}
					</PopupMenu>
				</footer>
			{:else}
				<!-- ログインしていないとき（URL で開いて読むだけのとき）は「その他」の読むだけの項目だけ出す -->
				<footer>
					<button
						bind:this={moreButton}
						type="button"
						class="more"
						aria-label="その他"
						title="その他"
						aria-expanded={moreOpen}
						popovertarget="{uid}-more"><Icon name="more" /></button
					>
					<PopupMenu id="{uid}-more" anchor={moreButton} bind:open={moreOpen} label="その他">
						<MenuItem icon="copy" onclick={copyLink}>naddr をコピー</MenuItem>
						<MenuItem icon="code" onclick={() => showEventInfo(event)}>JSON・リレー</MenuItem>
						<MenuItem icon="external" href="https://njump.me/{naddrOf(event)}">njump で開く</MenuItem>
					</PopupMenu>
				</footer>
			{/if}
			<!-- via（クライアント名）。投稿と同じく、ボタンの行の下に右寄せで出す -->
			{#if via}<p class="via-line" title="via {via}">via {via}</p>{/if}
			<section class="comments" aria-label="コメント">
				<h2>コメント {commentList.length > 0 ? commentList.length : ''}</h2>
				{#each commentList as c (c.id)}
					<Note event={c} />
				{:else}
					<p class="note">{comments.loading ? '読み込み中…' : 'まだコメントがありません'}</p>
				{/each}
				<p class="note">
					コメントの表示にのみ対応しています。投稿にはまだ対応していません。
				</p>
			</section>
		{:else if missingAddresses.has(address) || !parsed}
			<p class="msg">記事が見つかりませんでした</p>
		{:else}
			<p class="msg">記事を読み込み中…</p>
		{/if}
	</div>
</ViewFrame>

<style>
	.article {
		padding: 1rem 1.1rem 5rem;
	}
	h1 {
		margin: 0.2rem 0 0.8rem;
		font-size: 1.5rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.byline {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.who {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.date {
		color: var(--muted);
		font-size: 0.8rem;
	}
	.topics {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.6rem 0 0;
	}
	.topics button {
		all: unset;
		cursor: pointer;
		color: var(--link);
		font-size: 0.85rem;
	}
	.hero {
		margin-top: 0.8rem;
	}
	.hero :global(img) {
		max-height: 320px;
		width: 100%;
		object-fit: cover;
	}
	/* ボタンの行は投稿（Note）と同じ見た目。本文が長いので、本文との間に線を引く */
	footer {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		flex-wrap: wrap;
		margin-top: 1.5rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--border);
	}
	footer > button {
		display: inline-flex;
		align-items: center;
		font: inherit;
		background: none;
		border: 1px solid transparent;
		border-radius: 999px;
		padding: 0.15rem 0.55rem;
		min-height: 32px;
		cursor: pointer;
		color: var(--muted);
	}
	footer > button:hover {
		background: var(--surface-2);
	}
	/* メニューを開いているボタン（どのメニューが開いているか分かるように） */
	footer > button[aria-expanded='true'] {
		background: var(--surface-2);
		border-color: var(--border-strong);
		color: var(--text);
	}
	/* 自分がリポストした記事 */
	footer > button.reposted {
		color: var(--accent);
		border-color: var(--accent);
	}
	footer > .more {
		margin-left: auto;
	}
	/* via はボタンの行の右下。長いときは見た目だけ「…」にする（文字列は切らない） */
	.via-line {
		margin: 0.1rem 0 0;
		text-align: right;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 0.72rem;
		line-height: 1.3;
	}
	.comments {
		margin: 1.5rem -1.1rem 0;
		border-top: 1px solid var(--border);
	}
	.comments h2 {
		margin: 0;
		padding: 0.8rem 1.1rem 0.4rem;
		font-size: 1rem;
	}
	.comments .note {
		padding: 0 1.1rem;
	}
	.note,
	.msg {
		color: var(--muted);
		font-size: 0.85rem;
	}
	.msg {
		padding: 1rem 0;
	}
</style>
