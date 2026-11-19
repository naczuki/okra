<script lang="ts">
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import { channels, loadChannel } from '../nostr/channels.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import type { PinnedChannel } from '../nostr/session.svelte';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';

	let { pin, active }: { pin: PinnedChannel; active: boolean } = $props();

	const info = $derived(channels.get(pin.id));

	let notFound = $state(false);
	$effect(() => {
		loadChannel(pin.id, pin.relays).then((c) => (notFound = !c));
	});

	// NIP-28：kind:42 のうち、このチャンネル（kind:40）を root にしているもの
	const feed = new Feed(() => [{ kinds: [42], '#e': [pin.id] }], {
		relays: () => {
			const rs = [...new Set([...(channels.get(pin.id)?.relays ?? []), ...pin.relays])];
			return rs.length ? rs : undefined;
		},
		withDefault: true,
		accept: (e) =>
			e.tags.some((t) => t[0] === 'e' && t[1] === pin.id && (t[3] === 'root' || !t[3]))
	});

	$effect(() => {
		if (active && session.ready && info) void feed.start();
	});
	$effect(() => () => feed.stop());
</script>

{#if notFound}
	<p class="about">チャンネル（kind:40）が見つかりませんでした。設定から外せます。</p>
{:else if info}
	<div class="about">
		<strong>{info.name}</strong>
		{#if info.about}<p>{info.about}</p>{/if}
	</div>
{/if}

<FeedList
	feed={feed}
	items={feed.items}
	loading={feed.loading || (!info && !notFound)}
	exhausted={feed.exhausted}
	onmore={() => feed.loadMore()}
	empty="まだ発言がありません"
>
	{#snippet item(event: NostrEvent)}
		<Note {event} channel={info} />
	{/snippet}
</FeedList>

<style>
	.about {
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
		font-size: 0.88rem;
	}
	.about p {
		margin: 0.2rem 0 0;
		color: var(--muted);
		white-space: pre-wrap;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		overflow: hidden;
	}
</style>
