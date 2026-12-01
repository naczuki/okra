// 画像をアプリの中で大きく出す画面（本文の画像・投稿画面に添付した画像や動画を押したとき）。前後に送れる
export const imageViewer = $state({
	open: false,
	urls: [] as string[],
	/** urls と同じ並びで、動画なら true（本文の画像から開いたときは空） */
	videos: [] as boolean[],
	/** urls と同じ並びで、説明（imeta の alt）。無ければ undefined */
	alts: [] as (string | undefined)[],
	index: 0
});

export function openImageViewer(
	urls: string[],
	index: number,
	videos: boolean[] = [],
	alts: (string | undefined)[] = []
) {
	if (urls.length === 0) return;
	imageViewer.urls = urls;
	imageViewer.videos = videos;
	imageViewer.alts = alts;
	imageViewer.index = Math.min(Math.max(index, 0), urls.length - 1);
	imageViewer.open = true;
}
