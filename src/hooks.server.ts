// Worker が返す応答（/api/*、/npub1… などの書き出していない画面）に、セキュリティのヘッダーを付ける。
// 静的ファイルにはプロジェクト直下の _headers で同じものを付けている（Cloudflare は _headers を Worker の応答には使わない）。
// 画面には SvelteKit が CSP の本体（csp.vite.ts）をヘッダーで付けるので、そのときは CSP は足さない
import type { Handle } from '@sveltejs/kit/hooks';

const SECURITY_HEADERS: Record<string, string> = {
	'x-content-type-options': 'nosniff',
	'x-frame-options': 'DENY'
};

/** SvelteKit が CSP を付けない応答（/api/* の JSON など）に付ける CSP */
const FALLBACK_CSP = "frame-ancestors 'none'; object-src 'none'; base-uri 'none'";

function addHeaders(headers: Headers) {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		if (!headers.has(name)) headers.set(name, value);
	}
	if (!headers.has('content-security-policy')) headers.set('content-security-policy', FALLBACK_CSP);
}

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	try {
		addHeaders(response.headers);
		return response;
	} catch {
		// ヘッダーを書き換えられない応答（fetch の結果をそのまま返したものなど）は、写してから付ける
		const copy = new Response(response.body, response);
		addHeaders(copy.headers);
		return copy;
	}
};
