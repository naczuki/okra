<script lang="ts">
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import { listFeed, selectList } from '../nostr/feeds.svelte';
	import { session } from '../nostr/session.svelte';
	import { dTag, eventTitle, tagValues } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { provideTimelineSource } from '../stores/timelineSource';

	let { active }: { active: boolean } = $props();

	const lists = $derived(
		[...session.followSets].sort((a, b) => eventTitle(a).localeCompare(eventTitle(b), 'ja'))
	);
	const selected = $derived(
		lists.find((e) => dTag(e) === settings.selectedList) ?? lists[0]
	);

	$effect(() => {
		if (active && session.ready && selected) selectList(dTag(selected));
	});

	// 「前後のタイムライン」も、表示しているリストで出す
	provideTimelineSource(() => ({ type: 'list', d: selected ? dTag(selected) : settings.selectedList }));
</script>

{#if session.ready && lists.length === 0}
	<p class="hint">フォローセット（NIP-51 kind:30000）が見つかりませんでした。</p>
{:else}
	<div class="picker">
		<label>
			<span class="visually-hidden">表示するリスト</span>
			<select
				value={selected ? dTag(selected) : ''}
				onchange={(e) => (settings.selectedList = e.currentTarget.value)}
			>
				{#each lists as l (dTag(l))}
					<option value={dTag(l)}>{eventTitle(l)}（{new Set(tagValues(l, 'p')).size}人）</option>
				{/each}
			</select>
		</label>
	</div>
	<FeedList
		feed={listFeed}
		items={listFeed.items}
		loading={listFeed.loading}
		exhausted={listFeed.exhausted}
		onmore={() => listFeed.loadMore()}
	>
		{#snippet item(event: NostrEvent)}
			<Note {event} />
		{/snippet}
	</FeedList>
{/if}

<style>
	.picker {
		padding: 0.5rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	select {
		width: 100%;
		font: inherit;
		padding: 0.4rem 0.5rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.hint {
		margin: 0;
		padding: 1rem;
		color: var(--muted);
		font-size: 0.9rem;
	}
</style>
