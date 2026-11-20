<script lang="ts">
	// 線のアイコン（絵文字は端末ごとに見た目が変わるので、よく使うボタンはSVGにする）。色は文字色に合わせる
	let { name, size = 18 }: { name: 'reply' | 'repost' | 'zap'; size?: number | string } = $props();
	const length = $derived(typeof size === 'number' ? `${size}px` : size);
</script>

<svg
	class="icon"
	viewBox="0 0 24 24"
	style:width={length}
	style:height={length}
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#if name === 'reply'}
		<!-- 吹き出し -->
		<path d="M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-4.5 3.5v-3.5H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z" />
	{:else if name === 'zap'}
		<!-- 稲妻（ザップ） -->
		<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z" />
	{:else}
		<!-- 回る2本の矢印 -->
		<path d="M17 2.5 20.5 6 17 9.5" />
		<path d="M3.5 11.5V10a4 4 0 0 1 4-4h13" />
		<path d="M7 21.5 3.5 18 7 14.5" />
		<path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13" />
	{/if}
</svg>

<style>
	.icon {
		display: inline-block;
		flex: none;
		vertical-align: -0.2em;
	}
</style>
