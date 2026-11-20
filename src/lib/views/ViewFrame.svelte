<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import type { Snippet } from 'svelte';
	import { closeView } from '../stores/nav.svelte';

	let { title, children }: { title: string; children: Snippet } = $props();
</script>

<div class="frame">
	<header>
		<button type="button" aria-label="戻る" onclick={closeView}><Icon name="arrow-left" size={22} /></button>
		<h2>{title}</h2>
	</header>
	<div class="body">
		{@render children()}
	</div>
</div>

<style>
	.frame {
		position: fixed;
		inset: 0;
		z-index: 20;
		display: flex;
		flex-direction: column;
		background: var(--bg);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 1rem 0.4rem 0.4rem;
		padding-top: max(0.4rem, env(safe-area-inset-top));
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		flex: none;
	}
	header button {
		display: grid;
		place-items: center;
		flex: none;
		font: inherit;
		font-size: 1.2rem;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		border: none;
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	header button:hover {
		background: var(--surface-2);
	}
	h2 {
		margin: 0;
		font-size: 1rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		/* 長い URL などで横にはみ出さない */
		overflow-x: clip;
		overflow-wrap: anywhere;
		overscroll-behavior-y: contain;
	}
	.body > :global(*) {
		max-width: 680px;
		margin-inline: auto;
	}
</style>
