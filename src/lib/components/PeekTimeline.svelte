<script lang="ts">
	// ご新規さんが覗ける TL（「いまの日本語 Nostr」）。絞り込みの決まりは nostr/peek.ts。
	// ログイン前の「ログインせずにのぞく」と、フォローが0人のホームの両方で使う
	import type { Snippet } from 'svelte';
	import FeedList from './FeedList.svelte';
	import Note from './Note.svelte';
	import { profiles, requestProfile } from '../nostr/cache.svelte';
	import { peekFeed } from '../nostr/feeds.svelte';
	import { reportBlocked, reportChecked, requestReportCheck } from '../nostr/peekReports.svelte';
	import { kanaWriters, PEEK_RELAYS, showInPeek } from '../nostr/peek';
	import type { NostrEvent } from '../nostr/types';
	import { providePeekBlur } from '../stores/peekBlur';
	import { provideTimelineSource } from '../stores/timelineSource';
	import { t } from '../i18n';

	let {
		active = true,
		top
	}: {
		/** 出している間だけ読み込む */
		active?: boolean;
		/** 説明の下・TL の上に出すもの（フォローが0人のホームのカード） */
		top?: Snippet<[NostrEvent[]]>;
	} = $props();

	providePeekBlur();
	provideTimelineSource(() => ({ type: 'global', relays: [...PEEK_RELAYS] }));

	$effect(() => {
		if (!active) return;
		void peekFeed.start();
		return () => peekFeed.stop();
	});

	// 投稿したユーザーのプロフィールと通報を取りに行く（届くまでは出さない。届いたら bot・日本語か・通報の多さを見る）
	$effect(() => {
		for (const e of peekFeed.items) {
			requestProfile(e.pubkey);
			requestReportCheck(e.pubkey);
		}
	});

	const writers = $derived(kanaWriters(peekFeed.items));
	const items = $derived(peekFeed.items.filter(
			(e) =>
				reportChecked.has(e.pubkey) &&
				!reportBlocked.has(e.pubkey) &&
				showInPeek(e, profiles.get(e.pubkey), writers)
		));
</script>

<div class="about">
	<h2>{t.peek.title}</h2>
	<p>{t.peek.explain}</p>
</div>

{@render top?.(items)}

<FeedList
	feed={peekFeed}
	{items}
	loading={peekFeed.loading || (peekFeed.items.length > 0 && items.length === 0)}
	exhausted={peekFeed.exhausted}
	empty={t.peek.empty}
	onmore={() => peekFeed.loadMore()}
>
	{#snippet item(event: NostrEvent)}
		<Note {event} />
	{/snippet}
</FeedList>

<style>
	.about {
		padding: 0.6rem 1rem 0.7rem;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		margin: 0;
		font-size: var(--fs-m);
	}
	p {
		margin: 0.15rem 0 0;
		color: var(--muted);
		font-size: var(--fs-s);
		line-height: 1.6;
	}
</style>
