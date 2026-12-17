import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, _MAX_BYTES } from './+server';

vi.mock('../rateLimit', async (importOriginal) => ({
	...(await importOriginal<typeof import('../rateLimit')>()),
	limiterOf: () => undefined
}));

const ORIGIN = 'https://okra.example';

function call(target: string, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) {
	const url = new URL(`${ORIGIN}/api/image?url=${encodeURIComponent(target)}`);
	return GET({ request: new Request(url, { headers }), url } as never) as Promise<Response>;
}

const png = (headers: Record<string, string> = {}) =>
	new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'content-type': 'image/png', ...headers } });

afterEach(() => vi.unstubAllGlobals());

describe('/api/image', () => {
	it('画像を中継する', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => png()));
		const res = await call('https://cdn.example/a.png');
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('image/png');
		expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
	});

	it('よそのサイト・直接開いたときは断る', async () => {
		const fetchMock = vi.fn(async () => png());
		vi.stubGlobal('fetch', fetchMock);
		expect((await call('https://cdn.example/a.png', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
		expect((await call('https://cdn.example/a.png', { 'sec-fetch-site': 'none' })).status).toBe(403);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('内部アドレスは取りに行かない', async () => {
		const fetchMock = vi.fn(async () => png());
		vi.stubGlobal('fetch', fetchMock);
		expect((await call('http://169.254.169.254/x.png')).status).toBe(400);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('内部アドレスへのリダイレクトは追わない', async () => {
		const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/a.png' } }));
		vi.stubGlobal('fetch', fetchMock);
		expect((await call('https://cdn.example/a.png')).status).toBe(400);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('画像でないもの・SVG は中継しない', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })));
		expect((await call('https://cdn.example/a')).status).toBe(502);
		vi.stubGlobal('fetch', vi.fn(async () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } })));
		expect((await call('https://cdn.example/a.svg')).status).toBe(502);
	});

	it('大きすぎる画像は中継しない', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => png({ 'content-length': String(_MAX_BYTES + 1) })));
		expect((await call('https://cdn.example/big.png')).status).toBe(502);
	});
});
