import type { Attachment } from 'svelte/attachments';

/**
 * タブの中の見出し（通知の絞り込みの行・チャンネルの名前と説明など）を、スクロールしても上に固定する
 * （2026-12-21 A案「いつも固定」）。見た目は app.css の .tab-head で、ここでは高さを知らせるだけ。
 *
 * 高さは、その見出しをスクロールさせている入れ物（ページ全体か、重ねて開いた画面の中身）に --tab-head-h として入れる。
 *  - scroll-padding-top に足して、Tab キーで移ったフォーカスが見出しの下に隠れないようにする（WCAG 2.4.11）
 *  - FeedList が「一番上を見ているか」を決める線に足す
 * 裏に回ったタブ（display: none）の見出しは高さが 0 になる。そのときは自分が入れた値のときだけ消す
 * （切り替えた先のタブの見出しが先に入れた値を消さないように）
 */
const owners = new WeakMap<HTMLElement, Element>();

function scrollerOf(el: HTMLElement): HTMLElement {
	for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
		const y = getComputedStyle(p).overflowY;
		if (y === 'auto' || y === 'scroll') return p;
	}
	return document.documentElement;
}

export const tabHead: Attachment<HTMLElement> = (el) => {
	const target = scrollerOf(el);
	const set = (height: number) => {
		if (height > 0) {
			owners.set(target, el);
			target.style.setProperty('--tab-head-h', `${height}px`);
		} else if (owners.get(target) === el) {
			owners.delete(target);
			target.style.removeProperty('--tab-head-h');
		}
	};
	const ro = new ResizeObserver(() => set(el.offsetHeight));
	ro.observe(el);
	return () => {
		ro.disconnect();
		set(0);
	};
};

/**
 * 固定した見出しのボタンで開いた部分（グローバルのリレーの選択・説明など）。見出しの後ろ（タイムラインの先頭）に
 * 出るので、下を読んでいる最中に開くと見えない所に出る。見えていなければ、見える所までスクロールする
 */
export const revealOpened: Attachment<HTMLElement> = (el) => {
	requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }));
};
