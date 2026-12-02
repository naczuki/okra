<script lang="ts">
	// 前後のタイムライン：投稿の時刻の前後を、その投稿が出ていたタイムラインの条件で出す。
	// 上へ読み進めると新しい方、下へ読み進めると古い方を読み込む。新しい方を上に足しても、見ている位置は動かさない
	import { tick, untrack } from 'svelte';
	import Icon from '../components/Icon.svelte';
	import Note from '../components/Note.svelte';
	import { AroundTimeline, timelineSpec } from '../nostr/around.svelte';
	import { displayName, eventCache, requestEvent } from '../nostr/cache.svelte';
	import { channels } from '../nostr/channels.svelte';
	import { feedKey } from '../nostr/feed.svelte';
	import { isMuted } from '../nostr/mutes.svelte';
	import { session } from '../nostr/session.svelte';
	import { dTag, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { provideTimelineSource, type TimelineSource } from '../stores/timelineSource';
	import { absoluteTime, clock } from '../stores/ui.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import { t } from '../i18n';

	let { id, at, source }: { id: string; at: number; source: TimelineSource } = $props();

	// この画面の投稿から「前後のタイムライン」を開いたときも、同じタイムラインで出す
	provideTimelineSource(() => source);

	const target = $derived(eventCache.get(id));
	$effect(() => {
		if (!target) requestEvent(id);
	});

	const short = (url: string) => url.replace(/^wss:\/\//, '').replace(/\/+$/, '');
	const sourceLabel = $derived.by(() => {
		switch (source.type) {
			case 'home':
				return t.views.sourceHome;
			case 'global':
				return t.views.sourceGlobal(source.relays.length ? source.relays.map(short).join('、') : undefined);
			case 'list': {
				const set = session.followSets.find((e) => dTag(e) === source.d);
				return t.views.sourceList(set ? eventTitle(set) : source.d);
			}
			case 'profile':
				return t.views.sourceProfile(displayName(source.pubkey));
			case 'userHome':
				return t.views.sourceUserHome(displayName(source.pubkey));
			case 'channel':
				return `#${channels.get(source.id)?.name ?? t.views.sourceChannelFallback}`;
		}
	});

	// 読み込み（条件を作れるようになってから。開き直したとき＝再読み込みはログインと読み込みを待つ）
	let timeline = $state<AroundTimeline>();
	let unavailable = $state(false);
	$effect(() => {
		if (!session.ready) return;
		untrack(() => {
			if (timeline) return;
			const spec = timelineSpec(source);
			if (!spec) {
				unavailable = true;
				return;
			}
			timeline = new AroundTimeline(spec, at);
			void timeline.start().then(() => void afterFirstNewer());
		});
	});
	$effect(() => () => timeline?.stop());

	// 新しい方＋この投稿＋古い方。同じものは1つにし、ミュートしているものは出さない（この投稿は出す）
	const items = $derived.by(() => {
		const list: NostrEvent[] = [...(timeline?.newer ?? []), ...(target ? [target] : []), ...(timeline?.older.items ?? [])];
		const seen = new Set<string>();
		const out: NostrEvent[] = [];
		for (const e of list) {
			const key = feedKey(e);
			if (seen.has(key)) continue;
			seen.add(key);
			if (e.id !== id && isMuted(e)) continue;
			out.push(e);
		}
		return out.sort((a, b) => b.created_at - a.created_at);
	});

	/** 最初の位置合わせが済んだ（それまでは上の端で新しい方を読まない） */
	let positioned = $state(false);

	// ---- 見ている位置を保つ ----
	let root = $state<HTMLElement>();
	const scroller = $derived(root?.closest<HTMLElement>('.body') ?? undefined);

	// ブラウザのスクロールの固定（scroll anchoring）と二重にずらさないよう、自分で合わせる
	$effect(() => {
		const el = scroller;
		if (!el) return;
		el.style.overflowAnchor = 'none';
		return () => {
			el.style.overflowAnchor = '';
		};
	});

	/** 指を動かした・ホイールを回した（最初の位置合わせをしない） */
	let userScrolled = false;
	$effect(() => {
		const el = scroller;
		if (!el) return;
		const mark = () => (userScrolled = true);
		el.addEventListener('wheel', mark, { passive: true });
		el.addEventListener('touchmove', mark, { passive: true });
		el.addEventListener('keydown', mark);
		return () => {
			el.removeEventListener('wheel', mark);
			el.removeEventListener('touchmove', mark);
			el.removeEventListener('keydown', mark);
		};
	});

	/** 画面の一番上に見えている投稿と、その位置（投稿は上から順に並んでいるので二分探索） */
	function visibleAnchor(): { key: string; top: number } | undefined {
		const el = scroller;
		if (!el || !root) return undefined;
		const limit = el.getBoundingClientRect().top;
		const list = root.querySelectorAll<HTMLElement>('[data-key]');
		let lo = 0;
		let hi = list.length - 1;
		let found: HTMLElement | undefined;
		while (lo <= hi) {
			const mid = (lo + hi) >> 1;
			if (list[mid].getBoundingClientRect().bottom > limit) {
				found = list[mid];
				hi = mid - 1;
			} else {
				lo = mid + 1;
			}
		}
		return found ? { key: found.dataset.key ?? '', top: found.getBoundingClientRect().top } : undefined;
	}

	function find(key: string): HTMLElement | undefined {
		return [...(root?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].find((el) => el.dataset.key === key);
	}

	// 一番上に見えている投稿を覚えておき、一覧の高さが変わったら（新しい方を上に足した・
	// 上の方の画像やリンクのプレビューが読み込まれた）その投稿が同じ位置に来るようにずらす
	let anchor: { key: string; top: number } | undefined;
	$effect(() => {
		const el = scroller;
		const list = root;
		if (!el || !list) return;
		const remember = () => (anchor = visibleAnchor());
		const restore = () => {
			const a = anchor;
			const item = a && find(a.key);
			if (!a || !item) return;
			const diff = item.getBoundingClientRect().top - a.top;
			if (Math.abs(diff) >= 1) el.scrollTop += diff;
			remember();
		};
		remember();
		el.addEventListener('scroll', remember, { passive: true });
		const ro = new ResizeObserver(restore);
		ro.observe(list);
		return () => {
			el.removeEventListener('scroll', remember);
			ro.disconnect();
		};
	});

	/** 最初に新しい方を読み終えたら、まだ動かしていなければこの投稿を画面の真ん中あたりに出す */
	async function afterFirstNewer() {
		await tick();
		if (!userScrolled) find(targetKey())?.scrollIntoView({ block: 'center' });
		positioned = true;
	}

	function targetKey() {
		return target ? feedKey(target) : id;
	}

	// ---- 上・下の端まで来たら続きを読む ----
	let topSentinel = $state<HTMLElement>();
	let bottomSentinel = $state<HTMLElement>();

	$effect(() => {
		const el = topSentinel;
		const tl = timeline;
		if (!el || !tl || !positioned) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting) && !tl.newerDone && !tl.newerFailed) void tl.loadNewer();
			},
			{ root: scroller, rootMargin: '300px 0px' }
		);
		io.observe(el);
		return () => io.disconnect();
	});

	$effect(() => {
		const el = bottomSentinel;
		const tl = timeline;
		if (!el || !tl) return;
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting) && !tl.older.exhausted) void tl.older.loadMore();
			},
			{ root: scroller, rootMargin: '600px 0px' }
		);
		io.observe(el);
		return () => io.disconnect();
	});
</script>

<ViewFrame title={t.views.around}>
	<div bind:this={root}>
		<p class="info">
			<Icon name="around" size="1.1em" />
			<span>{t.views.aroundOf(sourceLabel, absoluteTime(at, clock.now))}</span>
		</p>

		{#if unavailable}
			<p class="msg">{t.views.aroundUnavailable}</p>
		{:else}
			<div class="edge" bind:this={topSentinel}>
				{#if !timeline || timeline.newerLoading}
					<span>{t.common.loading}</span>
				{:else if timeline.newerFailed}
					<span>{t.views.loadFailed}</span>
					<button type="button" onclick={() => timeline?.loadNewer()}>{t.common.retry}</button>
				{:else if timeline.newerDone}
					<span>{t.views.upToDate}</span>
					<button type="button" onclick={() => timeline?.loadNewer()}>{t.views.checkNewer}</button>
				{:else}
					<button type="button" onclick={() => timeline?.loadNewer()}
						><Icon name="arrow-up" size="1.1em" /> {t.views.loadNewer}</button
					>
				{/if}
			</div>

			{#each items as event (feedKey(event))}
				<div data-key={feedKey(event)}>
					<Note {event} highlight={event.id === id} />
				</div>
			{/each}
			{#if !target}
				<p class="msg">{t.views.aroundTargetLoading}</p>
			{/if}

			<div class="edge bottom" bind:this={bottomSentinel}>
				{#if !timeline || timeline.older.loading}
					<span>{t.common.loading}</span>
				{:else if timeline.older.exhausted}
					<span>{t.common.noMore}</span>
				{:else}
					<button type="button" onclick={() => timeline?.older.loadMore()}
						><Icon name="arrow-down" size="1.1em" /> {t.views.loadOlder}</button
					>
				{/if}
			</div>
		{/if}
	</div>
</ViewFrame>

<style>
	.info {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0;
		padding: 0.5rem 1rem;
		font-size: 0.8rem;
		color: var(--muted);
		border-bottom: 1px solid var(--border);
		overflow-wrap: anywhere;
	}
	.edge {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		padding: 0.9rem 1rem;
		color: var(--muted);
		font-size: 0.85rem;
		border-bottom: 1px solid var(--border);
	}
	.edge.bottom {
		border-bottom: none;
		padding-bottom: 6rem;
	}
	.edge button {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font: inherit;
		padding: 0.35rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.msg {
		margin: 0;
		padding: 1rem;
		color: var(--muted);
	}
</style>
