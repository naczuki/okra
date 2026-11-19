<script lang="ts">
	// 長文記事（NIP-23 kind:30023）の全文。本文は Markdown で表示する
	import Avatar from '../components/Avatar.svelte';
	import MarkdownBody from '../components/MarkdownBody.svelte';
	import Media from '../components/Media.svelte';
	import ReactionSummary from '../components/ReactionSummary.svelte';
	import UserName from '../components/UserName.svelte';
	import { repost } from '../nostr/actions';
	import { articleMeta, naddrOf, parseAddress } from '../nostr/article';
	import { addressCache, missingAddresses, requestAddress } from '../nostr/cache.svelte';
	import { auth } from '../stores/auth.svelte';
	import { openQuote } from '../stores/composer.svelte';
	import { openView } from '../stores/nav.svelte';
	import { errorText, fullTime, toast } from '../stores/ui.svelte';
	import ViewFrame from './ViewFrame.svelte';

	let { address, relays = [] }: { address: string; relays?: string[] } = $props();

	const parsed = $derived(parseAddress(address));
	$effect(() => {
		if (parsed) requestAddress(parsed.kind, parsed.pubkey, parsed.identifier, relays);
	});
	const event = $derived(addressCache.get(address));
	const meta = $derived(event ? articleMeta(event) : undefined);
	const updated = $derived(!!event && !!meta && event.created_at - meta.publishedAt > 60);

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
		{#if event && meta}
			<h1>{meta.title}</h1>
			<div class="byline">
				<Avatar pubkey={event.pubkey} size={32} />
				<div class="who">
					<UserName pubkey={event.pubkey} />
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
					<button type="button" onclick={doRepost}>🔁 リポスト</button>
					<button type="button" onclick={() => openQuote(event)}>引用</button>
				{/if}
				<button type="button" onclick={copyLink}>naddr をコピー</button>
				<a href="https://njump.me/{naddrOf(event)}" target="_blank" rel="noopener noreferrer">njump で開く</a>
			</footer>
			<p class="note">
				記事へのコメント（NIP-22 kind:1111）の表示と投稿にはまだ対応していません。
			</p>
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
	.note,
	.msg {
		color: var(--muted);
		font-size: 0.85rem;
	}
	.msg {
		padding: 1rem 0;
	}
</style>
