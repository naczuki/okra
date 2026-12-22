<script lang="ts">
	// 投稿1件ずつの囲い。中の描画で例外が起きても、その1件だけを「表示できませんでした」にして、ほかは出し続ける。
	// 囲いが無いと、形のおかしなイベントが1件あるだけでタイムライン全体の更新が止まる（2026-12-22）
	import type { Snippet } from 'svelte';
	import { t } from '../i18n';

	let { children }: { children: Snippet } = $props();
</script>

<!-- 例外の中身は SvelteKit がコンソールに出す -->
<svelte:boundary>
	{@render children()}
	{#snippet failed()}
		<p class="failed">{t.note.renderFailed}</p>
	{/snippet}
</svelte:boundary>

<style>
	.failed {
		margin: 0;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border);
		color: var(--muted);
		font-size: 0.9rem;
	}
</style>
