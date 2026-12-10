import { describe, expect, it } from 'vitest';
import { handle } from './hooks.server';

const run = (response: Response) =>
	handle({ event: {} as never, resolve: async () => response }) as Promise<Response>;

describe('handle（Worker の応答に付けるヘッダー）', () => {
	it('/api/* の JSON などには、nosniff・DENY と frame-ancestors だけの CSP を付ける', async () => {
		const res = await run(new Response('{}', { headers: { 'content-type': 'application/json' } }));
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
		expect(res.headers.get('x-frame-options')).toBe('DENY');
		expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
	});
	it('SvelteKit が付けた画面の CSP はそのまま', async () => {
		const res = await run(new Response('<html>', { headers: { 'content-security-policy': "script-src 'self'" } }));
		expect(res.headers.get('content-security-policy')).toBe("script-src 'self'");
		expect(res.headers.get('x-frame-options')).toBe('DENY');
	});
	it('ヘッダーを書き換えられない応答は、写してから付ける', async () => {
		const original = Response.redirect('https://okra.example/', 302);
		const res = await run(original);
		expect(res.status).toBe(302);
		expect(res.headers.get('location')).toBe('https://okra.example/');
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	});
});
