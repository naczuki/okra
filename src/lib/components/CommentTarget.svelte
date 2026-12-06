<script lang="ts">
	import Icon from './Icon.svelte';
	// NIP-22 コメント（kind:1111）の「何へのコメントか」の表示
	import { parseAddress } from '../nostr/article';
	import { addressCache, requestAddress } from '../nostr/cache.svelte';
	import { commentInfo, firstTag, isSafeUrl } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const info = $derived(commentInfo(event));
	/** 直接の返信先が記事（kind:30023） */
	const parentArticle = $derived(
		info.parentAddress?.startsWith('30023:') ? info.parentAddress : undefined
	);
	/** スレッドの元が記事で、直接の返信先は別のコメント */
	const rootArticle = $derived(
		!parentArticle && info.rootAddress?.startsWith('30023:') ? info.rootAddress : undefined
	);
	const article = $derived(parentArticle ?? rootArticle);
	const external = $derived(info.parentExternal ?? '');
	const externalIsUrl = $derived(isSafeUrl(external));

	$effect(() => {
		const parsed = article ? parseAddress(article) : undefined;
		if (parsed) requestAddress(parsed.kind, parsed.pubkey, parsed.identifier);
	});
	const articleTitle = $derived.by(() => {
		const e = article ? addressCache.get(article) : undefined;
		return e ? (firstTag(e, 'title')?.[1] ?? '') : '';
	});

	function openArticle(e: MouseEvent) {
		e.stopPropagation();
		if (article) openView({ type: 'article', address: article });
	}
</script>

<div class="target">
	{#if parentArticle}
		<button type="button" onclick={openArticle}>
			<Icon name="reply" size="1.1em" /> {t.note.commentToArticle(articleTitle)}
		</button>
	{:else if info.parentId}
		<button
			type="button"
			class="to"
			onclick={(e) => {
				e.stopPropagation();
				if (info.parentId) openView({ type: 'thread', id: info.parentId });
			}}
		>
			<Icon name="reply" size="1.1em" /> {#if info.parentPubkey}<UserName pubkey={info.parentPubkey} at />{:else}{t.note.commentToNoteFallback}{/if}<span class="suffix">{t.note.commentTo}</span>
		</button>
		{#if rootArticle}
			<button type="button" class="sub" onclick={openArticle}>
				<Icon name="article" size="1.1em" /> {t.note.commentArticleSection(articleTitle)}
			</button>
		{/if}
	{:else if external}
		{#if externalIsUrl}
			<a href={external} target="_blank" rel="noopener noreferrer" onclick={(e) => e.stopPropagation()}>
				<Icon name="link" size="1.1em" /> {t.note.commentToExternal(external.replace(/^https?:\/\//, '').slice(0, 40))}
			</a>
		{:else}
			<span><Icon name="reply" size="1.1em" /> {t.note.commentToExternal(external.slice(0, 40))}</span>
		{/if}
	{:else}
		<span><Icon name="reply" size="1.1em" /> {t.note.comment}</span>
	{/if}
</div>

<style>
	.target {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		margin: 0.1rem 0 0.25rem;
		font-size: 0.8rem;
		color: var(--muted);
		min-width: 0;
	}
	button,
	a,
	span {
		all: unset;
		cursor: pointer;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
	}
	span {
		cursor: default;
	}
	button:focus-visible,
	a:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* 「（名前） へのコメント」：名前が長いときは名前のほうを切って、「へのコメント」は残す */
	button.to {
		display: flex;
		align-items: center;
		gap: 0.25em;
		min-width: 0;
	}
	button.to :global(svg),
	button.to .suffix {
		flex: none;
	}
	.sub {
		font-size: 0.75rem;
	}
	.target :global(.name) {
		font-weight: 500;
	}
</style>
