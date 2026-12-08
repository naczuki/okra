<script lang="ts">
	import { untrack } from 'svelte';
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import NotificationItem from '../components/NotificationItem.svelte';
	import PeekTimeline from '../components/PeekTimeline.svelte';
	import PeekUsersCard from '../components/PeekUsersCard.svelte';
	import { homeFeed, notificationFeed } from '../nostr/feeds.svelte';
	import { classify, homeNotificationGroup } from '../nostr/notifications';
	import { notificationInScope } from '../nostr/notificationScope.svelte';
	import { markNotificationsSeen, watchingTab } from '../nostr/notifUnread.svelte';
	import { session } from '../nostr/session.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { settings } from '../stores/settings.svelte';
	import { t } from '../i18n';

	let { active }: { active: boolean } = $props();

	// フォローが0人なら、ホームのかわりに「いまの日本語 Nostr」（覗く TL）と、そこで見かけたユーザーのカードを出す。
	// カードからフォローしても、その場ではいつものホームに切り替えない（続けてフォローできるように。次に開いたときから）。
	// フォロー一覧が後から届いた（もともとフォローがあった）ときは、いつものホームにする
	let peeking = $state(false);
	let followedHere = false;
	$effect(() => {
		if (!session.ready) return;
		const n = session.follows.length;
		untrack(() => {
			if (n === 0) peeking = true;
			else if (peeking && !followedHere) peeking = false;
		});
	});

	$effect(() => {
		if (active && session.ready && !peeking) {
			void homeFeed.start();
			if (settings.mixNotificationsInHome) void notificationFeed.start();
		}
	});

	// フォローTLに自分宛ての通知を混ぜる（nostter のようにTLの中で通知を見る）
	// 設定で選んだ種類だけ混ぜる（フォローしている人のリプライなどはもともとホームに出るので、外すと色付けだけがなくなる）
	const mixed = $derived.by(() => {
		if (!settings.mixNotificationsInHome) return [];
		const me = session.pubkey ?? '';
		const off = new Set(settings.homeNotificationsOff);
		// 設定の「通知を受け取る範囲」の外のユーザーからの通知は混ぜない
		const inScope = notificationFeed.items.filter((e) => notificationInScope(e, me));
		if (off.size === 0) return inScope;
		return inScope.filter((e) => {
			const info = classify(e, me);
			return !!info && !off.has(homeNotificationGroup(info.type));
		});
	});
	const notifIds = $derived(new Set(mixed.map((e) => e.id)));
	const homeIds = $derived(new Set(homeFeed.items.map((e) => e.id)));
	const items = $derived.by(() => {
		if (!settings.mixNotificationsInHome) return homeFeed.items;
		const oldest = homeFeed.exhausted ? 0 : (homeFeed.items.at(-1)?.created_at ?? Infinity);
		// 下へ読み進めて新しい方を外しているときは、残っている一番新しい投稿より新しい通知も混ぜない
		// （混ぜると、外した範囲の通知だけが古い投稿の上に出てしまう）
		const newest = homeFeed.trimmedNewer ? (homeFeed.items[0]?.created_at ?? -Infinity) : Infinity;
		const extra = mixed.filter(
			(e) => !homeIds.has(e.id) && e.created_at >= oldest && e.created_at <= newest
		);
		if (extra.length === 0) return homeFeed.items;
		return [...homeFeed.items, ...extra].sort((a, b) => b.created_at - a.created_at);
	});

	// 通知タブの新着の点：ホームを一番上で見ている間に届いた通知（ホームに出ているもの）は、見たことにする。
	// 見始めた時刻より前の通知（アプリを閉じていた間などに来たもの）は、ホームに出ていても点を残す
	let atTop = $state(true);
	const watching = $derived(watchingTab('home') && atTop);
	let watchingSince = Infinity;
	$effect(() => {
		watchingSince = watching ? Math.floor(Date.now() / 1000) : Infinity;
	});
	$effect(() => {
		if (!watching) return;
		const shown = new Set(items.map((e) => e.id));
		markNotificationsSeen(
			notificationFeed.items.filter((e) => e.created_at >= watchingSince && shown.has(e.id))
		);
	});
</script>

{#if peeking}
	<PeekTimeline {active}>
		{#snippet top(items: NostrEvent[])}
			<PeekUsersCard {items} onfollow={() => (followedHere = true)} />
		{/snippet}
	</PeekTimeline>
{:else}
<FeedList
	feed={homeFeed}
	{items}
	loading={homeFeed.loading}
	exhausted={homeFeed.exhausted}
	onmore={() => homeFeed.loadMore()}
	bind:atTop
>
	{#snippet item(event: NostrEvent)}
		{#if notifIds.has(event.id) && !homeIds.has(event.id)}
			<NotificationItem {event} me={session.pubkey ?? ''} inline />
		{:else}
			<Note {event} highlight={notifIds.has(event.id)} />
		{/if}
	{/snippet}
</FeedList>
{/if}
