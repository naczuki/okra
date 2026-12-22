// HTML からリンクプレビューに使う項目（OGP・Twitter カード・<title>）を読む。通信はしない。
// 相手のサイトの HTML は何でもありうるので、どんな形でも長さに比例した時間で終わるようにする
// （閉じない <meta を並べた HTML で、正規表現が長さの2乗の時間を使っていた。2026-12-22）

export interface Ogp {
	title?: string;
	description?: string;
	image?: string;
	siteName?: string;
}

/** 見る <meta> の数と、1つの <meta> の長さの上限 */
const MAX_METAS = 500;
const MAX_TAG = 10_000;

/** 数値の文字参照の文字。Unicode の範囲外（&#99999999; など）は捨てる（そのままだと例外で 500 になる） */
function codePoint(n: number): string {
	return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}

function decodeEntities(s: string): string {
	return s
		.replace(/&#(\d+);/g, (_, n: string) => codePoint(Number(n)))
		.replace(/&#x([0-9a-f]+);/gi, (_, n: string) => codePoint(parseInt(n, 16)))
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');
}

/** from（<meta のすぐあと）から、そのタグの終わりの「>」の位置。引用符の中の「>」は終わりとみなさない */
function tagEnd(html: string, from: number): number {
	const limit = Math.min(html.length, from + MAX_TAG);
	let quote = '';
	for (let i = from; i < limit; i++) {
		const ch = html[i];
		if (quote) {
			if (ch === quote) quote = '';
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === '>') return i;
	}
	// 引用符が閉じていない：最初の「>」まで
	const i = html.indexOf('>', from);
	return i < limit ? i : -1;
}

function metaTags(html: string): string[] {
	const out: string[] = [];
	const re = /<meta\b/gi;
	for (let n = 0; n < MAX_METAS; n++) {
		const m = re.exec(html);
		if (!m) break;
		const end = tagEnd(html, re.lastIndex);
		if (end < 0) continue;
		out.push(html.slice(m.index, end + 1));
		re.lastIndex = end + 1;
	}
	return out;
}

export function parseOgp(html: string, base: string): Ogp {
	const meta = new Map<string, string>();
	for (const tag of metaTags(html)) {
		const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
		const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
		if (!key || !content) continue;
		if (!meta.has(key)) meta.set(key, decodeEntities(content[1] ?? content[2] ?? '').trim());
	}
	const title =
		meta.get('og:title') ||
		meta.get('twitter:title') ||
		decodeEntities(/<title\b[^>]{0,500}>([^<]{0,1000})/i.exec(html)?.[1] ?? '').trim();
	const description =
		meta.get('og:description') || meta.get('twitter:description') || meta.get('description') || '';
	let image = meta.get('og:image') || meta.get('twitter:image') || '';
	try {
		image = image ? new URL(image, base).href : '';
		if (!/^https?:/.test(image)) image = '';
	} catch {
		image = '';
	}
	return {
		title: title.slice(0, 200) || undefined,
		description: description.slice(0, 300) || undefined,
		image: image || undefined,
		siteName: meta.get('og:site_name')?.slice(0, 100) || undefined
	};
}

/**
 * HTML の先頭（</head> まで、最大 maxBytes）だけ読む。
 * 途中で切れた・返事が止まった（fetch の signal が時間切れになった）ときは、そこまでに読めた分を返す
 */
export async function readHead(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array> {
	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	// </head> がちょうど届いた切れ目で分かれていても気づくよう、前の終わりの字をつないで見る
	let tail = '';
	const ascii = new TextDecoder('latin1');
	try {
		while (size < maxBytes) {
			const { done, value } = await reader.read();
			if (done || !value) break;
			chunks.push(value);
			size += value.byteLength;
			const text = tail + ascii.decode(value);
			if (/<\/head>/i.test(text)) break;
			tail = text.slice(-6);
		}
	} catch {
		// 読めた分だけ使う
	}
	await reader.cancel().catch(() => {});
	const buf = new Uint8Array(size);
	let offset = 0;
	for (const c of chunks) {
		buf.set(c, offset);
		offset += c.byteLength;
	}
	return buf;
}
