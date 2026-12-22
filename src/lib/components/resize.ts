// 要素の大きさが変わったら知らせる。ResizeObserver はアプリで1つを使い回す。
// 投稿1件ごとに ResizeObserver を作って付けた直後にも測っていたときは、投稿を1件描くたびに画面全体の配置を
// 計算し直すことになり、タイムラインの最初の表示でいちばん重い処理になっていた（2026-12-22）。
// 1つにまとめると、全部を描き終えてから（画面に出る前に）1回でまとめて呼ばれるので、配置の計算も1回で済む
type OnResize = (entry: ResizeObserverEntry) => void;

const listeners = new WeakMap<Element, OnResize>();
let shared: ResizeObserver | undefined;

/**
 * el の大きさが決まったとき・変わったときに fn を呼ぶ（1つの要素に付けられるのは1つ）。
 * 最初の1回は、画面に出る前に呼ばれる（付けた直後に自分で測らなくてよい）。返す関数で外す
 */
export function onResize(el: Element, fn: OnResize): () => void {
	shared ??= new ResizeObserver((entries) => {
		for (const entry of entries) listeners.get(entry.target)?.(entry);
	});
	listeners.set(el, fn);
	shared.observe(el);
	return () => {
		if (listeners.get(el) !== fn) return;
		listeners.delete(el);
		shared?.unobserve(el);
	};
}
