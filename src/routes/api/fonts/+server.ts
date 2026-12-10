// 文字の設定で選べる書体の一覧（GET /api/fonts）。Cloudflare Workers 上で動く。
// Google Fonts の書体の一覧（fonts.google.com/metadata/fonts。2.7MB ほど）はブラウザから CORS で読めないので、
// ここで代わりに取って、日本語に対応した書体の名前と太さだけ（1KB ほど）にして返す。
// この一覧は Google Fonts のサイトが使っているもので、公開の API として説明されたものではない（変わったら空の一覧を返す。
// 画面では書体名を入れて確かめる形に切り替わる）
import type { RequestHandler } from './$types';
import { japaneseFonts, parseMetadata, type WebFont } from '../../../lib/fonts/webFonts';
import { isSameOrigin } from '../sameOrigin';
import { limiterOf, overLimit, tooManyRequests } from '../rateLimit';

export const prerender = false;

const METADATA_URL = 'https://fonts.google.com/metadata/fonts';
const DAY = 86400;

/** 同じ Worker の中では、取った一覧を1日使い回す */
let memo: { at: number; fonts: WebFont[] } | null = null;

function json(body: unknown, status = 200, maxAge = DAY): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': `public, max-age=${maxAge}`
		}
	});
}

export const GET: RequestHandler = async ({ request, url }) => {
	if (!isSameOrigin(request, url.origin)) return json({ error: 'forbidden' }, 403, 0);
	// IP ごとに 60秒で10回まで（wrangler.jsonc）。一覧はブラウザが1日覚えるので、ふつうは1日1回ほど
	if (await overLimit(limiterOf('FONTS_LIMITER'), request)) return tooManyRequests();
	if (memo && Date.now() - memo.at < DAY * 1000) return json({ fonts: memo.fonts });
	try {
		const res = await fetch(METADATA_URL, {
			headers: { accept: 'application/json' },
			signal: AbortSignal.timeout(10_000),
			// Cloudflare に1日取っておかせ、毎回 Google から 2.7MB を取り直さない
			cf: { cacheTtl: DAY, cacheEverything: true }
		} as RequestInit);
		if (!res.ok) return json({ fonts: [] }, 200, 600);
		const fonts = japaneseFonts(parseMetadata(await res.text()));
		if (fonts.length === 0) return json({ fonts: [] }, 200, 600);
		memo = { at: Date.now(), fonts };
		return json({ fonts });
	} catch {
		return json({ fonts: [] }, 200, 600);
	}
};
