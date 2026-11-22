<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';
	import { openImageViewer } from '../stores/imageViewer.svelte';

	let {
		url,
		type,
		gallery = [url],
		thumb = false
	}: {
		url: string;
		type: 'image' | 'video';
		/** 押したときに大きく出す画面で前後に送る画像（その投稿の画像全部） */
		gallery?: string[];
		/** 小さいサムネイル（高さ 180px まで、切らずに全体）で出す。タイムライン用 */
		thumb?: boolean;
	} = $props();

	// 通信量を抑えるモードではタップしたときだけ読み込む
	let revealed = $state(false);
	const show = $derived(!settings.dataSaver || revealed);
	const host = $derived.by(() => {
		try {
			return new URL(url).host;
		} catch {
			return '';
		}
	});

	function view(e: MouseEvent) {
		// 新しいタブで開く操作（Ctrl・⌘・Shift 付き、中ボタン）はブラウザに任せる
		if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		// 引用カードの中では、外側のタップ（スレッドを開く）は動かさない
		e.stopPropagation();
		const list = gallery.includes(url) ? gallery : [url];
		openImageViewer(list, list.indexOf(url));
	}
</script>

{#if show}
	{#if type === 'image'}
		<a class="media" class:thumb href={url} target="_blank" rel="noopener noreferrer" onclick={view}>
			<img src={url} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
		</a>
	{:else}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video
			class="media"
			src={url}
			controls
			playsinline
			preload="metadata"
			{...{ loading: 'lazy' }}
			width="640"
			height="360"
		></video>
	{/if}
{:else}
	<button class="placeholder" class:thumb type="button" onclick={() => (revealed = true)}>
		<Icon name={type === 'image' ? 'image' : 'video'} size="1.15em" />{type === 'image' ? '画像' : '動画'}を読み込む<small
			>{host}</small
		>
	</button>
{/if}

<style>
	.media {
		display: block;
		margin-top: 0.4rem;
		max-width: 100%;
	}
	video.media {
		width: 100%;
		height: auto;
		aspect-ratio: 16 / 9;
	}
	.media img,
	video.media {
		display: block;
		max-width: 100%;
		max-height: 360px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	/* タイムラインでは小さいサムネイル。切り抜かずに全体を出す（並べるのは NoteContent の .gallery） */
	.media.thumb {
		margin-top: 0;
	}
	.media.thumb img {
		width: auto;
		height: auto;
		/* 読み込む前も押せる大きさを取っておく（小さい画像は引き伸ばさずに真ん中に出す） */
		min-width: 48px;
		min-height: 48px;
		max-height: 180px;
		object-fit: scale-down;
		border-radius: 8px;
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
	.placeholder.thumb {
		margin-top: 0;
		max-width: 100%;
	}
	.placeholder small {
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
