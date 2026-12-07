// 画像をアプリの中で大きく出す画面（本文の画像・投稿画面に添付した画像や動画を押したとき）。前後に送れる
export const imageViewer = $state({
	open: false,
	urls: [] as string[],
	/** urls と同じ並びで、動画なら true（本文の画像から開いたときは空） */
	videos: [] as boolean[],
	/** urls と同じ並びで、説明（imeta の alt）。無ければ undefined */
	alts: [] as (string | undefined)[],
	index: 0,
	/** 投稿欄の添付から開いたとき：並べ替え（from 番目を to 番目へ）。あれば「前へ移す・後ろへ移す」を出す */
	move: undefined as ((from: number, to: number) => void) | undefined
});

export function openImageViewer(
	urls: string[],
	index: number,
	videos: boolean[] = [],
	alts: (string | undefined)[] = [],
	move?: (from: number, to: number) => void
) {
	if (urls.length === 0) return;
	imageViewer.urls = urls;
	imageViewer.videos = videos;
	imageViewer.alts = alts;
	imageViewer.move = move;
	imageViewer.index = Math.min(Math.max(index, 0), urls.length - 1);
	imageViewer.open = true;
}

/**
 * 画像の URL へのリンク（<a href>）を押したとき、アプリの中で大きく出す。
 * 新しいタブで開く操作（Ctrl・⌘・Shift・Alt 付き、中ボタン）はブラウザに任せる。
 * リンクにしておくと、長押し・右クリックでブラウザのいつものメニュー（アドレスのコピーなど）も出る
 */
export function viewImageLink(e: MouseEvent, url: string) {
	if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
	e.preventDefault();
	// 引用カードの中などでは、外側のタップは動かさない
	e.stopPropagation();
	openImageViewer([url], 0);
}
