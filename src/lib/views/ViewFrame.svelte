<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import ToTopButton from '../components/ToTopButton.svelte';
	import { onMount, type Snippet } from 'svelte';
	import { closeView } from '../stores/nav.svelte';
	import { goTop, setTopHost, TopHost } from '../stores/toTop.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import { t } from '../i18n';
	import { watchSwipe } from '../swipe';

	let {
		title,
		children,
		actions,
		onrefresh,
		onback,
		footer,
		wide = false
	}: {
		title: string;
		children: Snippet;
		/** ヘッダーの右端に置くもの（プロフィールのフォローボタンなど） */
		actions?: Snippet;
		/**
		 * 画面の中身を読み直す。渡すと、中身の一番上で下に引っ張って離すと読み直す
		 * （重ねた画面ではブラウザの「引っ張って更新」が起きないため）。
		 * ヘッダーには再読み込みのボタンを置かない（2026-11-30 にユーザーと決めた。PC 向けにはプロフィールの「…」に置く）
		 */
		onrefresh?: () => Promise<unknown>;
		/** ヘッダーの「戻る」を押したとき。渡すと closeView の代わりにこれを呼ぶ（書きかけを捨てるか確かめるなど） */
		onback?: () => void;
		/** 画面の下に固定して出すもの（記事を書く画面の「公開する」の行など）。中身と一緒にスクロールしない */
		footer?: Snippet;
		/** 広い画面では真ん中の列より広げる（記事を書く画面で、本文と見た目を左右に並べるため） */
		wide?: boolean;
	} = $props();

	/** これだけ引っ張って離すと読み直す（px。指の動きの半分だけ動かす） */
	const THRESHOLD = 64;
	/** 引っ張れる上限（px） */
	const MAX_PULL = 96;
	/** すぐ終わっても回っているのが見えるよう、最低これだけ出しておく（ms） */
	const MIN_SPIN = 400;

	let body: HTMLDivElement | undefined = $state();
	let heading: HTMLHeadingElement | undefined = $state();

	// 開いたら見出しにフォーカスを移す（読み上げで画面の名前が読まれ、次の Tab で画面の中に入る）。
	// 閉じたら、開いたときに押したボタンへ戻す（ほかの場所へ移っていたらそのまま）
	onMount(() => {
		const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		heading?.focus({ preventScroll: true });
		return () => {
			requestAnimationFrame(() => {
				const now = document.activeElement;
				if (now && now !== document.body && now.isConnected) return;
				if (opener?.isConnected && !opener.closest('[inert]')) {
					opener.focus({ preventScroll: true });
					return;
				}
				// 押したボタンが無くなっていたら、残っている一番上の画面の見出しへ
				const frames = [...document.querySelectorAll<HTMLElement>('.frame h2')].filter((h) => !h.closest('[inert]'));
				frames.at(-1)?.focus({ preventScroll: true });
			});
		};
	});
	let pull = $state(0);
	let dragging = $state(false);
	let refreshing = $state(false);

	/** 読み直す（引っ張って更新と同じく、丸を回して見せる）。画面の「…」の「再読み込み」から呼ぶ */
	export async function refresh() {
		if (!onrefresh || refreshing) return;
		refreshing = true;
		const started = performance.now();
		try {
			await onrefresh();
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			const rest = MIN_SPIN - (performance.now() - started);
			if (rest > 0) await new Promise((r) => setTimeout(r, rest));
			refreshing = false;
		}
	}

	// 引っ張って更新：一番上にいるときに、最初の動きが下向き（縦）なら引っ張る操作として扱う。
	// それ以外（上向き・横向き、途中から始めたもの）はふつうのスクロールのまま触らない
	$effect(() => {
		const el = body;
		if (!el || !onrefresh) return;
		let startX = 0;
		let startY = 0;
		let mode: 'undecided' | 'pull' | 'ignore' = 'ignore';

		const reset = () => {
			mode = 'ignore';
			dragging = false;
			pull = 0;
		};
		const onstart = (e: TouchEvent) => {
			if (refreshing || e.touches.length !== 1 || el.scrollTop > 0) {
				mode = 'ignore';
				return;
			}
			startX = e.touches[0].clientX;
			startY = e.touches[0].clientY;
			mode = 'undecided';
		};
		const onmove = (e: TouchEvent) => {
			if (mode === 'ignore') return;
			if (e.touches.length !== 1) return reset();
			const dx = e.touches[0].clientX - startX;
			const dy = e.touches[0].clientY - startY;
			if (mode === 'undecided') {
				if (dx === 0 && dy === 0) return;
				if (dy <= 0 || Math.abs(dx) > dy || el.scrollTop > 0) {
					mode = 'ignore';
					return;
				}
				mode = 'pull';
				dragging = true;
			}
			// 引っ張っている間は、中身のスクロール（端での跳ね返りなどの効果も）を止める
			if (e.cancelable) e.preventDefault();
			pull = Math.min(MAX_PULL, Math.max(0, dy / 2));
		};
		const onend = () => {
			const go = mode === 'pull' && pull >= THRESHOLD;
			reset();
			if (go) void refresh();
		};

		el.addEventListener('touchstart', onstart, { passive: true });
		// preventDefault するので passive にしない
		el.addEventListener('touchmove', onmove, { passive: false });
		el.addEventListener('touchend', onend);
		el.addEventListener('touchcancel', reset);
		return () => {
			el.removeEventListener('touchstart', onstart);
			el.removeEventListener('touchmove', onmove);
			el.removeEventListener('touchend', onend);
			el.removeEventListener('touchcancel', reset);
		};
	});

	// ---- 左右のスワイプで戻る・進む（2026-12-03 にユーザーから。はじめは検索画面だけ、同じ日に重ねる画面すべてへ） ----
	// 指を左から右へ動かすと「戻る」（ヘッダーの ← と同じ。書きかけを捨てるか確かめる画面ではそれも同じ）、
	// 右から左へ動かすと「進む」（ブラウザの進む）。タブの切り替えと同じ向き（右へ払うと前、左へ払うと次）。
	// 一番上の画面のときだけ、その画面の上で効く（src/lib/swipe.ts）。横のメニュー・列の外の余白では使わない。
	// 画面の左右の端から始めたものは、ブラウザ・OS の「戻る」の操作と重ならないよう使わない
	const EDGE = 24;
	let frame = $state<HTMLElement>();
	$effect(() => {
		const el = frame;
		if (!el) return;
		return watchSwipe({
			accept: (target, x) => {
				if (x < EDGE || x > window.innerWidth - EDGE) return false;
				if (el.closest('[inert]') || !(target instanceof Node)) return false;
				return el.contains(target);
			},
			onswipe: (dir) => {
				if (dir > 0) history.forward();
				else if (onback) onback();
				else closeView();
			}
		});
	});

	const offset = $derived(refreshing ? THRESHOLD : pull);
	const ready = $derived(pull >= THRESHOLD);

	// ---- 一番上に戻るボタン（↑）：タイムラインのある画面で、少し下（600px 以上）までスクロールしたときに出す ----
	// 古い方を読んで新しい方を外したタイムラインでは、一番上でも出す（押すと最新を読み直す）
	const TOP_THRESHOLD = 600;
	let scrolledDown = $state(false);
	const host = new TopHost(() => body);
	setTopHost(host);
	const feeds = $derived(host.feeds());
	const showTop = $derived(feeds.length > 0 && (scrolledDown || feeds.some((f) => f.trimmedNewer)));

	function toTop() {
		goTop(body, feeds);
		// ↑ は一番上で消えるので、フォーカスを中身（スクロールするところ）に移す（キーボードでそのまま動かせるように）
		body?.focus({ preventScroll: true });
	}
</script>

<!-- 重ねて開く画面。開いている間は下のタイムラインの main が inert（無いのと同じ）なので、この画面を main にする
     （読み上げの「本文へ移動」がここに来るように。2026-12-22）。見出しの行がページ全体のヘッダー（banner）と重なることもない -->
<main class="frame" class:wide aria-label={title} bind:this={frame}>
	<header>
		<button type="button" aria-label={t.views.back} onclick={() => (onback ? onback() : closeView())}><Icon name="arrow-left" size={22} /></button>
		<h2 tabindex="-1" bind:this={heading}>{title}</h2>
		{#if actions}
			<div class="actions">{@render actions()}</div>
		{/if}
	</header>
	<div class="main">
		{#if onrefresh}
			<div
				class="pull"
				class:dragging
				class:ready
				class:spinning={refreshing}
				style:--offset="{offset}px"
				style:--turn={refreshing ? 0 : Math.min(pull / THRESHOLD, 1.5)}
				style:opacity={Math.min(1, offset / 32)}
				aria-hidden="true"
			>
				<Icon name="refresh" size={20} />
			</div>
			<span class="visually-hidden" role="status">{refreshing ? t.views.refreshing : ''}</span>
		{/if}
		<div
			class="body"
			tabindex="-1"
			bind:this={body}
			onscroll={() => (scrolledDown = !!body && body.scrollTop > TOP_THRESHOLD)}
		>
			{@render children()}
		</div>
	</div>
	{#if footer}
		<div class="footer">{@render footer()}</div>
	{/if}
	{#if showTop}
		<ToTopButton onclick={toTop} />
	{/if}
</main>

<style>
	/* アプリのヘッダー（上）とタブの見出し（下）は出したままにして、その間に重ねる。
	   幅・背景・左右の線はアプリの本体（Main.svelte の .app）と同じにする（広い画面でも同じ列に見えるように） */
	.frame {
		position: fixed;
		top: var(--top-bar, 0px);
		bottom: var(--bottom-bar, 0px);
		left: 0;
		right: 0;
		max-width: 680px;
		margin-inline: auto;
		z-index: 20;
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border-inline: 1px solid var(--border);
	}
	/* 広い画面：左のメニューは出したままにして、真ん中の列にだけ重ねる */
	:global(html.wide) .frame {
		left: var(--col-left);
		right: auto;
		width: var(--col-w);
		max-width: none;
		margin: 0;
	}
	/* 広げる画面（記事を書く画面）：狭い画面では同じ。広い画面では --wide-left・--wide-w（app.css）の幅にする */
	.frame.wide {
		max-width: 1160px;
	}
	:global(html.wide) .frame.wide {
		left: var(--wide-left);
		width: var(--wide-w);
	}
	.frame.wide .body > :global(*) {
		max-width: none;
	}
	.footer {
		flex: none;
		border-top: 1px solid var(--border);
		background: var(--surface);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 1rem 0.4rem 0.4rem;
		background: var(--surface);
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
		flex: none;
		/* 幅が狭く文字が大きいと、右のボタン（プロフィールを編集など）が画面の外に切れるので、次の行に送る */
		flex-wrap: wrap;
	}
	header:has(.actions) {
		padding-right: 0.6rem;
	}
	.actions {
		flex: 0 1 auto;
		max-width: 100%;
		margin-left: auto;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 0.4rem;
	}
	header > button {
		display: grid;
		place-items: center;
		flex: none;
		font: inherit;
		font-size: 1.2rem;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		border: none;
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	header > button:hover {
		background: var(--surface-2);
	}
	/* 開いたときにフォーカスを移すだけで、押せるものではないので枠は出さない */
	h2:focus {
		outline: none;
	}
	h2 {
		/* 題名が 4em より狭くなるときは、右のボタンを次の行に送る */
		flex: 1 1 4em;
		min-width: 0;
		margin: 0;
		font-size: 1rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.main {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		/* 引っ張る前の丸（上に隠してある）をヘッダーに重ねない */
		overflow: clip;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		/* 長い URL などで横にはみ出さない */
		overflow-x: clip;
		overflow-wrap: anywhere;
		overscroll-behavior-y: contain;
		/* 中に固定した見出し（チャンネルの名前と説明など、tabHead.ts）は、この中の一番上に付ける。
		   フォーカスを移したときは見出しの下に隠れないよう、その高さ分を空けてスクロールさせる */
		--tabs-offset: 0px;
		scroll-padding-top: var(--tab-head-h, 0px);
	}
	/* ↑ を押したあとにフォーカスを移す先。枠は出さない */
	.body:focus {
		outline: none;
	}
	.body > :global(*) {
		max-width: 680px;
		margin-inline: auto;
	}

	/* 引っ張って更新の丸：引っ張った分だけ上から下りてきて、矢印が回る */
	.pull {
		position: absolute;
		top: 0;
		left: 50%;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: 0 2px 8px rgb(0 0 0 / 0.15);
		color: var(--muted);
		pointer-events: none;
		transform: translate(-50%, calc(var(--offset) - 48px));
		transition:
			transform 0.2s ease,
			opacity 0.2s ease;
	}
	.pull.dragging {
		transition: none;
	}
	.pull.ready,
	.pull.spinning {
		color: var(--accent);
	}
	.pull > :global(svg) {
		rotate: calc(var(--turn) * 270deg);
	}
	.pull.spinning > :global(svg) {
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			rotate: 360deg;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pull {
			transition: none;
		}
		.pull.spinning > :global(svg) {
			animation: none;
		}
	}
</style>
