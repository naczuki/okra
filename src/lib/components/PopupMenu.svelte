<script lang="ts" module>
	import { getContext, setContext, type Snippet } from 'svelte';

	const KEY = Symbol('popup-menu');

	/**
	 * CSS のアンカー配置（position-area）に対応しているか。対応していれば位置はブラウザに任せ、
	 * していなければ開いたときに JavaScript で決める（下の style の @supports と同じ条件）
	 */
	const anchorPositioning = typeof CSS !== 'undefined' && CSS.supports('position-area: block-end');

	/** 中の項目から、メニューを閉じる関数を取り出す */
	export function popupMenuCloser(): () => void {
		return getContext<(() => void) | undefined>(KEY) ?? (() => {});
	}
</script>

<script lang="ts">
	// ボタンのそばに浮かせて出すメニュー（Popover API）。
	// 開くボタンには popovertarget={id} を付け、このメニューはそのボタンのすぐ後ろに置く
	// （離れていると、ブラウザが読み上げ用の関連付け aria-details を自動で付けるため）。
	// ボタンをもう一度押すと閉じ、外を押すか Esc でも閉じる。
	// ボタンの右端にそろえて下に出し、入らなければ上（・左右を反対）に出す。上下どちらにも入らなければ、広いほうに収まる高さにして中をスクロールさせる。
	// 矢印キーで項目を移る「メニュー」ではなく、ボタンの集まりを浮かせて出す形なので、role="menu" は付けない。
	// 中身（MenuItem など）は開いている間だけ作る（タイムラインの投稿ごとに置くため）

	let {
		id,
		anchor,
		open = $bindable(false),
		label,
		side = false,
		children
	}: {
		id: string;
		/** メニューを寄せるボタン */
		anchor: HTMLElement | undefined;
		/** 開いているか（false にすると閉じる） */
		open?: boolean;
		/** メニューの名前（読み上げ用） */
		label: string;
		/**
		 * メニューの中の項目から開く、重ねて出すメニュー（「ミュート ›」など）。
		 * 項目の右（入らなければ左）に、元のメニューに少し重ねて出す（どちらにも入らなければ、さらに重ねて画面の中に収める）。上端は項目にそろえる
		 */
		side?: boolean;
		children: Snippet;
	} = $props();

	setContext(KEY, () => (open = false));

	let el = $state<HTMLElement>();
	/** アンカー配置に対応していないとき、位置を決めるまでは見せない（画面の真ん中に一瞬出るのを防ぐ） */
	let placed = $state(false);

	const GAP = 4;
	const MARGIN = 8;
	/** side のとき、元のメニューに重ねる幅 */
	const SIDE_OVERLAP = 24;
	/** side を右に出すとき、ここまでなら重ねて右に収める */
	const SIDE_OVERLAP_MAX = 96;

	/** ボタンが画面の外に出たら閉じる。アンカー配置に対応していなければ、ここで位置も決める */
	function place() {
		const menu = el;
		const a = anchor;
		if (!menu || !a || !menu.matches(':popover-open')) return;
		const r = a.getBoundingClientRect();
		const vw = document.documentElement.clientWidth;
		const vh = window.innerHeight;
		if (r.bottom < 0 || r.top > vh) {
			open = false;
			return;
		}
		// 上下どちらにも入りきらない（項目が多い・ボタンが画面の中ほど）ときは、広いほうに収まる高さにして
		// メニューの中をスクロールさせる（入りきらないまま下に出て、画面の下の項目が押せなくなるのを防ぐ）
		const below = vh - r.bottom - GAP - MARGIN;
		const above = r.top - GAP - MARGIN;
		const full = menu.scrollHeight + (menu.offsetHeight - menu.clientHeight);
		const fits = full <= below || full <= above;
		menu.style.maxHeight = fits ? '' : `${Math.max(below, above)}px`;
		if (side) {
			const w = menu.offsetWidth;
			const h = menu.offsetHeight;
			// 右に入れば右（元のメニューに少し重ねる）、入らなければ左（スマホなど）。左にも入らなければ、さらに重ねて画面の中に収める
			// （右は、重なりを SIDE_OVERLAP_MAX まで増やせば入るときも右）
			const right = Math.min(r.right - SIDE_OVERLAP, vw - w - MARGIN);
			const left =
				right >= r.right - SIDE_OVERLAP_MAX
					? right
					: Math.min(Math.max(MARGIN, r.left - w + SIDE_OVERLAP), vw - w - MARGIN);
			const top = Math.min(Math.max(MARGIN, r.top), vh - h - MARGIN);
			menu.style.left = `${Math.max(MARGIN, left)}px`;
			menu.style.top = `${Math.max(MARGIN, top)}px`;
			placed = true;
			return;
		}
		if (anchorPositioning) return;
		const w = menu.offsetWidth;
		const h = menu.offsetHeight;
		// 右端をボタンの右端にそろえる
		const left = Math.min(Math.max(MARGIN, r.right - w), vw - w - MARGIN);
		// 下に入れば下、入らなければ上。どちらにも入らなければ広いほう
		const down = h <= below || (h > above && below >= above);
		const top = down ? r.bottom + GAP : Math.max(MARGIN, r.top - GAP - h);
		menu.style.left = `${Math.max(MARGIN, left)}px`;
		menu.style.top = `${top}px`;
		placed = true;
	}

	function onbeforetoggle(e: Event) {
		const next = (e as ToggleEvent).newState === 'open';
		if (next) placed = false;
		// 中の項目を選んでいるまま閉じる（Esc など）と、中身を消すので選択位置がページの先頭に飛ぶ。
		// 開いたボタンに戻す。項目が確認などを開いて選択がそちらへ移ったときは、そのままにする
		else if (el?.contains(document.activeElement)) {
			const a = anchor;
			requestAnimationFrame(() => {
				const now = document.activeElement;
				if (a?.isConnected && (!now || now === document.body)) a.focus({ preventScroll: true });
			});
		}
		open = next;
	}

	// JavaScript で位置を決めるときは、実際に表示されてから（大きさが測れるようになってから）。
	// beforetoggle の時点ではまだ表示されていないので、toggle で決める
	function ontoggle(e: Event) {
		if ((e as ToggleEvent).newState === 'open') place();
	}

	// open を false にしたら閉じる（項目を押したときなど）
	$effect(() => {
		const menu = el;
		if (!menu) return;
		if (!open && menu.matches(':popover-open')) menu.hidePopover();
	});

	// 外を押して閉じるときは、押した先（アイコン・リンクなど）を動かさない。
	// Popover API の「外を押すと閉じる」は、閉じたあとの click をそのまま下の要素に届けるため、次の click を1回だけ止める
	function swallowNextClick() {
		const swallow = (e: Event) => {
			e.preventDefault();
			e.stopPropagation();
			done();
		};
		const done = () => {
			clearTimeout(timer);
			window.removeEventListener('click', swallow, { capture: true });
			window.removeEventListener('pointercancel', done, { capture: true });
		};
		const timer = setTimeout(done, 800);
		window.addEventListener('click', swallow, { capture: true });
		// 押したままスクロールした（click にならない）
		window.addEventListener('pointercancel', done, { capture: true });
	}

	$effect(() => {
		if (!open) return;
		const onpointerdown = (e: PointerEvent) => {
			const t = e.target as Node | null;
			if (!t || el?.contains(t) || anchor?.contains(t)) return;
			// 重ねて出したメニュー（side）の中を押したときは、外ではない
			const at = t instanceof Element ? t : t.parentElement;
			if (at?.closest('.popup')) return;
			swallowNextClick();
		};
		document.addEventListener('pointerdown', onpointerdown, { capture: true });
		return () => document.removeEventListener('pointerdown', onpointerdown, { capture: true });
	});

	// 開いている間は、スクロールや画面の大きさが変わったら付いていく（ボタンが画面の外に出たら閉じる）
	$effect(() => {
		if (!open) return;
		let frame = 0;
		const follow = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(place);
		};
		window.addEventListener('scroll', follow, { capture: true, passive: true });
		window.addEventListener('resize', follow);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener('scroll', follow, { capture: true });
			window.removeEventListener('resize', follow);
		};
	});
</script>

<!-- クリック・キー操作は止めるだけ（外側の投稿・引用カードのタップでスレッドが開かないように。メニューは DOM 上は投稿の中にある） -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	bind:this={el}
	{id}
	popover="auto"
	class="popup"
	class:side
	class:placed
	role="group"
	aria-label={label}
	{onbeforetoggle}
	{ontoggle}
	onclick={(e) => e.stopPropagation()}
	onkeydown={(e) => e.stopPropagation()}
>
	{#if open}{@render children()}{/if}
</div>

<style>
	.popup {
		padding: 0.35rem 0;
		min-width: 12rem;
		max-width: min(20rem, calc(100vw - 16px));
		max-height: calc(100dvh - 16px);
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--text);
		box-shadow:
			0 10px 30px rgb(0 0 0 / 0.18),
			0 2px 6px rgb(0 0 0 / 0.08);
	}
	/* CSS のアンカー配置：開くボタン（popovertarget で暗黙のアンカーになる）の右端にそろえて下に出し、
	   入らなければ上・左右反対に出す */
	@supports (position-area: block-end) {
		.popup {
			inset: auto;
			margin: 4px 0;
			position-area: block-end span-inline-start;
			position-try-fallbacks:
				flip-block,
				flip-inline,
				flip-block flip-inline;
		}
	}
	/* 対応していないブラウザと、重ねて出すメニュー（side）：既定の位置（画面の真ん中）をやめ、開いたときに place() で left・top を決める */
	@supports not (position-area: block-end) {
		.popup {
			position: fixed;
			inset: auto;
			margin: 0;
			visibility: hidden;
		}
		.popup.placed {
			visibility: visible;
		}
	}
	.popup.side {
		position: fixed;
		inset: auto;
		margin: 0;
		position-area: none;
		visibility: hidden;
	}
	.popup.side.placed {
		visibility: visible;
	}
</style>
