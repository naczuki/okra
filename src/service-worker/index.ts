// アプリ本体（ビルド成果物と static）をキャッシュして、ホーム画面から素早く開けるようにする。
// 書体のファイル（fonts.gstatic.com）も取っておく。ブラウザのキャッシュはページから消せないので、
// 自分の置き場（FONT_CACHE）に入れて、設定の「書体のキャッシュを消す」で消せるようにする。
// リレー（WebSocket）や画像・/api/ogp には触れない。
import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';
import {
	newShareId,
	SHARE_ACTION,
	SHARE_CACHE,
	SHARE_LOST,
	sharedFiles,
	sharedParams,
	storeSharedFiles
} from '../lib/stores/share';
import { FONT_CACHE, FONT_FILE_ORIGIN } from '../lib/fonts/webFonts';

const CACHE = `okra-${version}`;
const FILES = [
	// Worker（動画の圧縮の Mediabunny・AAC のエンコーダ、画像の WebP 書き出し）と wasm は先に取っておかない。
	// 大きい（動画のものは合わせて 1.5MB ほど）うえ、動画を添付したとき・canvas で WebP を書き出せないブラウザで
	// 画像を添付したときにだけ読むため
	...immutable.map((f) => f.path).filter((p) => !p.endsWith('.wasm') && !/(^|\/)_app\/immutable\/workers\//.test(p)),
	...assets.map((f) => f.path),
	...prerendered.map((f) => f.path)
];

/** 先に取っておいたもののパス（読み込みのたびに見るので、1回だけ作る） */
const cachedPaths = new Set(FILES.map((p) => new URL(p, self.location.origin).pathname));

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(FILES.map((p) => new URL(p, self.location.origin).href)))
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			// 共有で受け取ったファイル（SHARE_CACHE）は、画面が取り出すまで残す。書体（FONT_CACHE）は版が変わっても使える
			.then((keys) =>
				Promise.all(
					keys.filter((k) => k !== CACHE && k !== SHARE_CACHE && k !== FONT_CACHE).map((k) => caches.delete(k))
				)
			)
	);
});

/**
 * ほかのアプリの「共有」（manifest の share_target。POST で title・text・url と画像・動画が届く）。
 * ファイルは Cache Storage に置き、文とファイルの置き場所（share=<id>）を付けた / に開き直す（src/lib/stores/share.ts）
 */
async function receiveShare(request: Request): Promise<Response> {
	let params: URLSearchParams;
	try {
		const form = await request.formData();
		params = sharedParams(form);
		const files = sharedFiles(form);
		if (files.length > 0) {
			const id = newShareId();
			try {
				await storeSharedFiles(id, files);
				params.set('share', id);
			} catch {
				params.set('share', SHARE_LOST);
			}
		}
	} catch {
		params = new URLSearchParams({ share: SHARE_LOST });
	}
	return Response.redirect(new URL(`/?${params}`, self.location.origin).href, 303);
}

/**
 * 書体のファイル。置き場にあればそれを使い、無ければ取って入れる。
 * ブラウザのキャッシュにも同じものが入って二重にならないよう、取るときはブラウザのキャッシュを使わない
 */
async function fontFile(request: Request): Promise<Response> {
	const cache = await caches.open(FONT_CACHE);
	const hit = await cache.match(request);
	if (hit) return hit;
	const res = await fetch(request, { cache: 'no-store' });
	if (res.ok && res.type === 'cors') await cache.put(request, res.clone()).catch(() => {});
	return res;
}

self.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);
	if (request.method === 'POST' && url.origin === self.location.origin && url.pathname === SHARE_ACTION) {
		event.respondWith(receiveShare(request));
		return;
	}
	if (request.method !== 'GET') return;
	if (url.origin === FONT_FILE_ORIGIN) {
		event.respondWith(fontFile(request));
		return;
	}
	if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

	if (request.mode === 'navigate') {
		// 画面はネット優先、つながらなければキャッシュ（投稿欄の窓の入れ物 /compose.html はそれ自身、ほかは /）
		event.respondWith(
			fetch(request).catch(
				async () =>
					(cachedPaths.has(url.pathname) ? await caches.match(request) : undefined) ??
					(await caches.match('/')) ??
					Response.error()
			)
		);
		return;
	}

	if (cachedPaths.has(url.pathname)) {
		event.respondWith(
			caches.match(request).then((hit) => hit ?? fetch(request))
		);
	}
});
