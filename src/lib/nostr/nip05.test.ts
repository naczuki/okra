// NIP-05 の識別子の読み方と、nostr.json の照合
import { describe, expect, it } from 'vitest';
import { nip05Matches, nip05Url, parseNip05 } from './nip05';

const PK = 'b0635d6a9851d3aed0cd6c495b282167acf761729078d975fc341b22650b07b9';

describe('parseNip05', () => {
	it('local-part とドメインに分ける（小文字にする）', () => {
		expect(parseNip05('Bob@Example.com')).toEqual({ local: 'bob', domain: 'example.com', display: 'bob@example.com' });
	});
	it('_@domain はドメインだけで出す', () => {
		expect(parseNip05('_@bob.com')).toEqual({ local: '_', domain: 'bob.com', display: 'bob.com' });
	});
	it('@ の無いものはドメインだけとして読む', () => {
		expect(parseNip05('bob.com')?.display).toBe('bob.com');
	});
	it('使えない文字・パスやポート以外のものが混ざったものは読まない', () => {
		expect(parseNip05('bo b@example.com')).toBeUndefined();
		expect(parseNip05('bob@example.com/evil')).toBeUndefined();
		expect(parseNip05('bob@user:pass@example.com')).toBeUndefined();
		expect(parseNip05('<script>@example.com')).toBeUndefined();
		expect(parseNip05('bob@localhost')).toBeUndefined();
		expect(parseNip05('')).toBeUndefined();
		expect(parseNip05(undefined)).toBeUndefined();
	});
	it('ポート番号つきのドメインは読む', () => {
		expect(parseNip05('bob@example.com:8443')?.domain).toBe('example.com:8443');
	});
});

describe('nip05Url', () => {
	it('name に local-part を入れる', () => {
		expect(nip05Url(parseNip05('bob@example.com')!)).toBe('https://example.com/.well-known/nostr.json?name=bob');
	});
});

describe('nip05Matches', () => {
	const id = parseNip05('bob@example.com')!;
	it('names の公開鍵が同じなら一致', () => {
		expect(nip05Matches({ names: { bob: PK } }, id, PK)).toBe(true);
	});
	it('大文字で返されても一致として読む', () => {
		expect(nip05Matches({ names: { Bob: PK.toUpperCase() } }, id, PK)).toBe(true);
	});
	it('違う公開鍵・名前が無い・形が違うものは一致しない', () => {
		expect(nip05Matches({ names: { bob: 'c'.repeat(64) } }, id, PK)).toBe(false);
		expect(nip05Matches({ names: { alice: PK } }, id, PK)).toBe(false);
		expect(nip05Matches({ names: [PK] }, id, PK)).toBe(false);
		expect(nip05Matches(null, id, PK)).toBe(false);
	});
});
