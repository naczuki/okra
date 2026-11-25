<script lang="ts">
	// 長文記事（NIP-23 kind:30023）の全文。本文は Markdown で表示する
	import Avatar from '../components/Avatar.svelte';
	import Icon from '../components/Icon.svelte';
	import MarkdownBody from '../components/MarkdownBody.svelte';
	import Media from '../components/Media.svelte';
	import ReactionSummary from '../components/ReactionSummary.svelte';
	import UserName from '../components/UserName.svelte';
	import ZapButton from '../components/ZapButton.svelte';
	import { repost } from '../nostr/actions';
	import { articleMeta, naddrOf, parseAddress } from '../nostr/article';
	import { addressCache, missingAddresses, requestAddress } from '../nostr/cache.svelte';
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
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import { isBookmarked } from '../nostr/bookmarks.svelte';
	import BookmarkMenuItems from '../components/BookmarkMenuItems.svelte';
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
	// 自分がリポストした記事は、リポストのボタンに色を付ける
	const reposted = $derived(!!event && !!auth.pubkey && repostedByMe(reactionKey(event)));
	// ブックマーク（NIP-51 kind:10003 の a タグ）。公開・非公開を選ぶので、ボタンのそばにメニューを出す
	const uid = $props.id();
	let bookmarkOpen = $state(false);
	let bookmarkButton = $state<HTMLElement>();
	const bookmarked = $derived(!!event && isBookmarked(event));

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
		const ok = await confirmAction({
			title: 'この記事を削除しますか？',
			message: '削除要求（NIP-09）を送ります。リレーやほかのクライアントによっては残ることがあります。',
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
		try {
			await repost(event);
			toast('リポストしました');
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function copyLink() {
		if (!event) return;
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

			<footer>
				{#if auth.pubkey}
					<ReactionSummary {event} />
					<button type="button" class="with-icon" class:reposted onclick={doRepost}
						><Icon name="repost" size="1.15em" /> {reposted ? 'リポスト済み' : 'リポスト'}</button
					>
					<button type="button" onclick={() => openQuote(event)}>引用</button>
					<button
						bind:this={bookmarkButton}
						type="button"
						class="with-icon"
						class:reposted={bookmarked}
						aria-expanded={bookmarkOpen}
						popovertarget="{uid}-bookmark"
						><Icon name="bookmark" size="1.1em" /> {bookmarked ? 'ブックマーク済み' : 'ブックマーク'}</button
					>
					<PopupMenu id="{uid}-bookmark" anchor={bookmarkButton} bind:open={bookmarkOpen} label="ブックマーク">
						<BookmarkMenuItems {event} />
					</PopupMenu>
					<ZapButton {event} variant="pill" />
				{/if}
				<button type="button" onclick={copyLink}>naddr をコピー</button>
				<button type="button" onclick={() => showEventInfo(event)}>JSON</button>
				{#if mine}
					<button type="button" class="danger" onclick={remove}>削除</button>
				{/if}
				<a href="https://njump.me/{naddrOf(event)}" target="_blank" rel="noopener noreferrer">njump で開く</a>
			</footer>
			<section class="comments" aria-label="コメント">
				<h2>コメント {commentList.length > 0 ? commentList.length : ''}</h2>
				{#each commentList as c (c.id)}
					<Note event={c} />
				{:else}
					<p class="note">{comments.loading ? '読み込み中…' : 'まだコメントはありません'}</p>
				{/each}
				<p class="note">
					記事への新しいコメントはまだ書けません（コメントへの返信は、各コメントのリプライ
					<Icon name="reply" size="1.1em" /> からできます）。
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
	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-top: 1.5rem;
		padding-top: 0.8rem;
		border-top: 1px solid var(--border);
	}
	footer > button.with-icon {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	footer > button,
	footer > a {
		font: inherit;
		font-size: 0.9rem;
		padding: 0.3rem 0.8rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		text-decoration: none;
	}
	footer > button.danger {
		color: var(--danger);
		border-color: var(--danger);
	}
	footer > button.reposted {
		color: var(--accent);
		border-color: var(--accent);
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
