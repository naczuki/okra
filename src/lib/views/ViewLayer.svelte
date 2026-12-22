<script lang="ts">
	// 重ねて開いた画面1枚ぶんの囲い。covered：さらに上に画面があって、下に隠れている
	import type { Snippet } from 'svelte';
	import { setCovered } from '../stores/covered.svelte';

	let { covered, children }: { covered: boolean; children: Snippet } = $props();
	setCovered(() => covered);
</script>

<div class="view-layer" class:below={covered} inert={covered}>
	{@render children()}
</div>

<style>
	.view-layer {
		display: contents;
	}
	/* 下に残した画面は描かない（visibility なので、スクロール位置はそのまま残る） */
	.view-layer.below {
		visibility: hidden;
	}
</style>
