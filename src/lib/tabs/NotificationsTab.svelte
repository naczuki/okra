<script lang="ts">
	import FeedList from '../components/FeedList.svelte';
	import Icon from '../components/Icon.svelte';
	import NotificationItem from '../components/NotificationItem.svelte';
	import { notificationFeed } from '../nostr/feeds.svelte';
	import { classify, NOTIFICATION_LABEL, type NotificationType } from '../nostr/notifications';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';

	let { active }: { active: boolean } = $props();

	$effect(() => {
		if (active && session.ready) void notificationFeed.start();
	});

	const types: (NotificationType | 'all')[] = ['all', 'reaction', 'reply', 'mention', 'repost', 'quote', 'zap'];
	let filter = $state<NotificationType | 'all'>('all');
	const items = $derived(
		filter === 'all' || !session.pubkey
			? notificationFeed.items
			: notificationFeed.items.filter((e) => classify(e, session.pubkey!)?.type === filter)
	);
</script>

<div class="filters" role="group" aria-label="通知の種類">
	{#each types as t (t)}
		<!-- zap は稲妻のアイコンだけで分かるので、文字を出さない -->
		<button
			type="button"
			aria-pressed={filter === t}
			aria-label={t === 'zap' ? NOTIFICATION_LABEL[t] : undefined}
			title={t === 'zap' ? NOTIFICATION_LABEL[t] : undefined}
			onclick={() => (filter = t)}
		>
			{#if t === 'zap'}<Icon name="zap" size="1.15em" />{:else}{t === 'all' ? 'すべて' : NOTIFICATION_LABEL[t]}{/if}
		</button>
	{/each}
</div>

<FeedList
	feed={notificationFeed}
	{items}
	loading={notificationFeed.loading}
	exhausted={notificationFeed.exhausted}
	onmore={() => notificationFeed.loadMore()}
	empty="まだ通知がありません"
>
	{#snippet item(event: NostrEvent)}
		<NotificationItem {event} me={session.pubkey ?? ''} />
	{/snippet}
</FeedList>

<style>
	.filters {
		display: flex;
		gap: 0.35rem;
		padding: 0.5rem 1rem;
		overflow-x: auto;
		border-bottom: 1px solid var(--border);
		scrollbar-width: none;
	}
	.filters button {
		display: inline-flex;
		align-items: center;
		flex: none;
		font: inherit;
		font-size: 0.85rem;
		padding: 0.25rem 0.75rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: none;
		color: var(--text);
		cursor: pointer;
		min-height: 32px;
	}
	.filters button[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
</style>
