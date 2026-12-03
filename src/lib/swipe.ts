/**
 * 左右のスワイプを拾う（タブの切り替え SwipeTabs.svelte と、重ねた画面の戻る・進む ViewFrame.svelte で使う）。
 * 指を離したときに、横に十分（60px 以上）・素早く（0.8 秒以内）・縦の2倍以上動いていれば1回と数える。
 *
 * window で拾い、どこで始めたスワイプを使うかは accept で決める（タイムラインの上・重ねた画面の上だけ）。タッチだけを見るので、マウス・トラックパッドの操作には関係しない
 */


// ---- 調べる表示（一時的。iPad の Safari で効かない・逆になる件を調べるため。URL に ?swipedebug を付けると出る） ----
const DEBUG = typeof location !== 'undefined' && /[?&]swipedebug/.test(location.search);
let dbgBox: HTMLElement | null = null;
const dbgLines: string[] = [];
export function dbg(msg: string) {
	if (!DEBUG) return;
	if (!dbgBox) {
		dbgBox = document.createElement('pre');
		dbgBox.style.cssText =
			'position:fixed;left:4px;bottom:4px;z-index:99999;max-width:min(96vw,560px);max-height:45vh;overflow:auto;margin:0;padding:6px;font:11px/1.35 monospace;background:rgba(0,0,0,.82);color:#fff;white-space:pre-wrap;pointer-events:none;border-radius:6px';
		document.body.append(dbgBox);
		const vv = window.visualViewport;
		dbgLines.push(
			`UA ${navigator.userAgent}`,
			`touchPts ${navigator.maxTouchPoints} dpr ${devicePixelRatio}`
		);
		const size = () =>
			dbg(`size inner ${innerWidth}x${innerHeight} vv ${vv?.width.toFixed(0)}x${vv?.height.toFixed(0)} scale ${vv?.scale.toFixed(2)} html ${document.documentElement.className}`);
		window.addEventListener('resize', size);
		size();
		window.addEventListener('popstate', () => dbg('popstate ' + location.pathname));
		window.addEventListener('wheel', (e: WheelEvent) => dbg(`wheel dx ${e.deltaX.toFixed(0)} dy ${e.deltaY.toFixed(0)}`), { passive: true, capture: true });
		window.addEventListener('pointerdown', (e: PointerEvent) => dbg(`pointerdown ${e.pointerType} x ${e.clientX.toFixed(0)}`), { passive: true, capture: true });
		window.addEventListener('touchcancel', () => dbg('touchcancel'), { passive: true, capture: true });
	}
	dbgLines.push(msg);
	while (dbgLines.length > 24) dbgLines.splice(2, 1);
	dbgBox.textContent = dbgLines.join('\n');
}
function describe(t: EventTarget | null): string {
	if (!(t instanceof Element)) return String(t);
	const path: string[] = [];
	for (let n: Element | null = t; n && path.length < 4; n = n.parentElement) {
		path.push(n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.split(' ')[0] : ''));
	}
	return path.join('<');
}

const SWIPE_MIN = 60;
const SWIPE_MAX_MS = 800;

/** 横にスクロールできるもの・入力欄などの上では、スワイプを使わない */
function ownsHorizontalGesture(target: EventTarget | null): boolean {
	for (let n = target instanceof Element ? target : null; n && n !== document.documentElement; n = n.parentElement) {
		if (n.matches('input, textarea, select, video, [contenteditable]')) return true;
		if (n.scrollWidth > n.clientWidth + 1) {
			const ox = getComputedStyle(n).overflowX;
			if (ox === 'auto' || ox === 'scroll') return true;
		}
	}
	return false;
}

/**
 * スワイプを拾い始める。戻り値で止める。
 * onswipe の dir は、指を右から左へ動かしたら 1（次へ）、左から右へ動かしたら -1（前へ）。スマホのタブの切り替えと同じ向き
 */
export function watchSwipe(opts: {
	/** このタッチで始めたスワイプを使うか（そのときの画面の状態も見る） */
	accept: (target: EventTarget | null, x: number) => boolean;
	onswipe: (dir: 1 | -1) => void;
}): () => void {
	let touch: { x: number; y: number; t: number } | null = null;

	const onstart = (e: TouchEvent) => {
		touch = null;
		if (e.touches.length !== 1) return;
		// ピンチで拡大しているときは、横の動きを拡大した画面の移動に使う
		const p = e.touches[0];
		if ((window.visualViewport?.scale ?? 1) > 1.01) return dbg(`start x ${p.clientX.toFixed(0)} 拡大中 ${window.visualViewport?.scale}`);
		if (!opts.accept(e.target, p.clientX)) return dbg(`start x ${p.clientX.toFixed(0)} 対象外 ${describe(e.target)}`);
		if (ownsHorizontalGesture(e.target)) return dbg(`start x ${p.clientX.toFixed(0)} 横スクロール/入力欄 ${describe(e.target)}`);
		dbg(`start x ${p.clientX.toFixed(0)} y ${p.clientY.toFixed(0)} ${describe(e.target)}`);
		touch = { x: p.clientX, y: p.clientY, t: e.timeStamp };
	};
	const onmove = (e: TouchEvent) => {
		if (e.touches.length !== 1) touch = null;
	};
	const onend = (e: TouchEvent) => {
		const start = touch;
		touch = null;
		if (!start || e.touches.length > 0) return;
		const p = e.changedTouches[0];
		if (!p) return;
		const dx = p.clientX - start.x;
		const dy = p.clientY - start.y;
		const dt = e.timeStamp - start.t;
		const info = `end dx ${dx.toFixed(0)} dy ${dy.toFixed(0)} ${dt.toFixed(0)}ms`;
		if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 2) return dbg(info + ' → 短い/斜め');
		if (dt > SWIPE_MAX_MS) return dbg(info + ' → 遅い');
		// 文字を選んでいる途中は使わない
		if (window.getSelection()?.toString()) return dbg(info + ' → 文字を選択中');
		dbg(info + (dx < 0 ? ' → 次へ' : ' → 前へ'));
		opts.onswipe(dx < 0 ? 1 : -1);
	};
	const oncancel = () => (touch = null);

	window.addEventListener('touchstart', onstart, { passive: true });
	window.addEventListener('touchmove', onmove, { passive: true });
	window.addEventListener('touchend', onend);
	window.addEventListener('touchcancel', oncancel);
	return () => {
		window.removeEventListener('touchstart', onstart);
		window.removeEventListener('touchmove', onmove);
		window.removeEventListener('touchend', onend);
		window.removeEventListener('touchcancel', oncancel);
	};
}
