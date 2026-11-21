import { afterEach, describe, expect, it, vi } from 'vitest';
import { blossomAuthorization, isHttpUrl, nip96Discovery, parseBlobDescriptor, parseNip96Response, resolveNip96ApiUrl } from './upload';
import type { NostrEvent } from './types';

describe('parseNip96Response', () => {
	it('nip94_event のタグから URL と imeta（決まった項目だけ）を取り出す', () => {
		const json = {
			status: 'success',
			nip94_event: {
				tags: [
					['url', 'https://share.test/a.webp'],
					['ox', 'o'.repeat(64)],
					['x', 'x'.repeat(64)],
					['m', 'image/webp'],
					['dim', '800x600'],
					['thumb', 'https://share.test/t.webp']
				],
				content: ''
			}
		};
		expect(parseNip96Response(json)).toEqual({
			url: 'https://share.test/a.webp',
			imeta: { ox: 'o'.repeat(64), x: 'x'.repeat(64), m: 'image/webp', dim: '800x600' }
		});
	});
	it('URL が無い・http(s) でないときは undefined（処理待ちなど）', () => {
		expect(parseNip96Response({ status: 'processing' })).toBeUndefined();
		expect(parseNip96Response({ nip94_event: { tags: [['url', 'javascript:alert(1)']] } })).toBeUndefined();
		expect(parseNip96Response(null)).toBeUndefined();
	});
});

describe('parseBlobDescriptor', () => {
	it('Blob Descriptor の url・sha256・size・type を imeta にする', () => {
		expect(
			parseBlobDescriptor(
				{ url: 'https://b.test/abc.png', sha256: 'a'.repeat(64), size: 123, type: 'image/png', uploaded: 1 },
				'image/jpeg'
			)
		).toEqual({ url: 'https://b.test/abc.png', imeta: { m: 'image/png', x: 'a'.repeat(64), size: '123' } });
	});
	it('type が無ければ送ったファイルの種類。nip94（BUD-08）の dim なども使う', () => {
		expect(
			parseBlobDescriptor(
				{ url: 'https://b.test/abc', sha256: 'a'.repeat(64), size: 1, nip94: [['dim', '10x20'], ['blurhash', 'LEHV']] },
				'image/webp'
			)
		).toEqual({
			url: 'https://b.test/abc',
			imeta: { blurhash: 'LEHV', dim: '10x20', m: 'image/webp', x: 'a'.repeat(64), size: '1' }
		});
	});
	it('URL が無ければ undefined', () => {
		expect(parseBlobDescriptor({ sha256: 'a' }, 'image/png')).toBeUndefined();
	});
});

describe('blossomAuthorization', () => {
	// Base64 で + と / と = が出る内容にする
	const event = { id: '?>?', pubkey: '', created_at: 0, kind: 24242, tags: [], content: '~~~', sig: '' } as NostrEvent;
	const standard = btoa(JSON.stringify(event));
	it('BUD-11 のとおり Base64url（パディングなし）', () => {
		const header = blossomAuthorization(event, 'https://blossom.test');
		expect(header).toBe(`Nostr ${standard.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`);
		expect(header.slice(6)).not.toMatch(/[+/=]/);
	});
	it('blossom.primal.net だけはふつうの Base64（eHagaki と同じ）', () => {
		expect(blossomAuthorization(event, 'https://blossom.primal.net/')).toBe(`Nostr ${standard}`);
	});
});

describe('isHttpUrl', () => {
	it('http(s) の URL だけ', () => {
		expect(isHttpUrl('https://share.yabu.me/api/v2/media')).toBe(true);
		expect(isHttpUrl('wss://relay.test')).toBe(false);
		expect(isHttpUrl('share.yabu.me')).toBe(false);
	});
});

describe('NIP-96 の送り先（/.well-known/nostr/nip96.json の api_url）', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('api_url があればそれ、delegated_to_url ならその先', () => {
		expect(nip96Discovery({ api_url: 'https://yabu.me/api/v2/media' })).toEqual({ apiUrl: 'https://yabu.me/api/v2/media' });
		expect(nip96Discovery({ api_url: '', delegated_to_url: 'https://files.test' })).toEqual({ delegatedTo: 'https://files.test' });
		expect(nip96Discovery({ api_url: 'javascript:x' })).toEqual({});
	});

	it('share.yabu.me の設定なら、公開情報の api_url（yabu.me）に送る', async () => {
		const fetchMock = vi.fn(async (url: string) =>
			url === 'https://share.yabu.me/.well-known/nostr/nip96.json'
				? new Response(JSON.stringify({ api_url: 'https://yabu.me/api/v2/media' }))
				: new Response('', { status: 404 })
		);
		vi.stubGlobal('fetch', fetchMock);
		expect(await resolveNip96ApiUrl('https://share.yabu.me/api/v2/media')).toBe('https://yabu.me/api/v2/media');
	});

	it('delegated_to_url は1回たどる。公開情報が読めなければ設定の URL のまま', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				if (url === 'https://relay.test/.well-known/nostr/nip96.json')
					return new Response(JSON.stringify({ api_url: '', delegated_to_url: 'https://files.test' }));
				if (url === 'https://files.test/.well-known/nostr/nip96.json')
					return new Response(JSON.stringify({ api_url: 'https://files.test/upload' }));
				throw new TypeError('network');
			})
		);
		expect(await resolveNip96ApiUrl('https://relay.test/api')).toBe('https://files.test/upload');
		expect(await resolveNip96ApiUrl('https://down.test/api/v2/media')).toBe('https://down.test/api/v2/media');
	});
});
