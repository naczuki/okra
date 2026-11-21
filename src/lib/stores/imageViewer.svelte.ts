// 画像をアプリの中で大きく出す画面（本文の画像を押したとき）。その投稿の画像を前後に送れる
export const imageViewer = $state({
	open: false,
	urls: [] as string[],
	index: 0
});

export function openImageViewer(urls: string[], index: number) {
	if (urls.length === 0) return;
	imageViewer.urls = urls;
	imageViewer.index = Math.min(Math.max(index, 0), urls.length - 1);
	imageViewer.open = true;
}
