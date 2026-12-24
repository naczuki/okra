// タイムラインの途中に投稿が出入りしても、読んでいる投稿を画面の同じ位置に保つ。
// 下へ読み進めると、上限を超えた新しい方（画面のずっと上）を外す。ブラウザのスクロールの固定（scroll anchoring）が
// あれば位置は保たれるが、Safari には 27 まで無く、外した分だけ先の投稿まで飛んでいた（2026-12-24）

/** ブラウザが自分で位置を保つか（保つなら、二重にずらさないよう何もしない） */
function browserKeepsPlace(): boolean {
	return CSS.supports('overflow-anchor', 'auto');
}

/**
 * 一覧（top の次から foot の前まで）で画面に見えている投稿の位置を覚える。一覧を変える直前に呼び、
 * 変えた直後（描画される前）に戻り値を呼ぶと、その投稿が同じ位置に来るようにスクロールする。
 * scroller が無ければページ自体のスクロール
 */
export function keepPlace(top: Element, foot: Element, scroller: Element | null): (() => void) | undefined {
	if (browserKeepsPlace()) return undefined;
	const line = scroller?.getBoundingClientRect().top ?? 0;
	// 一番上に見えている投稿が無くなっても、残ったものに合わせられるように、それより下も覚えておく
	const places: { el: Element; y: number }[] = [];
	for (let el = foot.previousElementSibling; el && el !== top; el = el.previousElementSibling) {
		const rect = el.getBoundingClientRect();
		if (rect.height === 0) continue;
		// 見えている投稿が無い（下端だけが見えている）ときは、一番下の投稿に合わせる
		if (rect.bottom <= line && places.length > 0) break;
		places.unshift({ el, y: rect.top });
		if (rect.bottom <= line) break;
	}
	return () => {
		const kept = places.find((p) => p.el.isConnected);
		if (!kept) return;
		const diff = kept.el.getBoundingClientRect().top - kept.y;
		if (Math.abs(diff) >= 1) (scroller ?? window).scrollBy({ top: diff, behavior: 'instant' });
	};
}
