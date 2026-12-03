/**
 * 左右のスワイプを拾う（タブの切り替え SwipeTabs.svelte と、重ねた画面の戻る・進む ViewFrame.svelte で使う）。
 * 指を離したときに、横に十分（60px 以上）・素早く（0.8 秒以内）・縦の2倍以上動いていれば1回と数える。
 *
 * window で拾い、どこで始めたスワイプを使うかは accept で決める（タイムラインの上・重ねた画面の上だけ）。タッチだけを見るので、マウス・トラックパッドの操作には関係しない
 */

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
 * ピンチで拡大しているか。見えている範囲（visualViewport）がページの幅（<html> の clientWidth）より狭いかで見る
 * （innerWidth は iOS の Safari では拡大すると見えている範囲の幅になるので使わない。
 * スクロールバーの場所の分ずれることがあるので、24px までの差は拡大と見なさない）。
 * visualViewport.scale は使わない：iPad の Safari では、窓を狭い幅から広げていくと、拡大していなくても scale が 1 より大きいまま
 * （1.07 など）になり、スワイプが効かなくなっていた（2026-12-03 にユーザーの iPad で確かめた。広い→狭いでは 1 のまま）
 */
function pinchZoomed(): boolean {
	const vv = window.visualViewport;
	return !!vv && document.documentElement.clientWidth - vv.width > 24;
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
		if (pinchZoomed()) return;
		const p = e.touches[0];
		if (!opts.accept(e.target, p.clientX)) return;
		if (ownsHorizontalGesture(e.target)) return;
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
		if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 2) return;
		if (e.timeStamp - start.t > SWIPE_MAX_MS) return;
		// 文字を選んでいる途中は使わない
		if (window.getSelection()?.toString()) return;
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
