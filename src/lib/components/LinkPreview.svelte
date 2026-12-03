<script lang="ts" module>
	interface Ogp {
		title?: string;
		description?: string;
		image?: string;
		siteName?: string;
	}
	/** 開きっぱなしのタブでも、相手のサイトが後から付けた OGP が出るよう、覚えておくのはこの時間まで */
	const KEEP_MS = 10 * 60 * 1000;
	const cache = new Map<string, { p: Promise<Ogp | null>; at: number }>();

	function loadOgp(url: string): Promise<Ogp | null> {
		const hit = cache.get(url);
		if (hit && Date.now() - hit.at < KEEP_MS) return hit.p;
		// /api/ogp（src/routes/api/ogp/+server.ts）。ブラウザのキャッシュはそちらの cache-control に従う
		const p = fetch(`/api/ogp?url=${encodeURIComponent(url)}`)
			.then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
			.catch(() => null);
		cache.set(url, { p, at: Date.now() });
		return p;
	}
</script>

<script lang="ts">
	import { settings } from '../stores/settings.svelte';

	let { url }: { url: string } = $props();
	let ogp = $state<Ogp | null>(null);

	$effect(() => {
		// 通信量を抑えるモードではリンクプレビューを取りに行かない
		if (settings.dataSaver) return;
		let alive = true;
		loadOgp(url).then((v) => {
			if (alive) ogp = v;
		});
		return () => {
			alive = false;
		};
	});
</script>

{#if !settings.dataSaver && ogp && (ogp.title || ogp.description)}
	<a class="card" href={url} target="_blank" rel="noopener noreferrer">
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
		border-radius: 10px;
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
