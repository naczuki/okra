<script lang="ts">
	import { eventCache, missingEvents, requestEvent } from '../nostr/cache.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import { clock, relativeTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import NoteContent from './NoteContent.svelte';
	import ArticleCard from './ArticleCard.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import UserName from './UserName.svelte';

	let {
		id,
		relays = [],
		author,
		depth = 1,
		event: given
	}: { id: string; relays?: string[]; author?: string; depth?: number; event?: NostrEvent } =
		$props();

	$effect(() => {
		if (!given) requestEvent(id, relays, author);
	});
	const event = $derived(given ?? eventCache.get(id));
</script>

{#if event?.kind === 30023 && !isDeleted(event)}
	<ArticleCard {event} compact {relays} />
{:else}
<div
	class="embed"
	role="link"
	tabindex="0"
	onclick={(e) => {
		e.stopPropagation();
		openView({ type: 'thread', id, relays });
	}}
	onkeydown={(e) => {
		if (e.key === 'Enter') openView({ type: 'thread', id, relays });
	}}
>
	{#if event && isDeleted(event)}
		<span class="muted">削除された投稿です</span>
	{:else if event}
		<div class="head">
			<Avatar pubkey={event.pubkey} size={20} />
			<UserName pubkey={event.pubkey} />
			<time>{relativeTime(event.created_at, clock.now)}</time>
		</div>
		<div class="body"><NoteContent {event} {depth} /></div>
	{:else if missingEvents.has(id)}
		<span class="muted">投稿が見つかりませんでした</span>
	{:else}
		<span class="muted">投稿を読み込み中…</span>
	{/if}
</div>
{/if}

<style>
	.embed {
		display: block;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		cursor: pointer;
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
	.body {
		max-height: 16em;
		overflow: hidden;
	}
	.muted {
		color: var(--muted);
	}
</style>
