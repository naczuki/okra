// リンクプレビュー用に OGP を取ってくる（GET /api/ogp?url=...）。Cloudflare Workers 上で動く。
// ブラウザからは CORS で他サイトの HTML を読めないため、ここで代わりに取得して必要な項目だけ返す。
import type { RequestHandler } from './$types';

// ルートの +layout.ts で prerender=true にしているので、ここだけ実行時に動かす
export const prerender = false;

const MAX_BYTES = 512 * 1024;

interface Ogp {
	title?: string;
	description?: string;
	image?: string;
	siteName?: string;
}

function isPrivateHost(host: string): boolean {
	const h = host.toLowerCase().replace(/^\[|\]$/g, '');
	if (
		h === 'localhost' ||
		h.endsWith('.localhost') ||
		h.endsWith('.local') ||
		h.endsWith('.internal')
	)
		return true;
	if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h)) return true;
	if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
	if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true;
	return false;
}

function decodeEntities(s: string): string {
	return s
		.replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
		.replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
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
	// 他のサイトから踏み台として使われないよう、同じオリジンからの呼び出しだけ受ける
	const site = request.headers.get('sec-fetch-site');
	if (site && site !== 'same-origin') return json({ error: 'forbidden' }, 403, 0);

	let target: URL;
	try {
		target = new URL(url.searchParams.get('url') ?? '');
	} catch {
		return json({ error: 'bad url' }, 400, 0);
	}
	if (
		!/^https?:$/.test(target.protocol) ||
		isPrivateHost(target.hostname) ||
		target.username ||
		target.password
	) {
		return json({ error: 'bad url' }, 400, 0);
	}

	let res: Response;
	try {
		res = await fetch(target.href, {
			headers: {
				'user-agent': 'Mozilla/5.0 (compatible; nosmado-link-preview)',
				accept: 'text/html,application/xhtml+xml'
			},
			redirect: 'follow',
			signal: AbortSignal.timeout(6000)
		});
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
	return json(parseOgp(decode(buf, charset), res.url || target.href));
};
