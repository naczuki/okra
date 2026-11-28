<script lang="ts">
	// 読み込み中の印：ゆっくり回る星と「読み込み中…」。起動直後の画面とタイムラインの下で同じものを出す
	// （切り替わるときに見た目が変わらないように）
	import OkraStar from './OkraStar.svelte';

	let { label = '読み込み中…', size = 28 }: { label?: string; size?: number } = $props();
</script>

<span class="loading" role="status">
	<OkraStar {size} ring ridges spin />
	<span>{label}</span>
</span>

<style>
	.loading {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		color: var(--muted);
	}
	.loading :global(.star) {
		flex: none;
		color: var(--accent);
	}
</style>
