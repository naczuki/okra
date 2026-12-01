// 画面の幅に合わせたレイアウト（2026-12-01 にユーザーと決めた「A 左にメニュー」）。
//
// - 狭い画面（スマホ）：今までどおり、上にヘッダー・下にタブの見出し・真ん中に投稿ボタン
// - 広い画面（PC など）：ヘッダー・タブの見出し・投稿ボタンを左のメニューにまとめ、真ん中の列は今と同じ幅（最大 680px）
//   - メニューの幅が足りないときは、アイコンだけにする（文字は読み上げ用に残す）
//
// 切り替える幅は px ではなく文字の大きさ（設定の文字サイズ）の倍数で決める。文字を大きくすると要る幅も増えるため。
// メディアクエリの em は設定の文字サイズに連動しないので、スクリプトで決めて <html> の class（wide）で CSS に伝える。
// 真ん中の列の位置は CSS の変数 --col-left・--col-w（app.css）で、重ねて開く画面などもそれに合わせて置く

/** これより広ければ左にメニューを出す（文字 15px で 720px） */
const WIDE_EM = 48;
/** これより広ければメニューに文字も出す（文字 15px で 1110px） */
const NAV_FULL_EM = 74;

export const layout = $state({
	/** 左にメニューを出す */
	wide: false,
	/** 左のメニューに文字も出す（狭ければアイコンだけ） */
	navFull: false
});

/** 今の画面の幅と文字の大きさから決め直す（文字サイズの設定を変えたときにも呼ぶ） */
export function updateLayout() {
	const root = document.documentElement;
	// スクロールバーを除いた幅（100vw はスクロールバーを含むので、真ん中に置いた列とずれる）
	const width = root.clientWidth;
	const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
	layout.wide = width >= WIDE_EM * rem;
	layout.navFull = width >= NAV_FULL_EM * rem;
	root.classList.toggle('wide', layout.wide);
	root.style.setProperty('--page-w', `${width}px`);
}

/** 画面の大きさが変わるたびに決め直す。戻り値で止める */
export function watchLayout(): () => void {
	updateLayout();
	const ro = new ResizeObserver(() => updateLayout());
	ro.observe(document.documentElement);
	return () => ro.disconnect();
}
