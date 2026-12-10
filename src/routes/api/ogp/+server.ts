// リンクプレビュー用に OGP を取ってくる（GET /api/ogp?url=...）。Cloudflare Workers 上で動く。
// ブラウザからは CORS で他サイトの HTML を読めないため、ここで代わりに取得して必要な項目だけ返す。
import type { RequestHandler } from './$types';
import { isAllowedTarget } from './safeUrl';
import { isSameOrigin } from '../sameOrigin';
import { limiterOf, overLimit, tooManyRequests } from '../rateLimit';

// ルートの +layout.ts で prerender=true にしているので、ここだけ実行時に動かす
export const prerender = false;

const MAX_BYTES = 512 * 1024;
/** リダイレクトを追う最大回数（1回ごとに行き先を確かめ直す） */
const MAX_REDIRECTS = 5;

interface Ogp {
	title?: string;
	description?: string;
	image?: string;
	siteName?: string;
}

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

function parseOgp(html: string, base: string): Ogp {
	const meta: Record<string, string> = {};
	for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
		const tag = m[0];
		const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
		const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
		if (!key || !content) continue;
		if (!(key in meta)) meta[key] = decodeEntities(content[1] ?? content[2] ?? '').trim();
	}
	const title =
		meta['og:title'] ||
		meta['twitter:title'] ||
		decodeEntities(/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '').trim();
	const description =
		meta['og:description'] || meta['twitter:description'] || meta['description'] || '';
	let image = meta['og:image'] || meta['twitter:image'] || '';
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
		siteName: meta['og:site_name']?.slice(0, 100) || undefined
	};
}

function json(body: unknown, status = 200, maxAge = 86400): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': `public, max-age=${maxAge}`
		}
	});
}

function decode(buf: Uint8Array, charset: string): string {
	try {
		return new TextDecoder(charset).decode(buf);
	} catch {
		// 実行環境が対応していない文字コードは UTF-8 として読む
		return new TextDecoder().decode(buf);
	}
}

export const GET: RequestHandler = async ({ request, url }) => {
	// 他のサイトや、ブラウザ以外から踏み台として使われないよう、同じオリジンからの呼び出しだけ受ける
	// （ヘッダーは偽装できるので認証ではない。回数制限は Cloudflare 側の設定で行う）
	if (!isSameOrigin(request, url.origin)) return json({ error: 'forbidden' }, 403, 0);
	// IP ごとに 60秒で120回まで（wrangler.jsonc）。超えたらプレビューが出ないだけ
	if (await overLimit(limiterOf('OGP_LIMITER'), request)) return tooManyRequests();

	let target: URL;
	try {
		target = new URL(url.searchParams.get('url') ?? '');
	} catch {
		return json({ error: 'bad url' }, 400, 0);
	}
	if (!isAllowedTarget(target)) return json({ error: 'bad url' }, 400, 0);

	// リダイレクトは自動で追わず、1回ごとに行き先が内部アドレスでないか確かめてから追う
	let res: Response;
	try {
		for (let hops = 0; ; hops++) {
			res = await fetch(target.href, {
				headers: {
					'user-agent': 'Mozilla/5.0 (compatible; okra-link-preview)',
					accept: 'text/html,application/xhtml+xml'
				},
				redirect: 'manual',
				signal: AbortSignal.timeout(6000)
			});
			if (res.status < 300 || res.status >= 400) break;
			const location = res.headers.get('location');
			await res.body?.cancel().catch(() => {});
			if (!location || hops >= MAX_REDIRECTS) return json({}, 200, 600);
			let next: URL;
			try {
				next = new URL(location, target);
			} catch {
				return json({}, 200, 600);
			}
			if (!isAllowedTarget(next)) return json({}, 200, 3600);
			target = next;
		}
	} catch {
		return json({}, 200, 600);
	}
	const type = res.headers.get('content-type') ?? '';
	if (!res.ok || !res.body || !/text\/html|application\/xhtml/i.test(type)) {
		return json({}, 200, 3600);
	}

	// 先頭（</head> まで、最大 MAX_BYTES）だけ読む
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	while (size < MAX_BYTES) {
		const { done, value } = await reader.read();
		if (done || !value) break;
		chunks.push(value);
		size += value.byteLength;
		if (/<\/head>/i.test(new TextDecoder().decode(value))) break;
	}
	await reader.cancel().catch(() => {});
	const buf = new Uint8Array(size);
	let offset = 0;
	for (const c of chunks) {
		buf.set(c, offset);
		offset += c.byteLength;
	}

	// 文字コード：ヘッダーになければ <meta charset> を見る（Shift_JIS のサイト向け）
	const sniff = new TextDecoder().decode(buf.subarray(0, 4096));
	const charset =
		/charset=([^;]+)/i.exec(type)?.[1]?.trim().toLowerCase() ||
		/<meta[^>]+charset=["']?([\w-]+)/i.exec(sniff)?.[1]?.toLowerCase() ||
		'utf-8';
	const ogp = parseOgp(decode(buf, charset), target.href);
	// 相手のサイトが OGP を付けたり直したりしたら、なるべく早く反映したいので長くは覚えさせない。
	// 画像まで揃っていれば1時間、足りなければ（付け忘れ・付ける途中かもしれない）10分
	return json(ogp, 200, ogp.image ? 3600 : 600);
};
