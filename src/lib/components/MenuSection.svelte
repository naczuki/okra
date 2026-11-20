<script lang="ts">
	// PopupMenu の区切り：線と、あれば見出し（「ミュート」など）
	import type { Snippet } from 'svelte';

	let { title, children }: { title?: string; children: Snippet } = $props();
</script>

<div class="section" role="group" aria-label={title}>
	{#if title}<p class="title" aria-hidden="true">{title}</p>{/if}
	{@render children()}
</div>

<style>
	.section {
		margin-top: 0.35rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--border);
	}
	.title {
		margin: 0.2rem 1.1rem 0.15rem;
		font-size: 0.78rem;
		color: var(--muted);
	}
</style>
