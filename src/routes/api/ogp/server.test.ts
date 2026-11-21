import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './+server';

const ORIGIN = 'https://okra.example';

function call(target: string, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) {
	const url = new URL(`${ORIGIN}/api/ogp?url=${encodeURIComponent(target)}`);
	return GET({ request: new Request(url, { headers }), url } as never) as Promise<Response>;
}

const html = (title: string) =>
	new Response(`<html><head><meta property="og:title" content="${title}"></head></html>`, {
		headers: { 'content-type': 'text/html' }
	});
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

afterEach(() => vi.unstubAllGlobals());

describe('/api/ogp', () => {
	it('公開ページの OGP を返す', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => html('hello')));
		const res = await call('https://example.com/');
		expect((await res.json()).title).toBe('hello');
	});

	it('公開 URL から内部アドレスへのリダイレクトは追わない', async () => {
		const fetchMock = vi.fn(async (u: string) =>
			u.startsWith('https://example.com') ? redirect('http://169.254.169.254/latest/meta-data/') : html('secret')
		);
		vi.stubGlobal('fetch', fetchMock);
		const res = await call('https://example.com/');
		expect(await res.json()).toEqual({});
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('公開ホスト同士のリダイレクトは追う', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (u: string) => (u === 'https://a.example/' ? redirect('/b') : html('b')))
		);
		const res = await call('https://a.example/');
		expect((await res.json()).title).toBe('b');
	});

	it('リダイレクトが多すぎるときはあきらめる', async () => {
		const fetchMock = vi.fn(async () => redirect('https://example.com/loop'));
		vi.stubGlobal('fetch', fetchMock);
		expect(await (await call('https://example.com/')).json()).toEqual({});
		expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(6);
	});

	it('最初から内部アドレスなら取りに行かない', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		expect((await call('http://[::ffff:7f00:1]/')).status).toBe(400);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('同じオリジン以外からの呼び出しは断る', async () => {
		vi.stubGlobal('fetch', vi.fn());
		expect((await call('https://example.com/', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
		expect((await call('https://example.com/', {})).status).toBe(403);
		expect((await call('https://example.com/', { referer: 'https://evil.example/' })).status).toBe(403);
		expect((await call('https://example.com/', { referer: `${ORIGIN}/timeline` })).status).toBe(200);
	});
});
