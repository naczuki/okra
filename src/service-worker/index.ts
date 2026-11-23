// アプリ本体（ビルド成果物と static）だけをキャッシュして、ホーム画面から素早く開けるようにする。
// リレー（WebSocket）や画像・/api/ogp には触れない。
import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';

const CACHE = `okra-${version}`;
const FILES = [
	// Worker（動画の圧縮の Mediabunny・AAC のエンコーダ、画像の WebP 書き出し）と wasm は先に取っておかない。
	// 大きい（動画のものは合わせて 1.5MB ほど）うえ、動画を添付したとき・canvas で WebP を書き出せないブラウザで
	// 画像を添付したときにだけ読むため
	...immutable.map((f) => f.path).filter((p) => !p.endsWith('.wasm') && !/(^|\/)_app\/immutable\/workers\//.test(p)),
	// 取り込んだ eHagaki（static/vendor、約5.6MB）は先に取っておかない。投稿画面を開いたときにだけ読む
	...assets.map((f) => f.path).filter((p) => !/^\/?vendor\//.test(p)),
	...prerendered.map((f) => f.path)
];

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
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
	);
});

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

	const cachedPaths = new Set(FILES.map((p) => new URL(p, self.location.origin).pathname));

	if (request.mode === 'navigate') {
		// 画面はネット優先、つながらなければキャッシュ
		event.respondWith(
			fetch(request).catch(async () => (await caches.match('/')) ?? Response.error())
		);
		return;
	}

	if (cachedPaths.has(url.pathname)) {
		event.respondWith(
			caches.match(request).then((hit) => hit ?? fetch(request))
		);
	}
});
