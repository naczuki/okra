/**
 * ほかのアプリの「共有」で受け取ったもの（Web Share Target）。
 * manifest の share_target で /share-target に multipart/form-data の POST（title・text・url と、画像・動画の media）が届く。
 * Service Worker（src/service-worker/index.ts）が受け取り、ファイルは Cache Storage に置いて、
 * 文（title・text・url）とファイルの置き場所（share=<id>）を付けた / に開き直す。
 * 画面（Main.svelte）は、ログインと読み込みが済んでから、その文とファイルを入れた新規投稿を開く。
 * Service Worker が動いていないと受け取れない（サーバーには受け口を置いていない。SvelteKit の CSRF の確かめで、
 * ほかから来た form の POST は 403 になるため）。
 * このファイルは Service Worker からも読むので、画面にしか無いもの（DOM・Svelte）は使わない
 */

/** share_target の action（manifest と同じ） */
export const SHARE_ACTION = '/share-target';
/** 受け取ったファイルを置く Cache Storage の名前（Service Worker の更新で消さない） */
export const SHARE_CACHE = 'okra-share';
/** share_target の params.files の name（manifest と同じ） */
export const SHARE_FILES_FIELD = 'media';
/** ファイルを受け取れなかったときの share の値 */
export const SHARE_LOST = 'lost';
/** ファイル名を入れておくヘッダー（Cache Storage にはファイル名を置く所が無いので） */
const NAME_HEADER = 'x-okra-name';
/** 開かれないまま残ったファイルを消すまでの時間（受け取ったのにログインせず閉じたときなど） */
const STALE_MS = 60 * 60 * 1000;

/**
 * 共有で受け取った title・text・url を、投稿の本文にする。text に url や title が入っている（Android の Chrome など）
 * ときは重ねて入れない
 */
export function sharedText(params: { get(name: string): string | null }): string {
	const title = params.get('title')?.trim() ?? '';
	const text = params.get('text')?.trim() ?? '';
	const url = params.get('url')?.trim() ?? '';
	const parts: string[] = [];
	if (title && !text.includes(title) && !url.includes(title)) parts.push(title);
	if (text) parts.push(text);
	if (url && !text.includes(url)) parts.push(url);
	return parts.join('\n');
}

type FormLike = { get(name: string): unknown; getAll(name: string): unknown[] };

/** POST の中身の title・text・url（空でないもの）を、開き直す URL のクエリにする */
export function sharedParams(form: FormLike): URLSearchParams {
	const params = new URLSearchParams();
	for (const name of ['title', 'text', 'url']) {
		const v = form.get(name);
		if (typeof v === 'string' && v.trim()) params.set(name, v);
	}
	return params;
}

/** POST の中身の画像・動画（空のものは除く） */
export function sharedFiles(form: FormLike): File[] {
	return form
		.getAll(SHARE_FILES_FIELD)
		.filter((f): f is File => typeof f === 'object' && f !== null && 'size' in f && (f as File).size > 0);
}

/** 受け取った n 番目のファイルの、Cache Storage のキー（パス） */
export function sharedFileKey(id: string, index: number): string {
	return `/__shared/${id}/${index}`;
}

/** キー（URL）から、受け取りの ID と何番目か */
export function parseSharedFileKey(url: string): { id: string; index: number } | null {
	const m = /^\/__shared\/([0-9a-z]+-[0-9a-z]+)\/(\d+)$/.exec(new URL(url, 'https://okra.invalid').pathname);
	return m ? { id: m[1], index: Number(m[2]) } : null;
}

/** 受け取りの ID（先頭は受け取った時刻。古いものを消すときに見る） */
export function newShareId(now = Date.now()): string {
	return `${now.toString(36)}-${Math.random().toString(36).slice(2, 10) || '0'}`;
}

function shareTime(id: string): number {
	return parseInt(id.split('-')[0], 36);
}

/** 受け取ったファイルを Cache Storage に置く（Service Worker で） */
export async function storeSharedFiles(id: string, files: File[]): Promise<void> {
	const cache = await caches.open(SHARE_CACHE);
	await Promise.all(
		files.map((f, i) =>
			cache.put(
				sharedFileKey(id, i),
				new Response(f, {
					headers: {
						'content-type': f.type || 'application/octet-stream',
						[NAME_HEADER]: encodeURIComponent(f.name)
					}
				})
			)
		)
	);
}

/**
 * Service Worker が置いたファイルを取り出して、Cache Storage からは消す（画面で）。
 * 一緒に、開かれないまま古くなったものも消す
 */
export async function takeSharedFiles(id: string, now = Date.now()): Promise<File[]> {
	const cache = await caches.open(SHARE_CACHE);
	const entries = (await cache.keys())
		.map((request) => ({ request, key: parseSharedFileKey(request.url) }))
		.filter((e) => e.key !== null);
	const mine = entries.filter((e) => e.key!.id === id).sort((a, b) => a.key!.index - b.key!.index);
	const files: File[] = [];
	for (const { request, key } of mine) {
		const res = await cache.match(request);
		if (!res) continue;
		const blob = await res.blob();
		const name = decodeURIComponent(res.headers.get(NAME_HEADER) ?? '') || `shared-${key!.index + 1}`;
		files.push(new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' }));
	}
	const stale = entries.filter((e) => e.key!.id === id || !(now - shareTime(e.key!.id) < STALE_MS));
	await Promise.all(stale.map((e) => cache.delete(e.request)));
	return files;
}
