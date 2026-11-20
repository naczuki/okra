<script lang="ts" module>
	export interface TabDef {
		key: string;
		label: string;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		tabs,
		index = $bindable(0),
		panel
	}: {
		tabs: TabDef[];
		index?: number;
		panel: Snippet<[TabDef, boolean]>;
	} = $props();

	let scroller = $state<HTMLElement>();
	let tabbar = $state<HTMLElement>();
	/** 一度でも表示したタブ（表示したときに読み込みを始める） */
	let visited = $state<Record<string, boolean>>({});

	$effect(() => {
		const key = tabs[index]?.key;
		if (key && !visited[key]) visited[key] = true;
	});

	// 左右スワイプ（横スクロール＋scroll-snap）で表示中のタブを決める。
	// scrollsnapchange が使えるブラウザではスナップが確定したときに、
	// 使えないブラウザ（Firefox・Safari）ではスクロール位置から決める。
	const supportsSnapEvents =
		typeof HTMLElement !== 'undefined' && 'onscrollsnapchange' in HTMLElement.prototype;

	function onScroll() {
		if (!scroller || supportsSnapEvents) return;
		const i = Math.round(scroller.scrollLeft / scroller.clientWidth);
		if (i !== index && i >= 0 && i < tabs.length) index = i;
	}

	$effect(() => {
		if (!scroller || !supportsSnapEvents) return;
		const el = scroller;
		const onSnap = (e: Event) => {
			const target = (e as Event & { snapTargetInline?: Element | null }).snapTargetInline;
			const i = target ? [...el.children].indexOf(target) : -1;
			if (i >= 0 && i !== index) index = i;
		};
		el.addEventListener('scrollsnapchange', onSnap);
		return () => el.removeEventListener('scrollsnapchange', onSnap);
	});

	function select(i: number) {
		if (!scroller) return;
		if (i === index) {
			// 今のタブをもう一度押したら先頭へ
			scroller.children[i]?.scrollTo({ top: 0, behavior: 'smooth' });
			return;
		}
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		scroller.scrollTo({ left: i * scroller.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
		index = i;
	}

	// ---- 一番上に戻るボタン：今のタブを少し下までスクロールしたときだけ出す ----
	const TOP_THRESHOLD = 600;
	let showTop = $state(false);

	function onPanelScroll(i: number, e: Event) {
		if (i !== index) return;
		showTop = (e.currentTarget as HTMLElement).scrollTop > TOP_THRESHOLD;
	}

	// タブを切り替えたら、そのタブの位置で出すかどうかを決め直す
	$effect(() => {
		const panel = scroller?.children[index] as HTMLElement | undefined;
		showTop = !!panel && panel.scrollTop > TOP_THRESHOLD;
	});

	function toTop() {
		const panel = scroller?.children[index] as HTMLElement | undefined;
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		panel?.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'instant' });
	}

	// 表示中のタブ見出しが見えるようにする
	$effect(() => {
		const btn = tabbar?.children[index] as HTMLElement | undefined;
		btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});

	// タブの数が変わったとき・回転したときに位置を合わせ直す
	$effect(() => {
		if (!scroller) return;
		void tabs.length;
		const el = scroller;
		const ro = new ResizeObserver(() => {
			el.scrollTo({ left: index * el.clientWidth, behavior: 'instant' });
		});
		ro.observe(el);
		return () => ro.disconnect();
	});
</script>

<nav class="tabbar" bind:this={tabbar} aria-label="タブ">
	{#each tabs as tab, i (tab.key)}
		<button
			type="button"
			class:active={i === index}
			aria-current={i === index ? 'page' : undefined}
			onclick={() => select(i)}>{tab.label}</button
		>
	{/each}
</nav>

<div class="panels" bind:this={scroller} onscroll={onScroll}>
	{#each tabs as tab, i (tab.key)}
		<section
			class="panel"
			aria-label={tab.label}
			inert={i !== index ? true : undefined}
			onscroll={(e) => onPanelScroll(i, e)}
		>
			{@render panel(tab, !!visited[tab.key])}
		</section>
	{/each}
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
	.tabbar {
		display: flex;
		overflow-x: auto;
		scrollbar-width: none;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
		flex: none;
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
	.panels {
		flex: 1;
		min-height: 0;
		display: flex;
		overflow-x: auto;
		overflow-y: hidden;
		scroll-snap-type: x mandatory;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
	.panels::-webkit-scrollbar {
		display: none;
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
	.panel {
		flex: 0 0 100%;
		width: 100%;
		height: 100%;
		overflow-y: auto;
		overscroll-behavior-y: contain;
		scroll-snap-align: start;
		scroll-snap-stop: always;
	}
</style>
