<script lang="ts">
	// バッジ（NIP-58）の画像。画像が無い・読み込めない・通信量を抑えるモードのときはメダルのアイコンを出す
	import { settings } from '../stores/settings.svelte';
	import Icon from './Icon.svelte';

	let { src, size = 44, alt = '' }: { src?: string; size?: number; alt?: string } = $props();

	let failed = $state(false);
	$effect(() => {
		void src;
		failed = false;
	});
</script>

<span class="badge-image" style:width="{size}px" style:height="{size}px">
	{#if src && !failed && !settings.dataSaver}
		<img {src} {alt} loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror={() => (failed = true)} />
	{:else}
		<Icon name="medal" size={Math.round(size * 0.6)} />
	{/if}
</span>

<style>
	.badge-image {
		display: inline-grid;
		place-items: center;
		flex: none;
		border-radius: 50%;
		overflow: hidden;
		background: var(--surface-2);
		color: var(--accent);
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
