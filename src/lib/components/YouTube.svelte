<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';
	import { youtubeEmbedUrl, youtubeThumbnail, type YouTubeVideo } from '../nostr/youtube';
	import { t } from '../i18n';

	let { video }: { video: YouTubeVideo } = $props();

	// 最初はサムネイルだけ出し、押したらプレーヤーを読み込んで再生する（タイムラインを重くしない）
	let playing = $state(false);
	let thumbFailed = $state(false);

	function play(e: MouseEvent) {
		// 引用カードの中では、外側のタップ（スレッドを開く）は動かさない
		e.stopPropagation();
		playing = true;
	}
</script>

{#if playing}
	<div class="youtube" class:short={video.short}>
		<!-- YouTube は埋め込み側に HTTP Referer を求める（無いと error 153）。アプリのオリジンだけ送る -->
		<iframe
			src={youtubeEmbedUrl(video)}
			title={t.note.youtubeTip}
			allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
			referrerpolicy="strict-origin-when-cross-origin"
			allowfullscreen
		></iframe>
	</div>
{:else if settings.dataSaver}
	<!-- 通信量を抑えるモードではサムネイルも読み込まず、押したらすぐプレーヤーを開く -->
	<button class="placeholder" type="button" onclick={play}>
		<Icon name="video" size="1.15em" />{t.note.loadVideo}<small>YouTube</small>
	</button>
{:else}
	<button
		class="youtube poster"
		class:short={video.short}
		type="button"
		aria-label={t.note.youtubePlay}
		onclick={play}
	>
		{#if !thumbFailed}
			<img
				src={youtubeThumbnail(video)}
				alt=""
				loading="lazy"
				decoding="async"
				referrerpolicy="no-referrer"
				onerror={() => (thumbFailed = true)}
			/>
		{/if}
		<span class="play"><Icon name="play" size={26} fill /></span>
	</button>
{/if}

<style>
	.youtube {
		display: block;
		position: relative;
		width: 100%;
		max-width: 560px;
		aspect-ratio: 16 / 9;
		margin-top: 0.4rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		overflow: hidden;
		background: #000;
	}
	/* ショート動画は縦長 */
	.youtube.short {
		max-width: 240px;
		aspect-ratio: 9 / 16;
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
		border-radius: 12px;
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
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
	.placeholder small {
		color: var(--muted);
	}
</style>
