<script lang="ts">
	// 読み込み中の印：ゆっくり回る星と「読み込み中…」を左に寄せて出す。起動直後の画面とタイムラインの下で同じものを出す
	// （切り替わるときに見た目・位置が変わらないように）
	import OkraStar from './OkraStar.svelte';

	let { label = '読み込み中…', size = 40 }: { label?: string; size?: number } = $props();
</script>

<span class="loading" role="status">
	<OkraStar {size} ring ridges spin />
	<span>{label}</span>
</span>

<style>
	.loading {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		color: var(--muted);
		text-align: left;
	}
	.loading :global(.star) {
		flex: none;
		color: var(--accent);
	}
</style>
