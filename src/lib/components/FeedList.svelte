<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { NostrEvent } from '../nostr/types';

	let {
		items,
		loading,
		exhausted,
		onmore,
		item,
		empty = 'まだ何もありません'
	}: {
		items: NostrEvent[];
		loading: boolean;
		exhausted: boolean;
		onmore: () => void;
		item: Snippet<[NostrEvent]>;
		empty?: string;
	} = $props();

	let sentinel = $state<HTMLElement>();
	const PAGE = 60;
	let shown = $state(PAGE);
	const visible = $derived(items.slice(0, shown));

	$effect(() => {
		if (!sentinel) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				if (shown < items.length) shown += PAGE;
				else onmore();
			},
			{ rootMargin: '600px 0px' }
		);
		io.observe(sentinel);
		return () => io.disconnect();
	});
</script>

{#each visible as event (event.id)}
	{@render item(event)}
{/each}

<div class="foot" bind:this={sentinel}>
	{#if loading}
		<span>読み込み中…</span>
	{:else if items.length === 0}
		<span>{empty}</span>
	{:else if exhausted && shown >= items.length}
		<span>ここまで</span>
	{:else}
		<button type="button" onclick={() => (shown < items.length ? (shown += PAGE) : onmore())}>もっと見る</button>
	{/if}
</div>

<style>
	.foot {
		padding: 1.25rem 1rem 6rem;
		text-align: center;
		color: var(--muted);
		font-size: 0.9rem;
	}
	button {
		font: inherit;
		padding: 0.4rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
</style>
