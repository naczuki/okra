<script lang="ts">
	// 本文をそのまま出すと変になるイベント（リスト・暗号化されたメッセージなど）の引用カード。
	// 誰の何かと、種類・件数を字で出す（kindSummary.ts）。暗号化された部分は鍵の印と字で伝える
	import type { KindSummary } from '../nostr/kindSummary';
	import type { NostrEvent } from '../nostr/types';
	import { clock, absoluteTime, fullTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import UserName from './UserName.svelte';

	let { event, summary }: { event: NostrEvent; summary: KindSummary } = $props();
</script>

<div class="embed">
	<div class="head">
		<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
		<UserName pubkey={event.pubkey} seenIn={event.id} full />
		<time title={fullTime(event.created_at)}>{absoluteTime(event.created_at, clock.now)}</time>
	</div>
	<span class="kind"><Icon name={summary.icon} size="1.1em" /> {summary.label}</span>
	{#each summary.lines as line, i (i)}<span class="line">{line}</span>{/each}
	{#if summary.locked}
		<span class="lock"><Icon name="lock" size="1.1em" /><span>{summary.locked}</span></span>
	{/if}
</div>

<style>
	.embed {
		display: block;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		white-space: normal;
		font-size: 0.92em;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		margin-bottom: 0.2rem;
	}
	time {
		color: var(--muted);
		font-size: 0.8em;
		margin-left: auto;
		flex: none;
	}
	.kind {
		display: block;
		font-size: 0.85em;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.line {
		display: block;
	}
	.lock {
		display: flex;
		align-items: flex-start;
		gap: 0.35em;
		color: var(--muted);
	}
	.lock :global(svg) {
		margin-top: 0.2em;
	}
</style>
