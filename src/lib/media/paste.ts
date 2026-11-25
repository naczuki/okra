/**
 * 投稿の入力欄に貼り付けたもの（クリップボード）から、添付する画像・動画を取り出す。
 * 文字も入っているとき（表計算のセルや、文と画像をまとめてコピーしたときは、画像も一緒に入ることがある）は、
 * 文字として貼る（ふつうの貼り付けのまま）ので何も返さない
 */
type ClipboardLike = {
	files?: ArrayLike<File> | null;
	items?: ArrayLike<{ kind: string; getAsFile(): File | null }> | null;
	getData(format: string): string;
};

export function pastedMedia(data: ClipboardLike | null | undefined): File[] {
	if (!data) return [];
	if (data.getData('text/plain').trim()) return [];
	// files が空で items にだけファイルが入っているブラウザもある
	let files = Array.from(data.files ?? []);
	if (files.length === 0) {
		files = Array.from(data.items ?? [])
			.filter((i) => i.kind === 'file')
			.map((i) => i.getAsFile())
			.filter((f): f is File => f !== null);
	}
	return files.filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
}
