// 画像の中継（GET /api/image?url=...）。Cloudflare Workers 上で動く。
// ふつうの画像はブラウザが直接取る。ここを使うのは、直接では読み込めなかった画像だけ（brokenImages の viaProxy）。
// 例：cdn.midjourney.com のアイコンは、URL を直接開けば出るのに、よそのページの <img> としては
// 端末によって読み込めない（nostter・lumilumi でも同じ。2026-12-17）。サーバーから取れば返ってくる。
// 他人に取得の踏み台・画像の置き場として使われないよう、同じオリジンからの呼び出しだけ・回数制限・画像だけ・大きさの上限
import type { RequestHandler } from './$types';
import { isAllowedTarget } from '../ogp/safeUrl';
import { isSameOrigin } from '../sameOrigin';
import { limiterOf, overLimit, tooManyRequests } from '../rateLimit';

export const prerender = false;

/** 中継する画像の大きさの上限（これより大きいものは中継しない。代わりの絵になるのは今までどおり） */
export const _MAX_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 5;

/** 中継してよい画像の種類。SVG はこのオリジンで開かれると中のスクリプトが動くので中継しない */
const IMAGE_TYPE = /^image\/(png|jpe?g|gif|webp|avif|apng|bmp|x-icon|vnd\.microsoft\.icon)\b/i;

function fail(status: number, maxAge = 0, upstream?: string): Response {
	const headers = new Headers({ 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' });
	// 取りに行った先の答え（状態と種類）。中継できなかったわけを開発者ツールで見られるように
	if (upstream) headers.set('x-okra-upstream', upstream);
	return new Response(null, { status, headers });
}

/** 上限を超えたら途中で打ち切る（content-length の無い応答用） */
function capped(body: ReadableStream<Uint8Array>, max: number): ReadableStream<Uint8Array> {
	let size = 0;
	return body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				size += chunk.byteLength;
				if (size > max) controller.error(new Error('too large'));
				else controller.enqueue(chunk);
			}
		})
	);
}

export const GET: RequestHandler = async ({ request, url }) => {
	// <img> からの読み込みも sec-fetch-site は same-origin になる
	if (!isSameOrigin(request, url.origin)) return fail(403);
	if (await overLimit(limiterOf('IMAGE_LIMITER'), request)) return tooManyRequests();

	let target: URL;
	try {
		target = new URL(url.searchParams.get('url') ?? '');
	} catch {
		return fail(400);
	}
	if (!isAllowedTarget(target)) return fail(400);

	// リダイレクトは1回ごとに行き先を確かめてから追う（/api/ogp と同じ）
	let res: Response;
	try {
		for (let hops = 0; ; hops++) {
			res = await fetch(target.href, {
				headers: {
					'user-agent': 'Mozilla/5.0 (compatible; okra-image-proxy)',
					accept: 'image/avif,image/webp,image/png,image/*;q=0.8'
				},
				redirect: 'manual',
				signal: AbortSignal.timeout(15000)
			});
			if (res.status < 300 || res.status >= 400) break;
			const location = res.headers.get('location');
			await res.body?.cancel().catch(() => {});
			if (!location || hops >= MAX_REDIRECTS) return fail(502, 600);
			let next: URL;
			try {
				next = new URL(location, target);
			} catch {
				return fail(502, 600);
			}
			if (!isAllowedTarget(next)) return fail(400, 3600);
			target = next;
		}
	} catch {
		return fail(504);
	}

	const type = res.headers.get('content-type') ?? '';
	const length = Number(res.headers.get('content-length') ?? NaN);
	if (!res.ok || !res.body || !IMAGE_TYPE.test(type) || length > _MAX_BYTES) {
		await res.body?.cancel().catch(() => {});
		return fail(502, 600, `${res.status} ${type.slice(0, 60)}`);
	}

	const headers = new Headers({
		'content-type': type,
		// 画像は書き換わらないことが多いので1日覚えさせる
		'cache-control': 'public, max-age=86400',
		// 直接開かれても、このオリジンでは何も動かさない
		'content-security-policy': "default-src 'none'; sandbox",
		'x-content-type-options': 'nosniff',
		'cross-origin-resource-policy': 'same-origin'
	});
	if (Number.isFinite(length)) headers.set('content-length', String(length));
	return new Response(capped(res.body, _MAX_BYTES), { status: 200, headers });
};
