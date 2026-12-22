<script lang="ts">
	import { tabHead } from './tabHead';
	import type { Snippet } from 'svelte';
	import FeedList from './FeedList.svelte';
	import Note from './Note.svelte';
	import { channels, loadChannel } from '../nostr/channels.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { channelFilters, isChannelPost } from '../nostr/feeds.svelte';
	import { session } from '../nostr/session.svelte';
	import { auth } from '../stores/auth.svelte';
	import { pauseWhenCovered } from '../stores/covered.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { provideTimelineSource } from '../stores/timelineSource';
	import { t } from '../i18n';

	// チャンネル（NIP-28）1つ分のタイムライン。ピン留めのタブと、一覧から開く画面で使う
	let {
		id,
		relays = [],
		active,
		notFoundHint = '',
		actions,
		menu
	}: {
		id: string;
		relays?: string[];
		active: boolean;
		/** チャンネルが見つからなかったときに添える案内 */
		notFoundHint?: string;
		/** チャンネルの説明の下に出すボタンなど */
		actions?: Snippet;
		/** 説明の右下に出す「その他」（⋯）。行を増やさないよう、名前・説明の右の列に置く */
		menu?: Snippet;
	} = $props();

	const info = $derived(channels.get(id));

	// 「前後のタイムライン」は、このチャンネルの書き込みの前後
	provideTimelineSource(() => ({ type: 'channel', id, relays: [...relays] }));

	let notFound = $state(false);
	$effect(() => {
		loadChannel(id, relays).then((c) => (notFound = !c));
	});

	// NIP-28：kind:42 のうち、このチャンネル（kind:40）を root にしているもの
	const feed = new Feed(() => channelFilters(id), {
		relays: () => {
			const rs = [...new Set([...(channels.get(id)?.relays ?? []), ...relays])];
			return rs.length ? rs : undefined;
		},
		withDefault: true,
		accept: (e) => isChannelPost(e, id)
	});

	$effect(() => {
		// ログインしていないとき（URL で開いて読むだけのとき）は、既定のリレーで読む
		if (active && (session.ready || (auth.initialized && !auth.pubkey)) && info) void feed.start();
	});
	$effect(() => () => feed.stop());
	pauseWhenCovered(feed);

	/** 読み直す（チャンネルの画面の引っ張って更新）。チャンネルの名前・説明と書き込みを取り直す */
	export async function refresh() {
		const loaded = loadChannel(id, relays, true).then((c) => {
			if (c) notFound = false;
		});
		await Promise.all([loaded, feed.started ? feed.restart() : undefined]);
	}
</script>

{#if notFound}
	<div class="about">
		<p>{t.note.channelNotFound}{notFoundHint}</p>
		{@render actions?.()}
	</div>
{:else if info}
	<div class="about tab-head" class:with-menu={!!menu} {@attach tabHead}>
		<div class="text">
			<strong>{info.name}</strong>
			{#if info.about}<p>{info.about}</p>{/if}
		</div>
		{#if menu}<div class="menu">{@render menu()}</div>{/if}
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</div>
{/if}

<FeedList
	{feed}
	items={feed.items}
	loading={feed.loading || (!info && !notFound)}
	exhausted={feed.exhausted}
	onmore={() => feed.loadMore()}
	empty={t.note.channelEmpty}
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
	.about.with-menu {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		column-gap: 0.25rem;
	}
	.with-menu > .menu {
		align-self: end;
		margin-bottom: -0.3rem;
	}
	.with-menu > .actions {
		grid-column: 1 / -1;
	}
	.actions {
		margin-top: 0.5rem;
	}
</style>
