<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';
	import {
		youtubeEmbedUrl,
		youtubeInfo,
		youtubeThumbnail,
		type YouTubeInfo,
		type YouTubeVideo
	} from '../nostr/youtube';
	import { t } from '../i18n';

	let { video }: { video: YouTubeVideo } = $props();

	// 最初はサムネイルだけ出し、押したらプレーヤーを読み込んで再生する（タイムラインを重くしない）
	let playing = $state(false);
	let thumbFailed = $state(false);
	// 高画質のサムネが無かったら hqdefault に戻す
	let thumbFallback = $state(false);

	function thumbError() {
		if (thumbFallback) thumbFailed = true;
		else thumbFallback = true;
	}
	// 無い動画では 120×90 の灰色の画像が返ることがあるので、小さすぎたら無いとみなす
	function thumbLoad(e: Event) {
		if (!thumbFallback && (e.currentTarget as HTMLImageElement).naturalWidth <= 120) thumbFallback = true;
	}
	// タイトルとチャンネル名（取れなければサムネだけ）
	let info = $state<YouTubeInfo | undefined>();

	$effect(() => {
		const v = video;
		let alive = true;
		info = undefined;
		youtubeInfo(v).then((i) => {
			if (alive) info = i;
		});
		return () => {
			alive = false;
		};
	});

	function play(e: MouseEvent) {
		// 引用カードの中では、外側のタップ（スレッドを開く）は動かさない
		e.stopPropagation();
		playing = true;
	}
</script>

{#snippet band()}
	{#if info}
		<span class="band">
			<strong>{info.title}</strong>
			<span class="site">{t.note.youtubeSite}{#if info.author}&nbsp;· {info.author}{/if}</span>
		</span>
	{/if}
{/snippet}

{#if playing}
	<div class="youtube" class:short={video.short}>
		<div class="frame">
			<!-- YouTube は埋め込み側に HTTP Referer を求める（無いと error 153）。アプリのオリジンだけ送る -->
			<iframe
				src={youtubeEmbedUrl(video)}
				title={info ? info.title : t.note.youtubeTip}
				allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
				referrerpolicy="strict-origin-when-cross-origin"
				allowfullscreen
			></iframe>
		</div>
		{@render band()}
	</div>
{:else if settings.dataSaver}
	<!-- 通信量を抑えるモードではサムネイルも読み込まず、押したらすぐプレーヤーを開く（タイトルは小さな JSON なので取る） -->
	<button class="placeholder" type="button" onclick={play}>
		<Icon name="video" size="1.15em" /><span class="ph-text"
			>{t.note.loadVideo}{#if info}<span class="ph-title">{info.title}</span>{/if}</span
		><small>YouTube</small>
	</button>
{:else}
	<button
		class="youtube poster"
		class:short={video.short}
		type="button"
		aria-label={info ? t.note.youtubePlayTitled(info.title) : t.note.youtubePlay}
		onclick={play}
	>
		<span class="frame">
			{#if !thumbFailed}
				<img
					src={youtubeThumbnail(video, thumbFallback)}
					alt=""
					loading="lazy"
					decoding="async"
					referrerpolicy="no-referrer"
					onload={thumbLoad}
					onerror={thumbError}
				/>
			{/if}
			<span class="play"><Icon name="play" size={26} fill /></span>
		</span>
		{@render band()}
	</button>
{/if}

<style>
	.youtube {
		display: block;
		position: relative;
		width: 100%;
		max-width: 560px;
		margin-top: 0.4rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		overflow: hidden;
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
	}
	.frame {
		display: block;
		position: relative;
		aspect-ratio: 16 / 9;
		background: #000;
	}
	/* ショート動画は縦長 */
	.youtube.short {
		max-width: 240px;
	}
	.short .frame {
		aspect-ratio: 9 / 16;
	}
	/* サムネの下の帯（リンクのカードと同じ色・字の大きさ） */
	.band {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: 0.45rem 0.6rem;
		border-top: 1px solid var(--border);
		font-size: 0.85rem;
		line-height: 1.4;
	}
	.band strong {
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		overflow-wrap: anywhere;
	}
	.site {
		color: var(--muted);
		font-size: 0.75rem;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	iframe {
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
	}
	.poster {
		padding: 0;
		font: inherit;
		cursor: pointer;
	}
	.poster img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.play {
		position: absolute;
		inset: 0;
		margin: auto;
		display: grid;
		place-items: center;
		width: 60px;
		height: 42px;
		border-radius: var(--r-s);
		background: rgb(0 0 0 / 0.65);
		color: #fff;
	}
	.poster:hover .play,
	.poster:focus-visible .play {
		background: rgb(0 0 0 / 0.85);
	}
	.poster:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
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
	.ph-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
		text-align: left;
	}
	.ph-title {
		font-size: 0.85rem;
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		overflow-wrap: anywhere;
	}
</style>
