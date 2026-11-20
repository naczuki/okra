<script lang="ts">
	import { channels, loadChannel } from '../nostr/channels.svelte';
	import { readRelays, writeRelays } from '../nostr/client';
	import { decodePointer, npubOf } from '../nostr/nip19';
	import { session, updatePinnedChannels, type PinnedChannel } from '../nostr/session.svelte';
	import { auth, login, logout } from '../stores/auth.svelte';
	import {
		DEFAULT_FALLBACK_RELAYS,
		DEFAULT_INDEX_RELAYS,
		DEFAULT_SEARCH_RELAYS,
		settings
	} from '../stores/settings.svelte';
	import { errorText, openDefaultReactionPicker, toast } from '../stores/ui.svelte';
	import ReactionContent from '../components/ReactionContent.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import Avatar from '../components/Avatar.svelte';
	import UserName from '../components/UserName.svelte';
	import { eventCache, requestEvent } from '../nostr/cache.svelte';
	import { isPrivateMute, mutedPubkeys, mutedThreads, muteState } from '../nostr/mutes.svelte';
	import { openView } from '../stores/nav.svelte';
	import { unmuteThread, unmuteUser } from '../stores/mute';

	// ---- リレー設定 ----
	function relaysToText(list: string[]) {
		return list.join('\n');
	}
	function textToRelays(text: string): string[] {
		return [
			...new Set(
				text
					.split(/\s+/)
					.map((s) => s.trim())
					.filter((s) => /^wss?:\/\/[^\s]+$/.test(s))
			)
		];
	}
	let searchText = $state(relaysToText(settings.searchRelays));
	let fallbackText = $state(relaysToText(settings.fallbackRelays));
	let indexText = $state(relaysToText(settings.indexRelays));

	function saveRelays(e: SubmitEvent) {
		e.preventDefault();
		const search = textToRelays(searchText);
		settings.searchRelays = search.length ? search : DEFAULT_SEARCH_RELAYS;
		settings.fallbackRelays = textToRelays(fallbackText);
		settings.indexRelays = textToRelays(indexText);
		searchText = relaysToText(settings.searchRelays);
		fallbackText = relaysToText(settings.fallbackRelays);
		indexText = relaysToText(settings.indexRelays);
		toast('リレー設定を保存しました');
	}

	function resetRelays() {
		searchText = relaysToText(DEFAULT_SEARCH_RELAYS);
		fallbackText = relaysToText(DEFAULT_FALLBACK_RELAYS);
		indexText = relaysToText(DEFAULT_INDEX_RELAYS);
	}

	// ---- チャンネルのピン留め（NIP-78 kind:30078 に保存して端末間で同期） ----
	let busy = $state(false);
	let channelInput = $state('');

	$effect(() => {
		for (const p of session.pinnedChannels) void loadChannel(p.id, p.relays);
		for (const id of session.publicChats) void loadChannel(id);
	});

	const pinnedIds = $derived(new Set(session.pinnedChannels.map((p) => p.id)));
	const candidates = $derived(session.publicChats.filter((id) => !pinnedIds.has(id)));

	async function change(fn: (cur: PinnedChannel[]) => PinnedChannel[], done: string) {
		busy = true;
		try {
			await updatePinnedChannels(fn);
			toast(done);
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}

	function pin(id: string, relays: string[] = []) {
		return change(
			(cur) => (cur.some((c) => c.id === id) ? cur : [...cur, { id, relays }]),
			'ピン留めしました'
		);
	}

	function unpin(id: string) {
		return change((cur) => cur.filter((c) => c.id !== id), 'ピン留めを外しました');
	}

	function move(id: string, delta: number) {
		return change((cur) => {
			const i = cur.findIndex((c) => c.id === id);
			const j = i + delta;
			if (i < 0 || j < 0 || j >= cur.length) return cur;
			const next = [...cur];
			[next[i], next[j]] = [next[j], next[i]];
			return next;
		}, '並べ替えました');
	}

	async function addFromInput(e: SubmitEvent) {
		e.preventDefault();
		const raw = channelInput.trim();
		let id: string | undefined;
		let relays: string[] = [];
		if (/^[0-9a-f]{64}$/.test(raw)) id = raw;
		else {
			const p = decodePointer(raw);
			if (p?.type === 'event') {
				id = p.id;
				relays = p.relays;
			}
		}
		if (!id) {
			toast('nevent / note / 16進のIDを入れてください', true);
			return;
		}
		const info = await loadChannel(id, relays);
		if (!info) {
			toast('チャンネル（kind:40）が見つかりませんでした', true);
			return;
		}
		await pin(id, relays.filter((r) => r.startsWith('wss://')));
		channelInput = '';
	}

	// ---- ミュート（NIP-51 kind:10000） ----
	const mutedUserList = $derived([...mutedPubkeys]);
	const mutedThreadList = $derived([...mutedThreads]);
	$effect(() => {
		for (const id of mutedThreadList) requestEvent(id);
	});
	function threadPreview(id: string): string {
		const e = eventCache.get(id);
		if (!e) return `${id.slice(0, 12)}…`;
		const text = e.content.replace(/\s+/g, ' ').trim();
		return text.length > 60 ? `${text.slice(0, 60)}…` : text || '（本文なし）';
	}

	const reading = $derived(session.ready ? readRelays() : []);
	const writing = $derived(session.ready ? writeRelays() : []);
</script>

<ViewFrame title="設定">
	<div class="settings">
		<section>
			<h3>表示</h3>
			<label class="check">
				<input type="checkbox" bind:checked={settings.dataSaver} />
				<span>
					モバイル用（通信量を抑える）
					<small>画像・動画はタップしたときだけ読み込み、アイコンとリンクプレビューは止めます。カスタム絵文字は表示します。ヘッダーのボタンでも切り替えられます。</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.mixNotificationsInHome} />
				<span>
					ホームのタイムラインに通知を混ぜる
					<small>リアクション・リプライ・メンション・リポスト・引用・ザップをホームの中にも出します。</small>
				</span>
			</label>
		</section>

		<section>
			<h3>リアクション</h3>
			{#if !auth.pubkey}
				<p class="muted">ログインすると使えます。</p>
			{:else}
				<div class="row default-reaction">
					<span>デフォルトのリアクション</span>
					<span class="current"
						><ReactionContent
							content={session.appSettings.defaultReaction.content}
							emojiUrl={session.appSettings.defaultReaction.emoji?.url}
						/></span
					>
					<button type="button" onclick={openDefaultReactionPicker}>変更</button>
				</div>
				<p class="muted small">
					リアクションのボタンを押すと、1タップでこれを送ります（もう一度押すと取り消し）。横の ＋ でほかの絵文字、▽ でリアクション・リポストの一覧を出せます。設定はアプリ専用データ（NIP-78 kind:30078）に保存し、端末間で同期します。
				</p>
			{/if}
		</section>

		<section>
			<h3>ミュート</h3>
			{#if !auth.pubkey}
				<p class="muted">ログインすると使えます。</p>
			{:else}
				<p class="muted small">
					ミュートリスト（NIP-51 kind:10000）を使い、ほかの端末やクライアントと共有します。公開・非公開の両方を読み、このアプリから追加するものは非公開（NIP-44 で暗号化）にします。ミュートは投稿の「⋯」やプロフィール画面からできます。
				</p>
				{#if muteState.privateError}
					<p class="error small">
						非公開の項目を読めませんでした：{muteState.privateError}（読めるまでは変更を保存しません）
					</p>
				{/if}
				<h4>ユーザー（{mutedUserList.length}）</h4>
				<ul class="list">
					{#each mutedUserList as pk (pk)}
						<li>
							<Avatar pubkey={pk} size={24} link />
							<span class="name"><UserName pubkey={pk} full /></span>
							<span class="badge">{isPrivateMute('p', pk) ? '非公開' : '公開'}</span>
							<button type="button" disabled={muteState.busy} onclick={() => unmuteUser(pk)}>解除</button>
						</li>
					{:else}
						<li class="muted">ありません</li>
					{/each}
				</ul>
				<h4>スレッド（{mutedThreadList.length}）</h4>
				<ul class="list">
					{#each mutedThreadList as id (id)}
						<li>
							<button type="button" class="link name" onclick={() => openView({ type: 'thread', id })}
								>{threadPreview(id)}</button
							>
							<span class="badge">{isPrivateMute('e', id) ? '非公開' : '公開'}</span>
							<button type="button" disabled={muteState.busy} onclick={() => unmuteThread(id)}>解除</button>
						</li>
					{:else}
						<li class="muted">ありません</li>
					{/each}
				</ul>
				{#if muteState.otherCount > 0}
					<p class="muted small">
						ほかのクライアントで登録したハッシュタグ・単語など {muteState.otherCount} 件は、このアプリでは使いませんが、保存するときもそのまま残します。
					</p>
				{/if}
			{/if}
		</section>

		<section>
			<h3>ピン留めチャンネル</h3>
			{#if !auth.pubkey}
				<p class="muted">ログインすると使えます。</p>
			{:else}
				<p class="muted">ピン留めはアプリ専用データ（NIP-78 kind:30078）に保存し、端末間で同期します。1チャンネル1タブで表示します。</p>
				<ul class="list">
					{#each session.pinnedChannels as p, i (p.id)}
						<li>
							<span class="name">{channels.get(p.id)?.name ?? p.id.slice(0, 12) + '…'}</span>
							<button type="button" disabled={busy || i === 0} aria-label="上へ" onclick={() => move(p.id, -1)}>↑</button>
							<button
								type="button"
								disabled={busy || i === session.pinnedChannels.length - 1}
								aria-label="下へ"
								onclick={() => move(p.id, 1)}>↓</button
							>
							<button type="button" disabled={busy} onclick={() => unpin(p.id)}>外す</button>
						</li>
					{:else}
						<li class="muted">まだありません</li>
					{/each}
				</ul>

				{#if candidates.length > 0}
					<h4>参加中のチャンネル（kind:10005）から追加</h4>
					<ul class="list">
						{#each candidates as id (id)}
							<li>
								<span class="name">{channels.get(id)?.name ?? id.slice(0, 12) + '…'}</span>
								<button type="button" disabled={busy} onclick={() => pin(id, channels.get(id)?.relays ?? [])}>ピン留め</button>
							</li>
						{/each}
					</ul>
				{/if}

				<form class="row" onsubmit={addFromInput}>
					<input
						type="text"
						bind:value={channelInput}
						placeholder="チャンネルの nevent / note / ID"
						aria-label="チャンネルの nevent / note / ID"
					/>
					<button type="submit" disabled={busy}>追加</button>
				</form>
				<p class="muted small">NIP-28 の仕様には「NIP-29を推奨」という注記があります（このアプリは NIP-28 のチャンネルを扱います）。</p>
			{/if}
		</section>

		<section>
			<h3>リレー</h3>
			{#if session.ready}
				<p class="muted small">
					使用中（{session.relaysFromList ? 'kind:10002 から' : 'kind:10002 が見つからないため代わりのリレー'}）<br />
					読み込み：{reading.join('、')}<br />
					書き込み：{writing.join('、')}
				</p>
			{/if}
			<form class="relays" onsubmit={saveRelays}>
				<label>
					検索リレー（NIP-50、1行に1つ）
					<textarea rows="3" bind:value={searchText}></textarea>
				</label>
				<label>
					kind:10002 が見つからないときに使うリレー
					<textarea rows="3" bind:value={fallbackText}></textarea>
				</label>
				<label>
					プロフィール・フォロー・リレーリストを探すリレー
					<textarea rows="2" bind:value={indexText}></textarea>
				</label>
				<div class="row">
					<button type="submit">保存</button>
					<button type="button" class="ghost" onclick={resetRelays}>初期値に戻す</button>
				</div>
				<p class="muted small">読み込み・書き込みリレーの変更は次回ログイン時から反映されます。</p>
			</form>
		</section>

		<section>
			<h3>アカウント</h3>
			{#if auth.pubkey}
				<p class="npub">{npubOf(auth.pubkey)}</p>
				<p class="muted small">ログイン方法：{auth.method || '不明'}（nostr-login）</p>
				<button type="button" onclick={logout}>ログアウト</button>
			{:else}
				<button type="button" onclick={login}>ログイン</button>
			{/if}
		</section>
	</div>
</ViewFrame>

<style>
	.settings {
		padding: 0 1rem 4rem;
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	.settings :global(*) {
		min-width: 0;
		max-width: 100%;
	}
	section {
		padding: 1rem 0;
		border-bottom: 1px solid var(--border);
	}
	h3 {
		margin: 0 0 0.6rem;
		font-size: 1rem;
	}
	h4 {
		margin: 0.8rem 0 0.4rem;
		font-size: 0.9rem;
	}
	.check {
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
		margin: 0.5rem 0;
	}
	.check input {
		margin-top: 0.3rem;
		width: 1.1rem;
		height: 1.1rem;
		accent-color: var(--accent);
	}
	.check small {
		display: block;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}
	.list {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		display: grid;
		gap: 0.35rem;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
	.row input {
		flex: 1;
		min-width: 0;
	}
	input[type='text'],
	textarea {
		font: inherit;
		font-size: 0.9rem;
		padding: 0.4rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		width: 100%;
		box-sizing: border-box;
	}
	textarea {
		font-family: ui-monospace, monospace;
		resize: vertical;
	}
	.relays {
		display: grid;
		gap: 0.6rem;
	}
	.relays label {
		display: grid;
		gap: 0.2rem;
		font-size: 0.85rem;
	}
	button {
		font: inherit;
		padding: 0.35rem 0.8rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 36px;
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.ghost {
		border-color: transparent;
	}
	.default-reaction {
		align-items: center;
	}
	.default-reaction .current {
		font-size: 1.4rem;
		margin-left: auto;
	}
	.default-reaction .current :global(.custom-emoji) {
		height: 1.6rem;
	}
	.error {
		color: var(--danger);
	}
	.badge {
		flex: none;
		font-size: 0.75rem;
		padding: 0.05rem 0.5rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		color: var(--muted);
	}
	.link {
		all: unset;
		cursor: pointer;
		font-size: 0.9rem;
	}
	.link:hover {
		text-decoration: underline;
	}
	.npub {
		font-family: ui-monospace, monospace;
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}
</style>
