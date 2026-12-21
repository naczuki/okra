<script lang="ts">
	import { tabHead } from '../components/tabHead';
	import FeedList from '../components/FeedList.svelte';
	import Icon, { type IconName } from '../components/Icon.svelte';
	import NotificationItem from '../components/NotificationItem.svelte';
	import { notificationFeed, notificationFilterFeeds } from '../nostr/feeds.svelte';
	import {
		classify,
		matchesFilter,
		NOTIFICATION_FILTER_LABEL,
		NOTIFICATION_FILTERS,
		type NotificationFilter
	} from '../nostr/notifications';
	import { notificationInScope } from '../nostr/notificationScope.svelte';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { t } from '../i18n';

	let { active }: { active: boolean } = $props();


	// 「すべて」以外は種類のアイコンだけを出す（読み上げ用の名前は aria-label・title）。
	// リプライとメンションは1つの絞り込みにまとめる（アイコンはリプライのもの）
	const icon: Record<Exclude<NotificationFilter, 'all'>, IconName> = {
		reaction: 'okra',
		reply: 'reply',
		repost: 'repost',
		quote: 'quote',
		zap: 'zap'
	};
	let filter = $state<NotificationFilter>('all');
	// 絞り込んだときは、その kind だけをリクエストするタイムラインに切り替える（feeds.svelte.ts の notificationFilterFeeds）
	const feed = $derived(filter === 'all' ? notificationFeed : notificationFilterFeeds[filter]);

	$effect(() => {
		if (active && session.ready) void feed.start();
	});
	// 絞り込みを外したら、そのタイムラインは止める（もう一度選んだら読み直す）
	$effect(() => {
		const f = feed;
		if (f === notificationFeed) return;
		return () => f.stop();
	});

	// 設定の「通知を受け取る範囲」の外のユーザーからの通知は出さない
	const items = $derived.by(() => {
		const me = session.pubkey;
		if (!me) return feed.items;
		return feed.items.filter((e) => {
			if (!notificationInScope(e, me)) return false;
			if (filter === 'all') return true;
			const type = classify(e, me)?.type;
			return !!type && matchesFilter(type, filter);
		});
	});
</script>

<div class="filters tab-head" {@attach tabHead} role="group" aria-label={t.nav.notificationFilters}>
	{#each NOTIFICATION_FILTERS as t (t)}
		<button
			type="button"
			class:icon-only={t !== 'all'}
			aria-pressed={filter === t}
			aria-label={t === 'all' ? undefined : NOTIFICATION_FILTER_LABEL[t]}
			title={t === 'all' ? undefined : NOTIFICATION_FILTER_LABEL[t]}
			onclick={() => (filter = t)}
		>
			{#if t === 'all'}{NOTIFICATION_FILTER_LABEL[t]}{:else}<Icon name={icon[t]} size="1.15em" />{/if}
		</button>
	{/each}
</div>

{#key feed}
	<FeedList
		{feed}
		{items}
		loading={feed.loading}
		exhausted={feed.exhausted}
		onmore={() => feed.loadMore()}
		empty={t.nav.noNotifications}
	>
		{#snippet item(event: NostrEvent)}
			<NotificationItem {event} me={session.pubkey ?? ''} />
		{/snippet}
	</FeedList>
{/key}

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
		justify-content: center;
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
	/* アイコンだけのボタン。押しやすいよう幅を取る */
	.filters button.icon-only {
		min-width: 44px;
		padding-inline: 0.6rem;
	}
	.filters button[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
</style>
