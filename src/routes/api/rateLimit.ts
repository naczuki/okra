// /api/* の回数制限（Cloudflare Workers の Rate Limiting。数と期間は wrangler.jsonc の ratelimits）。
// 他人に取得の踏み台として使われないよう、IP ごとに数える（Cloudflare の拠点ごとの、おおよその数）。
// ふつうに使う分（起動直後にリンクプレビューが数十件まとめて届くなど）では引っかからない数にしてある。
// 断るためにも Worker は動くので、無料プランの1日のリクエスト数の上限は守れない（それには Worker より手前で止める必要がある）。
// バインディングが無い所（テストなど）や、数えられなかったときは通す
import { env } from 'cloudflare:workers';

export interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type LimiterName = 'OGP_LIMITER' | 'FONTS_LIMITER' | 'IMAGE_LIMITER';

/** wrangler.jsonc の ratelimits で作った回数制限。無ければ undefined */
export function limiterOf(name: LimiterName): RateLimiter | undefined {
	try {
		const limiter = (env as Record<string, unknown> | undefined)?.[name] as RateLimiter | undefined;
		return typeof limiter?.limit === 'function' ? limiter : undefined;
	} catch {
		// テストなど、Cloudflare の外で動いているとき（読むと例外になる）
		return undefined;
	}
}

/** この呼び出しで回数を超えたか。IP（cf-connecting-ip）が分からないときと、数えられなかったときは超えていないことにする */
export async function overLimit(limiter: RateLimiter | undefined, request: Request): Promise<boolean> {
	const key = request.headers.get('cf-connecting-ip');
	if (!limiter || !key) return false;
	try {
		return !(await limiter.limit({ key })).success;
	} catch {
		return false;
	}
}

/** 回数を超えたときの応答（覚えさせない） */
export function tooManyRequests(): Response {
	return new Response(JSON.stringify({ error: 'too many requests' }), {
		status: 429,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': 'no-store',
			'retry-after': '60'
		}
	});
}
