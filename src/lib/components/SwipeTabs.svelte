<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { TabDef } from '../stores/tabs.svelte';

	let {
		tabs,
		active = $bindable(''),
		panel,
		header
	}: {
		tabs: TabDef[];
		/** 表示中のタブの key */
		active?: string;
		panel: Snippet<[TabDef, boolean]>;
		/** タブの上に、タブの見出しと一緒に固定して出すもの（ヘッダー） */
		header?: Snippet;
	} = $props();

	// 表示中のタブ。見つからない（設定で隠した・ピン留めを外した・まだ読み込み中）ときは先頭のタブを出す。
	// active は書き換えない（覚えていたタブがあとから現れたら、そのタブを出すため）
	const index = $derived(Math.max(0, tabs.findIndex((t) => t.key === active)));
	const current = $derived(tabs[index]);

	let tabbar = $state<HTMLElement>();
	let topHeight = $state(0);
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

	// ---- 一番上に戻るボタン：少し下（600px 以上）までスクロールしたときだけ出す ----
	const TOP_THRESHOLD = 600;
	let showTop = $state(false);

	function onWindowScroll() {
		if (shownKey) positions.set(shownKey, window.scrollY);
		showTop = window.scrollY > TOP_THRESHOLD;
	}

	function toTop() {
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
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

	function select(key: string) {
		if (!current) return;
		if (key === current.key) {
			// 今のタブをもう一度押したら先頭へ
			const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
			window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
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

	// ---- 左右スワイプでタブを切り替える（指を離したときにパッと切り替える） ----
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
		const next = tabs[index + (dx < 0 ? 1 : -1)];
		if (next) select(next.key);
	}
</script>

<svelte:window onscroll={onWindowScroll} />

<div class="tabs" style:--tabs-offset="{topHeight}px">
	<div class="top" bind:offsetHeight={topHeight}>
		{@render header?.()}
		<nav class="tabbar" bind:this={tabbar} aria-label="タブ">
			{#each tabs as tab, i (tab.key)}
				<button
					type="button"
					class:active={i === index}
					aria-current={i === index ? 'page' : undefined}
					onclick={() => select(tab.key)}>{tab.label}</button
				>
			{/each}
		</nav>
	</div>

	<!-- スワイプは補助（同じことはタブの見出しのボタンでできる） -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="panels"
		{ontouchstart}
		{ontouchmove}
		{ontouchend}
		ontouchcancel={() => (touch = null)}
	>
		{#each tabs as tab, i (tab.key)}
			<section class="panel" aria-label={tab.label} hidden={i !== index}>
				{@render panel(tab, !!visited[tab.key])}
			</section>
		{/each}
	</div>
</div>

{#if showTop}
	<button type="button" class="to-top" aria-label="一番上に戻る" title="一番上に戻る" onclick={toTop}>
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
			><path
				d="M12 19V5M5.5 11.5 12 5l6.5 6.5"
				fill="none"
				stroke="currentColor"
				stroke-width="2.2"
				stroke-linecap="round"
				stroke-linejoin="round"
			/></svg
		>
	</button>
{/if}

<style>
	.top {
		position: sticky;
		top: 0;
		z-index: 15;
		background: var(--surface);
	}
	.tabbar {
		position: relative;
		display: flex;
		overflow-x: auto;
		scrollbar-width: none;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}
	.tabbar::-webkit-scrollbar {
		display: none;
	}
	.tabbar button {
		flex: none;
		font: inherit;
		font-size: 0.9rem;
		padding: 0.6rem 0.9rem;
		background: none;
		border: none;
		border-bottom: 2px solid transparent;
		color: var(--muted);
		cursor: pointer;
		max-width: 12em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tabbar button.active {
		color: var(--text);
		font-weight: 600;
		border-bottom-color: var(--accent);
	}
	/* 右下の投稿ボタンと反対の左下に出す */
	.to-top {
		position: fixed;
		left: max(1.25rem, calc(50vw - 340px + 1.25rem));
		bottom: calc(1.25rem + 6px + env(safe-area-inset-bottom));
		z-index: 10;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
		cursor: pointer;
	}
	/* 中身が短いタブでも、画面の下までスワイプを受け付ける */
	.panels {
		min-height: calc(100dvh - var(--tabs-offset, 0px));
	}
	.panel[hidden] {
		display: none;
	}
</style>
