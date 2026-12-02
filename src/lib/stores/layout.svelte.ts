// 画面の幅に合わせたレイアウト（2026-12-01〜02 にユーザーと決めた「横にメニュー」）。
//
// - 狭い画面（スマホ）：今までどおり、上にヘッダー・下にタブの見出し・真ん中に投稿ボタン
// - 広い画面（PC・大きいタブレットなど）：ヘッダー・タブの見出し・投稿ボタンを横のメニューにまとめ、
//   真ん中の列は今と同じ幅（最大 680px）。メニューは列にくっつけ、2つまとめて画面の真ん中に置く
//   - メニューは列の左右どちらにも置ける（メニューの上の ▷ ◁ で切り替え、覚えておく）
//   - メニューの幅が足りないときは、アイコンだけにする（文字は読み上げ用に残す）
//
// 切り替える幅は px ではなく文字の大きさ（設定の文字サイズ）の倍数で決める。文字を大きくすると要る幅も増えるため。
// メディアクエリの em は設定の文字サイズに連動しないので、スクリプトで決めて <html> の class（wide・nav-right）で CSS に伝える。
// 真ん中の列の位置は CSS の変数 --col-left・--col-w（app.css）で、重ねて開く画面などもそれに合わせて置く
import { loadJson, saveJson } from './storage';

/** これより広ければ横にメニューを出す（文字 15px で 720px） */
const WIDE_EM = 48;
/** これより広ければメニューに文字も出す（文字 15px で 1110px） */
const NAV_FULL_EM = 74;

const SIDE_KEY = 'okra:nav-side';

export type NavSide = 'left' | 'right';

export const layout = $state({
	/** 横にメニューを出す */
	wide: false,
	/** 横のメニューに文字も出す（狭ければアイコンだけ） */
	navFull: false,
	/** メニューを列の左右どちらに置くか */
	side: (loadJson<{ side: NavSide }>(SIDE_KEY, { side: 'left' }).side === 'right' ? 'right' : 'left') as NavSide
});

/** 今の画面の幅と文字の大きさから決め直す（文字サイズの設定を変えたときにも呼ぶ） */
export function updateLayout() {
	const root = document.documentElement;
	// スクロールバー（の場所）を除いた幅（100vw はスクロールバーを含むので、真ん中に置いた列とずれる）。
	// app.css で scrollbar-gutter: stable にしているので、スクロールバーが出ていなくても場所を空けた幅になる。
	// root.clientWidth は Chromium ではスクロールバーが出ていないとき空けた場所を含んでしまうので使わない
	const width = root.getBoundingClientRect().width;
	const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
	layout.wide = width >= WIDE_EM * rem;
	layout.navFull = width >= NAV_FULL_EM * rem;
	root.classList.toggle('wide', layout.wide);
	root.classList.toggle('nav-right', layout.side === 'right');
	root.style.setProperty('--page-w', `${width}px`);
}

/** メニューを反対側へ動かす（覚えておく） */
export function toggleNavSide() {
	layout.side = layout.side === 'left' ? 'right' : 'left';
	saveJson(SIDE_KEY, { side: layout.side });
	document.documentElement.classList.toggle('nav-right', layout.side === 'right');
}

/** 画面の大きさが変わるたびに決め直す。戻り値で止める */
export function watchLayout(): () => void {
	updateLayout();
	const ro = new ResizeObserver(() => updateLayout());
	ro.observe(document.documentElement);
	return () => ro.disconnect();
}

/**
 * PC として扱うか（投稿欄を別ウィンドウに出せるようにするか）。
 * マウスかトラックパッドで操作していて、画面が 1024px 以上あり、ブラウザがモバイル端末と言っていないとき。
 * iPad などの「PC 版サイトを表示」で当てはまっても外さない（別のタブで開くが、自分で切り替えた人なら分かる。ユーザーと 2026-12-02 に決めた）
 */
export function isDesktop(): boolean {
	if (typeof window === 'undefined') return false;
	const mobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
	return window.matchMedia('(hover: hover) and (pointer: fine)').matches && screen.width >= 1024 && mobile !== true;
}
