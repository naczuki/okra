// Cloudflare Pages Functions：リンクプレビュー用に OGP を取ってくる（GET /api/ogp?url=...）
// ブラウザからは CORS で他サイトの HTML を読めないため、ここで代わりに取得して必要な項目だけ返す。

const MAX_BYTES = 512 * 1024;

/** @param {string} host */
function isPrivateHost(host) {
	const h = host.toLowerCase().replace(/^\[|\]$/g, '');
	if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
	if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h)) return true;
	if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
	if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true;
	return false;
}

/** @param {string} s */
function decodeEntities(s) {
	return s
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
		.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');
}

/** @param {string} html */
function parseOgp(html, base) {
	/** @type {Record<string, string>} */
	const meta = {};
	for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
		const tag = m[0];
		const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
		const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
		if (!key || !content) continue;
		if (!(key in meta)) meta[key] = decodeEntities(content[1] ?? content[2] ?? '').trim();
	}
	const title = meta['og:title'] || meta['twitter:title'] || decodeEntities(/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '').trim();
	const description = meta['og:description'] || meta['twitter:description'] || meta['description'] || '';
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

function json(body, status = 200, maxAge = 86400) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': `public, max-age=${maxAge}`
		}
	});
}

export async function onRequestGet({ request }) {
	// 他のサイトから踏み台として使われないよう、同じオリジンからの呼び出しだけ受ける
	const site = request.headers.get('sec-fetch-site');
	if (site && site !== 'same-origin') return json({ error: 'forbidden' }, 403, 0);

	const raw = new URL(request.url).searchParams.get('url') ?? '';
	let target;
	try {
		target = new URL(raw);
	} catch {
		return json({ error: 'bad url' }, 400, 0);
	}
	if (!/^https?:$/.test(target.protocol) || isPrivateHost(target.hostname) || target.username || target.password) {
		return json({ error: 'bad url' }, 400, 0);
	}

	let res;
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

	// 先頭だけ読む
	const reader = res.body.getReader();
	const chunks = [];
	let size = 0;
	while (size < MAX_BYTES) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		size += value.byteLength;
		const head = new TextDecoder().decode(value);
		if (/<\/head>/i.test(head)) break;
	}
	await reader.cancel().catch(() => {});
	const buf = new Uint8Array(size);
	let offset = 0;
	for (const c of chunks) {
		buf.set(c.subarray(0, Math.min(c.byteLength, size - offset)), offset);
		offset += c.byteLength;
	}
	// 文字コード：ヘッダーになければ <meta charset> を見る（Shift_JIS のサイト向け）
	const sniff = new TextDecoder('latin1').decode(buf.subarray(0, 4096));
	const charset =
		/charset=([^;]+)/i.exec(type)?.[1]?.trim().toLowerCase() ||
		/<meta[^>]+charset=["']?([\w-]+)/i.exec(sniff)?.[1]?.toLowerCase() ||
		'utf-8';
	let html;
	try {
		html = new TextDecoder(charset).decode(buf);
	} catch {
		html = new TextDecoder().decode(buf);
	}
	return json(parseOgp(html, res.url || target.href));
}
