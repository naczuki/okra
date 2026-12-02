<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { closeAllViews, viewStack } from '../stores/nav.svelte';
	import type { TabDef } from '../stores/tabs.svelte';
	import { goTop, setTopHost, TopHost } from '../stores/toTop.svelte';
	import ToTopButton from './ToTopButton.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';
	import { settings } from '../stores/settings.svelte';
	import { wheelStepper } from '../wheelTabs';

	let {
		tabs,
		active = $bindable(''),
		panel,
		header,
		covered = false,
		wide = false
	}: {
		tabs: TabDef[];
		/** 表示中のタブの key */
		active?: string;
		panel: Snippet<[TabDef, boolean]>;
		/** タブの上に固定して出すもの（ヘッダー）。タブの見出しは画面の下に固定する */
		header?: Snippet;
		/** 上に画面を重ねて開いている。隠れたタイムラインは読み上げ・Tab で入れないようにする（ヘッダーと下のタブは使えるまま） */
		covered?: boolean;
		/** 広い画面。タブの見出しは左のメニュー（SideMenu.svelte）に出すので、下には出さない */
		wide?: boolean;
	} = $props();

	// 表示中のタブ。見つからない（設定で隠した・ピン留めを外した・まだ読み込み中）ときは先頭のタブを出す。
	// active は書き換えない（覚えていたタブがあとから現れたら、そのタブを出すため）
	const index = $derived(Math.max(0, tabs.findIndex((t) => t.key === active)));
	const current = $derived(tabs[index]);

	let tabbar = $state<HTMLElement>();
	let topHeight = $state(0);
	let bottomHeight = $state(0);

	// 下に固定したタブの見出しの高さ（下端の余白を含む）を、投稿ボタン・↑・通知・中身の下の余白に知らせる
	$effect(() => {
		const root = document.documentElement;
		root.style.setProperty('--bottom-bar', `${wide ? 0 : bottomHeight}px`);
		return () => root.style.removeProperty('--bottom-bar');
	});
	/** 一度でも表示したタブ（表示したときに読み込みを始める） */
	let visited = $state<Record<string, boolean>>({});

	$effect(() => {
		const key = current?.key;
		if (key && !visited[key]) visited[key] = true;
	});

	// タブの中身はページ自体をスクロールさせる（ブラウザ標準の「引っ張って更新」が効くように）。
	// タブごとのスクロール位置を覚えておき、切り替えたときにアニメーションなしで戻す。
	const positions = new Map<string, number>();
	let shownKey: string | undefined;

	// ---- 一番上に戻るボタン（↑）：少し下（600px 以上）までスクロールしたときに出す ----
	// 古い方を読んで新しい方を外したタイムラインでは、一番上でも出す（押すと最新を読み直す）
	const TOP_THRESHOLD = 600;
	let showTop = $state(false);
	const host = new TopHost();
	setTopHost(host);
	let panelEls = $state<HTMLElement[]>([]);
	/** 表示中のタブにあるタイムライン */
	const currentFeeds = $derived(panelEls[index] ? host.feeds(panelEls[index]) : []);
	const trimmed = $derived(currentFeeds.some((f) => f.trimmedNewer));

	function onWindowScroll() {
		if (shownKey) positions.set(shownKey, window.scrollY);
		showTop = window.scrollY > TOP_THRESHOLD;
	}

	function toTop() {
		goTop(null, currentFeeds);
	}

	$effect(() => {
		const key = current?.key;
		if (!key) return;
		untrack(() => {
			if (key === shownKey) return;
			const first = shownKey === undefined;
			shownKey = key;
			if (!first) window.scrollTo({ top: positions.get(key) ?? 0, behavior: 'instant' });
			// 位置が変わらずスクロールが起きないときのために、ここでも決め直す
			showTop = window.scrollY > TOP_THRESHOLD;
		});
	});

	/**
	 * タブを出す（タブの見出し・ヘッダーのアプリ名から）。画面を重ねて開いていれば、全部閉じてからそのタブにする
	 * （そのときは同じタブでも一番上には戻さない）
	 */
	export function show(key: string) {
		if (viewStack().length > 0) {
			closeAllViews();
			if (current && key !== current.key) {
				positions.set(current.key, window.scrollY);
				active = key;
			}
			return;
		}
		select(key);
	}

	function select(key: string) {
		if (!current) return;
		if (key === current.key) {
			// 今のタブをもう一度押したら先頭へ（↑ と同じ）
			toTop();
			return;
		}
		positions.set(current.key, window.scrollY);
		active = key;
	}

	// 表示中のタブ見出しが見えるよう、見出しの列だけを横にずらす（ページは動かさない）
	$effect(() => {
		const bar = tabbar;
		const btn = bar?.children[index] as HTMLElement | undefined;
		if (!bar || !btn) return;
		const left = btn.offsetLeft;
		const right = left + btn.offsetWidth;
		if (left < bar.scrollLeft) bar.scrollLeft = left;
		else if (right > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = right - bar.clientWidth;
	});

	// ---- 左右スワイプでタブを切り替える（指を離したときにパッと切り替える。端では反対の端へ回る） ----
	const SWIPE_MIN = 60;
	let touch: { x: number; y: number; t: number } | null = null;

	/** 横にスクロールできるもの・入力欄などの上では、スワイプをタブの切り替えに使わない */
	function ownsHorizontalGesture(target: EventTarget | null, stop: Element): boolean {
		for (let n = target instanceof Element ? target : null; n && n !== stop; n = n.parentElement) {
			if (n.matches('input, textarea, select, video, [contenteditable]')) return true;
			if (n.scrollWidth > n.clientWidth + 1) {
				const ox = getComputedStyle(n).overflowX;
				if (ox === 'auto' || ox === 'scroll') return true;
			}
		}
		return false;
	}

	// 下のタブの見出しの上でホイールを回すとタブを切り替える（横のメニューと同じ。2026-12-02 にユーザーから）。
	// Shift＋ホイール・横のスクロールは、見出しの並びを横にスクロールする（ブラウザのまま）
	const wheelStep = wheelStepper((dir) => {
		const next = tabs[index + dir];
		if (next) show(next.key);
	});
	$effect(() => {
		const el = tabbar;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
			if (!settings.wheelSwitchTabs) return; // 設定でオフにしているとき
			e.preventDefault();
			wheelStep(e);
		};
		// ホイールを止めるには passive でないリスナーが要る
		el.addEventListener('wheel', onWheel, { passive: false });
		return () => el.removeEventListener('wheel', onWheel);
	});

	function ontouchstart(e: TouchEvent) {
		touch = null;
		if (e.touches.length !== 1) return;
		// ピンチで拡大しているときは、横の動きを拡大した画面の移動に使う
		if ((window.visualViewport?.scale ?? 1) > 1.01) return;
		if (ownsHorizontalGesture(e.target, e.currentTarget as Element)) return;
		const p = e.touches[0];
		touch = { x: p.clientX, y: p.clientY, t: e.timeStamp };
	}

	function ontouchmove(e: TouchEvent) {
		if (e.touches.length !== 1) touch = null;
	}

	function ontouchend(e: TouchEvent) {
		const start = touch;
		touch = null;
		if (!start || e.touches.length > 0) return;
		const p = e.changedTouches[0];
		if (!p) return;
		const dx = p.clientX - start.x;
		const dy = p.clientY - start.y;
		if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 2) return;
		if (e.timeStamp - start.t > 800) return;
		// 文字を選んでいる途中は切り替えない
		if (window.getSelection()?.toString()) return;
		// 端のタブからさらに進むと反対の端へ回る（最後→最初、最初→最後）
		if (tabs.length < 2) return;
		const next = tabs[(index + (dx < 0 ? 1 : -1) + tabs.length) % tabs.length];
		select(next.key);
	}
</script>

<svelte:window onscroll={onWindowScroll} />

<div class="tabs" style:--tabs-offset="{topHeight}px">
	<div class="top" bind:offsetHeight={topHeight}>
		{@render header?.()}
	</div>

	<!-- スワイプは補助（同じことはタブの見出しのボタンでできる） -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<main
		class="panels"
		inert={covered}
		{ontouchstart}
		{ontouchmove}
		{ontouchend}
		ontouchcancel={() => (touch = null)}
	>
		{#each tabs as tab, i (tab.key)}
			<section class="panel" aria-label={tab.list ? t.nav.tabListPrefix + tab.label : tab.label} hidden={i !== index} bind:this={panelEls[i]}>
				{@render panel(tab, !!visited[tab.key])}
			</section>
		{/each}
	</main>

	<!-- タブの見出しは画面の下に固定する（広い画面では左のメニューに出す） -->
	{#if !wide}
	<nav class="tabbar" bind:this={tabbar} bind:offsetHeight={bottomHeight} aria-label={t.common.tabs}>
		{#each tabs as tab, i (tab.key)}
			<button
				type="button"
				class:active={i === index}
				aria-current={i === index ? 'page' : undefined}
				onclick={() => show(tab.key)}
				>{#if tab.list}<!-- ピン留めしたリストの印。読み上げでは「リスト」と添える --><span class="mark"
						><Icon name="list" size="1em" /></span
					><span class="visually-hidden">{t.nav.tabListPrefix}</span>{/if}{tab.label}</button
			>
		{/each}
	</nav>
	{/if}
</div>

{#if (showTop || trimmed) && !covered}
	<ToTopButton onclick={toTop} />
{/if}

<style>
	.top {
		position: sticky;
		top: 0;
		z-index: 15;
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	/* 画面の下に固定する（幅はアプリの本体と同じ） */
	.tabbar {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		margin: 0 auto;
		max-width: 680px;
		z-index: 15;
		display: flex;
		overflow-x: auto;
		scrollbar-width: none;
		border-top: 1px solid var(--border);
		background: var(--surface);
		padding-bottom: env(safe-area-inset-bottom);
	}
	.tabbar::-webkit-scrollbar {
		display: none;
	}
	.tabbar button {
		position: relative;
		flex: none;
		font: inherit;
		font-size: 0.9rem;
		font-feature-settings: 'palt';
		padding: 0.7rem 1rem;
		background: none;
		border: none;
		color: var(--muted);
		cursor: pointer;
		max-width: 12em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tabbar .mark {
		display: inline-block;
		vertical-align: -0.125em;
		margin-right: 0.2em;
	}
	.tabbar button:hover {
		color: var(--text);
	}
	.tabbar button.active {
		color: var(--text);
		font-weight: 700;
	}
	/* 今のタブの印：上に短い太線（端は下だけ丸める）。色だけでなく太さと形でも分かる */
	.tabbar button.active::before {
		content: '';
		position: absolute;
		top: 0;
		left: 50%;
		translate: -50% 0;
		width: 1.75rem;
		height: 3px;
		border-radius: 0 0 3px 3px;
		background: var(--accent);
	}
	@media (forced-colors: active) {
		.tabbar button.active::before {
			background: Highlight;
		}
	}
	/* 中身が短いタブでも、画面の下までスワイプを受け付ける。下のタブの見出しに隠れない分を空ける */
	.panels {
		min-height: calc(100dvh - var(--tabs-offset, 0px));
		padding-bottom: var(--bottom-bar, 0px);
	}
	.panel[hidden] {
		display: none;
	}
</style>
