<script lang="ts">
	// Spotify・SoundCloud・Apple Music のリンク。ふだんはリンクのカード（OGP）で、ジャケットの ▶ を押したら公式プレーヤーに切り替える。
	// 押すまではプレーヤーを読み込まない（タイムラインを重くしない）。題名のところを押したら今までどおりサービスのページが開く
	import Icon from './Icon.svelte';
	import { loadOgp, type Ogp } from './LinkPreview.svelte';
	import { settings } from '../stores/settings.svelte';
	import { inThreadView } from '../stores/threadView';
	import type { MusicEmbed } from '../nostr/music';
	import { t } from '../i18n';

	let { url, music }: { url: string; music: MusicEmbed } = $props();
	let ogp = $state<Ogp | null>(null);
	let playing = $state(false);
	let imageFailed = $state(false);
	const fresh = inThreadView();
	const service = $derived(t.note.musicService[music.service]);

	$effect(() => {
		if (settings.dataSaver) return;
		let alive = true;
		loadOgp(url, fresh).then((v) => {
			if (alive) ogp = v;
		});
		return () => {
			alive = false;
		};
	});

	/** OGP が取れなかったときの題名（ホスト名を除いたパス） */
	function fallbackTitle(u: string) {
		try {
			const p = new URL(u);
			return decodeURIComponent(p.pathname).replace(/^\/|\/$/g, '') || p.host;
		} catch {
			return u;
		}
	}

	function play(e: MouseEvent) {
		// 引用カードの中では、外側のタップ（スレッドを開く）は動かさない
		e.stopPropagation();
		playing = true;
	}
</script>

{#if playing}
	<div class="player" style:height="{music.height}px">
		<iframe
			src={music.src}
			title={ogp?.title ? `${t.note.musicPlayerTip(service)}：${ogp.title}` : t.note.musicPlayerTip(service)}
			allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
			referrerpolicy="strict-origin-when-cross-origin"
		></iframe>
	</div>
{:else if settings.dataSaver}
	<!-- 通信量を抑えるモードではカード（OGP）も取らず、押したらすぐプレーヤーを開く -->
	<button class="placeholder" type="button" aria-label={t.note.musicPlay(service)} onclick={play}>
		<Icon name="music" size="1.15em" /><span>{t.note.loadPlayer}</span><small>{service}</small>
	</button>
{:else}
	<div class="card">
		<button class="art" type="button" aria-label={t.note.musicPlay(service, ogp?.title)} onclick={play}>
			{#if ogp?.image && !imageFailed}
				<img
					src={ogp.image}
					alt=""
					loading="lazy"
					referrerpolicy="no-referrer"
					onerror={() => (imageFailed = true)}
				/>
			{:else}
				<span class="noimg"><Icon name="music" size={28} /></span>
			{/if}
			<span class="play"><Icon name="play" size={20} fill /></span>
		</button>
		<a class="body" href={url} target="_blank" rel="noopener noreferrer">
			<span class="site">{ogp?.siteName ?? service}</span>
			<strong>{ogp?.title || fallbackTitle(url)}</strong>
			{#if ogp?.description}<span class="desc">{ogp.description}</span>{/if}
		</a>
	</div>
{/if}

<style>
	.card {
		display: flex;
		gap: 0.6rem;
		margin-top: 0.4rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		overflow: hidden;
		background: var(--surface-2);
	}
	.art {
		position: relative;
		flex: none;
		width: 88px;
		height: 88px;
		padding: 0;
		border: 0;
		background: var(--border);
		cursor: pointer;
	}
	.art img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.noimg {
		display: grid;
		place-items: center;
		height: 100%;
		color: var(--muted);
	}
	.play {
		position: absolute;
		inset: 0;
		margin: auto;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: rgb(0 0 0 / 0.62);
		color: #fff;
	}
	.art:hover .play,
	.art:focus-visible .play {
		background: rgb(0 0 0 / 0.85);
	}
	.art:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.5rem 0.6rem 0.5rem 0;
		min-width: 0;
		flex: 1;
		font-size: 0.85rem;
		color: inherit;
		text-decoration: none;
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
		overflow-wrap: anywhere;
	}
	.desc {
		color: var(--muted);
	}
	.player {
		margin-top: 0.4rem;
		max-width: 560px;
		border-radius: 12px;
		overflow: hidden;
		background: var(--surface-2);
	}
	iframe {
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
	}
	.placeholder {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin-top: 0.4rem;
		padding: 0.5rem 0.75rem;
		border: 1px dashed var(--border-strong);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
	.placeholder small {
		color: var(--muted);
	}
	.placeholder:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
