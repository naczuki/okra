<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';

	let { url, type }: { url: string; type: 'image' | 'video' } = $props();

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
</script>

{#if show}
	{#if type === 'image'}
		<a class="media" href={url} target="_blank" rel="noopener noreferrer">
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
	<button class="placeholder" type="button" onclick={() => (revealed = true)}>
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
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
