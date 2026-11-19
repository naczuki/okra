<script lang="ts">
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import { readRelays } from '../nostr/client';
	import { globalFeed } from '../nostr/feeds.svelte';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';

	let { active }: { active: boolean } = $props();

	$effect(() => {
		if (active && session.ready) void globalFeed.start();
	});
	const relays = $derived(session.ready ? readRelays() : []);
</script>

<p class="hint">読み込みリレー（{relays.map((r) => r.replace(/^wss:\/\//, '')).join('、')}）に流れている投稿</p>

<FeedList
	feed={globalFeed}
	items={globalFeed.items}
	loading={globalFeed.loading}
	exhausted={globalFeed.exhausted}
	onmore={() => globalFeed.loadMore()}
>
	{#snippet item(event: NostrEvent)}
		<Note {event} />
	{/snippet}
</FeedList>

<style>
	.hint {
		margin: 0;
		padding: 0.5rem 1rem;
		color: var(--muted);
		font-size: 0.8rem;
		border-bottom: 1px solid var(--border);
		overflow-wrap: anywhere;
	}
</style>
