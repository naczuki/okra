<script lang="ts">
	// 長文記事（NIP-23 kind:30023）の全文。本文は Markdown で表示する
	import ArticleActions from '../components/ArticleActions.svelte';
	import Avatar from '../components/Avatar.svelte';
	import Icon from '../components/Icon.svelte';
	import MarkdownBody from '../components/MarkdownBody.svelte';
	import Media from '../components/Media.svelte';
	import UserName from '../components/UserName.svelte';
	import { articleContent, articleMeta, matometrUrl, parseAddress } from '../nostr/article';
	import { addressCache, missingAddresses, refreshAddress, requestAddress } from '../nostr/cache.svelte';
	import { openView } from '../stores/nav.svelte';
	import { pauseWhenCovered } from '../stores/covered.svelte';
	import { fullTime } from '../stores/ui.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import ItemBoundary from '../components/ItemBoundary.svelte';
	import Note from '../components/Note.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import { isTextMuted, mutedPubkeys } from '../nostr/mutes.svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import type { NostrEvent } from '../nostr/types';
	import { t } from '../i18n';

	let { address, relays = [] }: { address: string; relays?: string[] } = $props();

	const parsed = $derived(parseAddress(address));
	$effect(() => {
		if (parsed) requestAddress(parsed.kind, parsed.pubkey, parsed.identifier, relays);
	});
	const event = $derived(addressCache.get(address));
	const meta = $derived(event ? articleMeta(event) : undefined);
	// まとめたー・nosli のまとめ（t タグ）なら、名前の行の右端に「まとめたーで開く」を出す
	const matometr = $derived(event && !isDeleted(event) ? matometrUrl(event) : undefined);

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
	pauseWhenCovered(comments);
	// 読み直す前に出ていたコメント（読み直している間も消さずに出しておく）
	const kept = new SvelteMap<string, NostrEvent>();
	const commentList = $derived.by(() => {
		const all = new Map(kept);
		for (const c of comments.items) all.set(c.id, c);
		return [...all.values()]
			.filter((c) => !isDeleted(c) && !mutedPubkeys.has(c.pubkey) && !isTextMuted(c))
			.sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
	});

	/** 読み直す（引っ張って更新）。記事（書き直された新しい版も）とコメントを取り直す */
	async function refresh() {
		if (!parsed) return;
		for (const c of comments.items) kept.set(c.id, c);
		await Promise.all([
			refreshAddress(parsed.kind, parsed.pubkey, parsed.identifier, relays),
			comments.restart()
		]);
	}
</script>

<ViewFrame title={meta?.title ?? t.views.article} onrefresh={refresh}>
	<div class="article">
		{#if event && isDeleted(event)}
			<p class="msg">{t.views.articleDeleted}</p>
		{:else if event && meta}
			<h1>{meta.title}</h1>
			<div class="byline">
				<Avatar pubkey={event.pubkey} seenIn={event.id} size={32} link />
				<div class="who">
					<UserName pubkey={event.pubkey} seenIn={event.id} full />
					<span class="date">
						{fullTime(meta.publishedAt)}{#if meta.updatedAt}{t.views.articleUpdated(fullTime(meta.updatedAt))}{/if}
					</span>
				</div>
				<!-- 目立たせない：名前の行の右端に小さく置く -->
				{#if matometr}
					<a class="matometr" href={matometr} target="_blank" rel="noopener noreferrer"
						>{t.views.openInMatometr}<Icon name="external" size={14} /></a
					>
				{/if}
			</div>
			{#if meta.topics.length > 0}
				<p class="topics">
					{#each meta.topics as t (t)}
						<button type="button" onclick={() => openView({ type: 'search', query: `#${t}` })}>#{t}</button>
					{/each}
				</p>
			{/if}
			{#if meta.image}
				<div class="hero"><Media url={meta.image} type="image" alts={{ [meta.image]: t.views.articleImage }} altMark={false} /></div>
			{/if}
			<MarkdownBody content={articleContent(event)} />

			<!-- ボタンの行は投稿と同じ（ArticleActions）。スレッド画面で開いた投稿と同じく、一覧（▽）を最初から開く -->
			<div class="actions"><ArticleActions {event} open /></div>
			<section class="comments" aria-label={t.views.comments}>
				<h2>{t.views.comments} {commentList.length > 0 ? commentList.length : ''}</h2>
				{#each commentList as c (c.id)}
					<ItemBoundary><Note event={c} /></ItemBoundary>
				{:else}
					<p class="note">{comments.loading ? t.common.loading : t.views.noComments}</p>
				{/each}
			</section>
		{:else if missingAddresses.has(address) || !parsed}
			<p class="msg">{t.views.articleNotFound}</p>
		{:else}
			<p class="msg">{t.views.articleLoading}</p>
		{/if}
	</div>
</ViewFrame>

<style>
	.matometr {
		margin-left: auto;
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.3rem 0.2rem;
		color: var(--muted);
		font-size: 0.8rem;
		text-decoration: none;
		white-space: nowrap;
	}
	.matometr:hover {
		color: var(--link);
		text-decoration: underline;
	}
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
	.topics button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.hero {
		margin-top: 0.8rem;
	}
	.hero :global(img) {
		max-height: 320px;
		width: 100%;
		object-fit: cover;
	}
	/* 本文が長いので、ボタンの行との間に線を引く */
	.actions {
		margin-top: 1.5rem;
		padding-top: 0.15rem;
		border-top: 1px solid var(--border);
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
