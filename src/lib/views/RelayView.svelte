<script lang="ts">
	// 1つのリレーのタイムライン（そのリレーに流れてくる全部。グローバルタブと同じ種類）。
	// プロフィールのリレー一覧・「受け取ったリレー」から開く
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { globalFilters } from '../nostr/feeds.svelte';
	import { relayInfoUrl } from '../nostr/relayInfo';
	import type { NostrEvent } from '../nostr/types';
	import { provideTimelineSource } from '../stores/timelineSource';
	import ViewFrame from './ViewFrame.svelte';
	import { t } from '../i18n';

	let { url }: { url: string } = $props();

	const short = $derived(url.replace(/^wss:\/\//, '').replace(/\/+$/, ''));

	// 既定の読み込みリレーは使わず、このリレーだけに問い合わせる
	const feed = new Feed(globalFilters, { relays: () => [url] });
	// 「前後のタイムライン」も、このリレーだけで出す
	provideTimelineSource(() => ({ type: 'global', relays: [url] }));

	$effect(() => {
		void feed.start();
		return () => feed.stop();
	});

	// リレーの名前と説明（NIP-11）。取れなければ出さない
	let info = $state<{ name?: string; description?: string } | undefined>();
	$effect(() => {
		const target = relayInfoUrl(url);
		if (!target) return;
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), 5000);
		fetch(target, { headers: { Accept: 'application/nostr+json' }, signal: ctrl.signal })
			.then((res) => (res.ok ? res.json() : undefined))
			.then((doc: { name?: unknown; description?: unknown } | undefined) => {
				const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
				if (doc) info = { name: str(doc.name), description: str(doc.description) };
			})
			.catch(() => {})
			.finally(() => clearTimeout(timer));
		return () => ctrl.abort();
	});
</script>

<ViewFrame title={short} onrefresh={() => feed.restart()}>
	<div>
		<div class="head">
			<p class="url">{url}</p>
			{#if info?.name && info.name !== short}<p class="name">{info.name}</p>{/if}
			{#if info?.description}<p class="desc">{info.description}</p>{/if}
			<p class="note">{t.views.relayOnly}</p>
		</div>
		<FeedList
			{feed}
			items={feed.items}
			loading={feed.loading || !feed.started}
			exhausted={feed.exhausted}
			onmore={() => feed.loadMore()}
		>
			{#snippet item(event: NostrEvent)}
				<Note {event} />
			{/snippet}
		</FeedList>
	</div>
</ViewFrame>

<style>
	.head {
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.head p {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.head p + p {
		margin-top: 0.2rem;
	}
	.url {
		font-family: ui-monospace, monospace;
		font-size: 0.85rem;
	}
	.name {
		font-weight: 600;
	}
	.desc {
		font-size: 0.85rem;
		white-space: pre-wrap;
		line-height: 1.6;
	}
	.note {
		color: var(--muted);
		font-size: 0.78rem;
	}
</style>
