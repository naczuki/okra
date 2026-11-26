import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './+server';
import { parseMetadata } from '../../../lib/fonts/webFonts';

const ORIGIN = 'https://okra.example';

function call(headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) {
	const url = new URL(`${ORIGIN}/api/fonts`);
	return GET({ request: new Request(url, { headers }), url } as never) as Promise<Response>;
}

afterEach(() => vi.unstubAllGlobals());

describe('/api/fonts', () => {
	it('日本語に対応した書体の名前と太さだけを、よく使われている順に返す', async () => {
		const metadata = {
			familyMetadataList: [
				{ family: 'Roboto', subsets: ['latin'], fonts: { '400': {} }, popularity: 1 },
				{ family: 'Zen Maru Gothic', subsets: ['japanese', 'latin'], fonts: { '700': {}, '400': {}, '400i': {} }, popularity: 20 },
				{ family: 'Noto Sans JP', subsets: ['japanese'], fonts: { '400': {}, '900': {} }, popularity: 5 },
				{ family: 'bad"name', subsets: ['japanese'], fonts: {}, popularity: 2 }
			]
		};
		const fetchMock = vi.fn(async () => new Response(`)]}'\n${JSON.stringify(metadata)}`));
		vi.stubGlobal('fetch', fetchMock);
		const res = await call();
		expect(await res.json()).toEqual({
			fonts: [
				{ family: 'Noto Sans JP', weights: [400, 900] },
				{ family: 'Zen Maru Gothic', weights: [400, 700] }
			]
		});
		// 2回目は取り直さない
		await call();
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('同じオリジン以外からの呼び出しは断る', async () => {
		vi.stubGlobal('fetch', vi.fn());
		expect((await call({ 'sec-fetch-site': 'cross-site' })).status).toBe(403);
	});

	it('先頭の )]}\' を飛ばして読む', () => {
		expect(parseMetadata(`)]}'\n{"a":1}`)).toEqual({ a: 1 });
		expect(parseMetadata('{"a":1}')).toEqual({ a: 1 });
	});
});
