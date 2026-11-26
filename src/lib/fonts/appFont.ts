// アプリの文字の設定のうち、画面（DOM）とやりとりする部分。設定の値は settings（fontSize・appFont）。
import { FONT_CACHE, fontCssUrl, renameToSample, SAMPLE_TEXT, sampleCssUrl, sampleFamily, type WebFont } from './webFonts';

let listPromise: Promise<WebFont[]> | null = null;

/** 選べる書体の一覧（日本語対応だけ）。取れなければ空 */
export function fetchFontList(): Promise<WebFont[]> {
	if (listPromise) return listPromise;
	const p = fetch('/api/fonts')
		.then((res) => (res.ok ? res.json() : { fonts: [] }))
		.then((body: { fonts?: WebFont[] }) => (Array.isArray(body.fonts) ? body.fonts : []))
		.catch(() => [] as WebFont[]);
	listPromise = p;
	// 取れなかったら、次に開いたときにもう一度試す
	p.then((list) => {
		if (list.length === 0 && listPromise === p) listPromise = null;
	});
	return p;
}

/** 一覧に無い書体名を、Google Fonts にあるか確かめる（無い書体名には 400 が返る） */
export async function fontExists(font: WebFont): Promise<boolean> {
	try {
		const res = await fetch(fontCssUrl(font), { signal: AbortSignal.timeout(10_000) });
		return res.ok;
	} catch {
		return false;
	}
}

const samples = new Map<string, Promise<boolean>>();

/**
 * 候補の一覧の見本（SAMPLE_TEXT の分だけの書体）を読み込む。見本用の名前（sampleFamily）で入れる。
 * 読み込めたら true。失敗したものは、次に呼ばれたときにもう一度試す
 */
export function loadFontSample(family: string): Promise<boolean> {
	const known = samples.get(family);
	if (known) return known;
	const p = (async () => {
		try {
			const res = await fetch(sampleCssUrl(family), { signal: AbortSignal.timeout(10_000) });
			if (!res.ok) return false;
			const style = document.createElement('style');
			style.dataset.okraSample = family;
			style.textContent = renameToSample(await res.text(), family);
			document.head.append(style);
			const faces = await document.fonts.load(`16px "${sampleFamily(family)}"`, SAMPLE_TEXT);
			return faces.length > 0;
		} catch {
			return false;
		}
	})();
	samples.set(family, p);
	p.then((ok) => {
		if (!ok && samples.get(family) === p) {
			samples.delete(family);
			document.querySelector(`style[data-okra-sample="${CSS.escape(family)}"]`)?.remove();
		}
	});
	return p;
}

/** 書体の CSS を <link> で入れる（url が null なら外す）。id ごとに1つ */
export function setFontLink(id: string, url: string | null) {
	let link = document.getElementById(id) as HTMLLinkElement | null;
	if (!url) {
		link?.remove();
		return;
	}
	if (link?.href === url) return;
	if (!link) {
		link = document.createElement('link');
		link.id = id;
		link.rel = 'stylesheet';
		document.head.append(link);
	}
	link.href = url;
}

/** Service Worker が取っておいた書体のファイルの合計（バイト）。数えられなければ null */
export async function fontCacheBytes(): Promise<{ files: number; bytes: number } | null> {
	if (typeof caches === 'undefined') return null;
	try {
		if (!(await caches.has(FONT_CACHE))) return { files: 0, bytes: 0 };
		const cache = await caches.open(FONT_CACHE);
		const keys = await cache.keys();
		let bytes = 0;
		for (const req of keys) {
			const res = await cache.match(req);
			if (!res) continue;
			const len = Number(res.headers.get('content-length'));
			bytes += Number.isFinite(len) && len > 0 ? len : (await res.blob()).size;
		}
		return { files: keys.length, bytes };
	} catch {
		return null;
	}
}

export async function clearFontCache(): Promise<void> {
	if (typeof caches !== 'undefined') await caches.delete(FONT_CACHE);
}

export function formatBytes(n: number): string {
	if (n < 1024) return `${n}B`;
	if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
	return `${(n / 1024 / 1024).toFixed(1)}MB`;
}
