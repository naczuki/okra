<script lang="ts" module>
	export interface Ogp {
		title?: string;
		description?: string;
		image?: string;
		siteName?: string;
	}
	/** 開きっぱなしのタブでも、相手のサイトが後から付けた OGP が出るよう、覚えておくのはこの時間まで */
	const KEEP_MS = 10 * 60 * 1000;
	const cache = new Map<string, { p: Promise<Ogp | null>; at: number }>();

	/** fresh: 覚えている結果を使わず取り直す（スレッド画面。開き直したりリロードしたりすれば最新になる） */
	export function loadOgp(url: string, fresh = false): Promise<Ogp | null> {
		const hit = cache.get(url);
		if (!fresh && hit && Date.now() - hit.at < KEEP_MS) return hit.p;
		// /api/ogp（src/routes/api/ogp/+server.ts）。ブラウザのキャッシュはそちらの cache-control に従う
		const p = fetch(`/api/ogp?url=${encodeURIComponent(url)}`, fresh ? { cache: 'no-cache' } : undefined)
			.then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
			.catch(() => null);
		cache.set(url, { p, at: Date.now() });
		return p;
	}
</script>

<script lang="ts">
	import { openOkraLink } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import { inThreadView } from '../stores/threadView';

	let { url }: { url: string } = $props();
	let ogp = $state<Ogp | null>(null);
	// スレッド画面（投稿を開いた画面）では毎回取り直す。相手のサイトが OGP を直した直後でも、開けば出る
	const fresh = inThreadView();

	$effect(() => {
		// 通信量を抑えるモードではリンクプレビューを取りに行かない
		if (settings.dataSaver) return;
		let alive = true;
		loadOgp(url, fresh).then((v) => {
			if (alive) ogp = v;
		});
		return () => {
			alive = false;
		};
	});
</script>

{#if !settings.dataSaver && ogp && (ogp.title || ogp.description)}
	<a
		class="card"
		href={url}
		target="_blank"
		rel="noopener noreferrer"
		onclick={(e) => {
			// okra 自身のリンク（/nozoku・/npub1… など）は新しいタブではなくこの画面の中で開く
			if (!e.ctrlKey && !e.metaKey && !e.shiftKey && openOkraLink(url)) e.preventDefault();
		}}
	>
		{#if ogp.image}
			<img src={ogp.image} alt="" loading="lazy" referrerpolicy="no-referrer" />
		{/if}
		<span class="body">
			<span class="site">{ogp.siteName ?? new URL(url).host}</span>
			{#if ogp.title}<strong>{ogp.title}</strong>{/if}
			{#if ogp.description}<span class="desc">{ogp.description}</span>{/if}
		</span>
	</a>
{/if}

<style>
	.card {
		display: flex;
		gap: 0.6rem;
		margin-top: 0.4rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		overflow: hidden;
		color: inherit;
		text-decoration: none;
		background: var(--surface-2);
	}
	img {
		width: 88px;
		height: 88px;
		object-fit: cover;
		flex: none;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.5rem 0.6rem 0.5rem 0;
		min-width: 0;
		font-size: 0.85rem;
	}
	.body:first-child {
		padding-left: 0.6rem;
	}
	.site {
		color: var(--muted);
		font-size: 0.75rem;
	}
	strong,
	.desc {
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 2;
		-webkit-line-clamp: 2;
	}
	.desc {
		color: var(--muted);
	}
</style>
