<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { NostrEvent } from '../nostr/types';
	import type { Feed } from '../nostr/feed.svelte';
	import { isMuted } from '../nostr/mutes.svelte';
	import { getTopHost } from '../stores/toTop.svelte';
	import { t } from '../i18n';
	import ItemBoundary from './ItemBoundary.svelte';
	import { PlaceKeeper } from './keepPlace';

	let {
		items,
		loading,
		exhausted,
		onmore,
		item,
		empty = t.note.feedEmpty,
		feed,
		muteExcept
	}: {
		items: NostrEvent[];
		loading: boolean;
		exhausted: boolean;
		onmore: () => void;
		item: Snippet<[NostrEvent]>;
		empty?: string;
		/**
		 * このタイムライン。一番上を見ていない間は新着を差し込まずに取っておき、
		 * 件数の上限で新しい方を外したときは ↑（一番上に戻る）で読み直す
		 */
		feed?: Feed;
		/** この人はユーザーのミュートの対象にしない（その人のプロフィール画面） */
		muteExcept?: string;
	} = $props();

	/**
	 * 一番上を見ていない間は、見始めたときに出ていた一番新しい時刻より新しいものを出さない
	 * （feed の新着は feed が取っておくが、ホームに混ぜる通知など feed の外から来るものもあるため）
	 */
	let cutoff = $state(Infinity);

	// ミュートしているものは表示のときに隠す（解除するとすぐ戻る）
	const shownItems = $derived(items.filter((e) => e.created_at <= cutoff && !isMuted(e, muteExcept)));

	let top = $state<HTMLElement>();
	/** 一番上を見ていない（下を読んでいる）。リアクティブにはしない（見るのは裏に回ったときだけ） */
	let holding = false;
	let sentinel = $state<HTMLElement>();
	/** 読んでいる投稿を同じ位置に保つ（ブラウザが自分で保つなら undefined） */
	let keeper: PlaceKeeper | undefined;

	// ↑（一番上に戻る）を置く所（タブ・重ねた画面）に、このタイムラインを知らせる
	const host = getTopHost();
	$effect(() => {
		if (feed && top && host) return host.register(feed, top);
	});

	// 一番上を見ていない間は、新着を上に差し込まない（見ている投稿が動かないように）。
	// 一番上＝タイムラインの先頭（top）が見えている。タブはヘッダーの下から（タブの見出しは画面の下）、
	// 重ねた画面は中身のスクロールの上端から見る
	$effect(() => {
		const marker = top;
		const f = feed;
		if (!marker) return;
		const scroller = host?.scroller() ?? null;
		const holder = {};
		holding = false;
		// 上に固定したタブの中の見出し（tabHead.ts）があれば、その下端から見る
		const line = () => {
			const style = getComputedStyle(marker);
			return (
				(scroller ? scroller.getBoundingClientRect().top : parseFloat(style.getPropertyValue('--tabs-offset')) || 0) +
				(parseFloat(style.getPropertyValue('--tab-head-h')) || 0)
			);
		};
		const place = PlaceKeeper.create({ top: marker, foot: () => sentinel, scroller, line });
		keeper = place;
		const update = () => {
			const rect = marker.getBoundingClientRect();
			// 隠れているタブ（display: none）はそのまま（表示したときのスクロールで決め直す）
			if (rect.width === 0) return;
			const next = rect.top - (place?.hidden ?? 0) < line() - 1;
			place?.scrolled(next);
			if (next === holding) return;
			holding = next;
			cutoff = next ? (shownItems[0]?.created_at ?? Infinity) : Infinity;
			f?.hold(holder, next);
			// 古い方を読んで新しい方を外したまま、手で一番上まで戻ってきたら、↑ を押したときと同じく最新を読み直す
			// （外している間に届いた新着は捨てているので、読み直さないと出ないまま）
			if (!next && f?.trimmedNewer) void f.restart();
		};
		untrack(update);
		const target: EventTarget = scroller ?? window;
		target.addEventListener('scroll', update, { passive: true });
		return () => {
			target.removeEventListener('scroll', update);
			place?.destroy();
			keeper = undefined;
			f?.hold(holder, false);
			cutoff = Infinity;
		};
	});

	/**
	 * 1回に画面に足す件数。前は60件で、開いたときと下へ読み進めるたびに、見えていない分まで一度に描いて固まっていた
	 * （2026-12-22）。下端が見えそうになったら続けて足すので、読む側には今までと変わらない
	 */
	const PAGE = 20;
	let shown = $state(PAGE);
	const visible = $derived(shownItems.slice(0, shown));
	/** 手元にまだ出していないものがある */
	const more = $derived(shown < shownItems.length);

	/**
	 * 新しい方（上）が外されたら、画面に出す件数も同じだけ減らす。減らさないと、外した分だけ下に一度に足されて
	 * 固まる（PAGE 件ずつ足す意味がなくなる）
	 */
	let before: NostrEvent[] = [];
	$effect.pre(() => {
		const now = shownItems;
		untrack(() => {
			const first = now[0]?.id;
			const removed = feed?.trimmedNewer ? before.findIndex((e) => e.id === first) : 0;
			if (removed > 0) shown = Math.max(PAGE, shown - removed);
			before = now;
		});
	});

	// 下を読んでいる間に一覧が変わったら（上を外した・途中に遅れて届いた）、読んでいる投稿を同じ位置に保つ
	$effect.pre(() => {
		void visible;
		keeper?.changing();
	});
	$effect(() => {
		void visible;
		keeper?.changed();
	});

	/**
	 * 裏に回ったタブ（display: none）で一番上を見ていたものは、上から HIDDEN_KEEP 件だけ画面に残す。
	 * 開いたタブは見えていなくても画面ごと残るので、読み込んだぶん（最大200件の画像・埋め込みなど）を
	 * 持ち続けて、長く開いているうちにブラウザが重くなっていた（2026-12-15 2A案）。
	 * データ（items）はそのまま持っているので、戻って下へ読むと続きはすぐ出る。
	 * 下を読んでいたタブは、戻ったときに同じ位置を出せるように今のまま残す
	 */
	const HIDDEN_KEEP = 20;
	$effect(() => {
		const marker = top;
		if (!marker || typeof ResizeObserver === 'undefined') return;
		const ro = new ResizeObserver((entries) => {
			const hidden = entries.some((e) => e.contentRect.width === 0);
			if (hidden && !holding && shown > HIDDEN_KEEP) shown = HIDDEN_KEEP;
		});
		ro.observe(marker);
		return () => ro.disconnect();
	});

	/**
	 * 読み込みが終わって古い方へ進めたら、下端がまだ見えているかを見直す（見えていれば続けて読む）。
	 * IntersectionObserver は見え始めたときにしか知らせないため、読み込み中に下端が見えたままだと
	 * 止まってしまう。進めなかった（一番古い投稿が変わらなかった）ときは続けず、「もっと見る」を出す
	 * （リレーが返事をしないときに問い合わせ続けないように）
	 */
	let rearm = $state(0);
	let wasLoading = false;
	let oldestAtStart: string | undefined;
	$effect(() => {
		const now = loading;
		untrack(() => {
			const oldest = items.at(-1)?.id;
			if (now && !wasLoading) oldestAtStart = oldest;
			else if (!now && wasLoading && oldest !== oldestAtStart) rearm++;
			wasLoading = now;
		});
	});

	$effect(() => {
		if (!sentinel) return;
		// 付け直すと、その時点で見えているかが改めて知らされる（足しても下端がまだ見えていれば、続けて足す）
		void rearm;
		void shown;
		void more;
		const io = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				if (more) shown += PAGE;
				else onmore();
			},
			// 重ねた画面は中身だけがスクロールするので、root にその要素を渡す（渡さないと、手前から読み込む rootMargin が
			// 効かず、下端が見えてから足すことになる）
			{ root: host?.scroller() ?? null, rootMargin: '1000px 0px' }
		);
		io.observe(sentinel);
		return () => io.disconnect();
	});
</script>

<div class="top" bind:this={top}></div>

{#each visible as event (event.id)}
	<ItemBoundary>{@render item(event)}</ItemBoundary>
{/each}

<div class="foot" bind:this={sentinel}>
	{#if loading}
		<span>{t.common.loading}</span>
	{:else if shownItems.length === 0 && feed?.sparse && !exhausted}
		<!-- 手元で絞るタイムライン（メディアなど）は、読んだ範囲に無くても前にあるかもしれない -->
		<p class="none">{t.note.feedRangeEmpty}</p>
		<button type="button" onclick={onmore}>{t.common.loadMore}</button>
	{:else if shownItems.length === 0}
		<span>{empty}</span>
	{:else if exhausted && shown >= shownItems.length}
		<span>{t.common.noMore}</span>
	{:else}
		<button type="button" onclick={() => (shown < shownItems.length ? (shown += PAGE) : onmore())}>{t.common.showMore}</button>
	{/if}
</div>

<style>
	/* 位置を保つための余白（keepPlace.ts）が、まわりの余白と重なって消えないようにする */
	.top {
		display: flow-root;
	}
	.foot {
		padding: 1.25rem 1rem 6rem;
		text-align: center;
		color: var(--muted);
		font-size: 0.9rem;
	}
	/* ボタンと同じ高さにする（一番下で読み込みが始まった・終わったときに、差の分だけ画面が動かないように） */
	.foot > span {
		display: inline-block;
		padding: 0.4rem 0;
		border: 1px solid transparent;
	}
	.none {
		margin: 0 0 0.75rem;
	}
	button {
		font: inherit;
		padding: 0.4rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
</style>
