import { keepAsIsType } from './image';
import { isAudioFile } from './audioCore';

/**
 * 投稿の入力欄に貼り付けたもの（クリップボード）から、添付する画像・動画・音声を取り出す。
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
	return files.filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/') || isAudioFile(f));
}

/**
 * ブラウザで画像をコピーすると、クリップボードには最初のコマだけの PNG と、元の画像の <img> の HTML が入る。
 * その <img> の URL（http・https のものが1つだけのとき）を返す
 */
export function pastedImageUrl(data: Pick<ClipboardLike, 'getData'> | null | undefined): string | undefined {
	const html = data?.getData('text/html') ?? '';
	if (!html) return undefined;
	const srcs = [...html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => decodeEntities(m[1] ?? m[2] ?? ''));
	if (srcs.length !== 1) return undefined;
	try {
		const url = new URL(srcs[0]);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
		// 動くかもしれない形式（拡張子が GIF・WebP・PNG・APNG）のときだけ。JPEG などは取りにいかず、すぐ添付する
		return MAYBE_ANIMATED.test(url.pathname) ? url.href : undefined;
	} catch {
		return undefined;
	}
}

const MAYBE_ANIMATED = /\.(gif|webp|a?png)$/i;

function decodeEntities(s: string): string {
	return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

/** 元の画像を取りにいくのを待つ長さ */
const FETCH_TIMEOUT_MS = 5000;
/** 取りにいく元の画像の大きさの上限（アップロード先の上限より小さく抑える） */
const FETCH_MAX_BYTES = 50 * 1024 * 1024;

/**
 * コピー元の画像が GIF などの動く画像なら、それを取ってきてファイルにする（取れなければ undefined）。
 * 画像のサーバーが別のサイトからの読み込みを許していないと取れない（そのときは貼り付けた静止画のまま）
 */
export async function fetchAnimatedOriginal(url: string): Promise<File | undefined> {
	try {
		const res = await fetch(url, {
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
		});
		if (!res.ok) return undefined;
		const length = Number(res.headers.get('Content-Length'));
		if (length > FETCH_MAX_BYTES) return undefined;
		const blob = await res.blob();
		if (blob.size === 0 || blob.size > FETCH_MAX_BYTES) return undefined;
		const type = keepAsIsType(new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer()));
		if (!type) return undefined;
		const fileType = type === 'image/apng' ? 'image/png' : type;
		let base = new URL(url).pathname.split('/').pop() || '';
		try {
			base = decodeURIComponent(base);
		} catch {
			// そのまま使う
		}
		base = base.replace(/\.[^.]+$/, '') || 'image';
		const ext = { 'image/gif': '.gif', 'image/png': '.png', 'image/webp': '.webp' }[fileType] ?? '';
		return new File([blob], `${base}${ext}`, { type: fileType });
	} catch {
		return undefined;
	}
}
