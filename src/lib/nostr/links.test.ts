// 検索欄に入れた ID・URL のパス（/nevent1… など）の読み取りと、URL のパスの書き方
import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { decodePointer, hasNsec, parseInput, pathOfPointer, pointerFromPath, shortNpub } from './links';

// 例に挙がった人（npub1nlnjcak）
const NPUB = 'npub1nlnjcakw6xfkpuhx9kym3d20sr774pm6rue5kk93uj7lrca9lypqgqj7fd';
const PK = '9fe72c76ced19360f2e62d89b8b54f80fdea877a1f334b58b1e4bdf1e3a5f902';
const ID = 'e'.repeat(64);

describe('shortNpub', () => {
	it('npub の先頭12文字だけ（末尾は付けない）', () => {
		expect(shortNpub(PK)).toBe('npub1nlnjcak');
		expect(NPUB.startsWith(shortNpub(PK))).toBe(true);
	});
});

describe('parseInput', () => {
	it('npub・nostr:npub・大文字の npub はプロフィール', () => {
		const want = { type: 'profile', pubkey: PK, relays: [] };
		expect(parseInput(NPUB)).toEqual(want);
		expect(parseInput(`nostr:${NPUB}`)).toEqual(want);
		expect(parseInput(NPUB.toUpperCase())).toEqual(want);
		expect(parseInput(`  ${NPUB}\n`)).toEqual(want);
	});

	it('URL の中の ID も読む（njump.me などのリンク）', () => {
		const nevent = nip19.neventEncode({ id: ID, relays: ['wss://r.example'], author: PK, kind: 1 });
		expect(parseInput(`https://njump.me/${nevent}`)).toEqual({
			type: 'event',
			id: ID,
			relays: ['wss://r.example'],
			author: PK,
			kind: 1
		});
		expect(parseInput(`https://example.com/?q=${NPUB}`)).toMatchObject({ type: 'profile', pubkey: PK });
	});

	it('note・naddr', () => {
		expect(parseInput(nip19.noteEncode(ID))).toEqual({ type: 'event', id: ID, relays: [] });
		const naddr = nip19.naddrEncode({ kind: 30030, pubkey: PK, identifier: 'blobs', relays: [] });
		expect(parseInput(naddr)).toEqual({ type: 'address', kind: 30030, pubkey: PK, identifier: 'blobs', relays: [] });
	});

	it('16 進 64 桁は hex（イベント ID か公開鍵かは開くときに探す）', () => {
		expect(parseInput(PK)).toEqual({ type: 'hex', hex: PK });
		expect(parseInput(PK.toUpperCase())).toEqual({ type: 'hex', hex: PK });
		expect(parseInput(`nostr:${PK}`)).toEqual({ type: 'hex', hex: PK });
	});

	it('秘密鍵（nsec）は ID として読まず、ふつうの検索の言葉として扱う', () => {
		const nsec = nip19.nsecEncode(new Uint8Array(32).fill(7));
		expect(parseInput(nsec)).toBeUndefined();
		expect(parseInput(`nostr:${nsec}`)).toBeUndefined();
		expect(parseInput(`https://example.com/${nsec}`)).toBeUndefined();
	});

	it('hasNsec は文の中や大文字の nsec も見つける（検索の前に確かめるため）', () => {
		const nsec = nip19.nsecEncode(new Uint8Array(32).fill(7));
		expect(hasNsec(nsec)).toBe(true);
		expect(hasNsec(`テスト用 ${nsec.toUpperCase()}`)).toBe(true);
		expect(hasNsec(`https://example.com/${nsec}`)).toBe(true);
		expect(hasNsec(NPUB)).toBe(false);
		expect(hasNsec('nsec の話')).toBe(false);
	});

	it('ふつうの言葉・空白を含む文・読めない ID は検索の言葉のまま', () => {
		expect(parseInput('オクラ')).toBeUndefined();
		expect(parseInput('')).toBeUndefined();
		expect(parseInput(`この人 ${NPUB}`)).toBeUndefined();
		expect(parseInput('npub1xxxxxxxxxx')).toBeUndefined();
		expect(parseInput('#nostr')).toBeUndefined();
	});
});

describe('pointerFromPath / pathOfPointer', () => {
	it('/npub1… はプロフィール。末尾の / や nostr: 付きも読む', () => {
		expect(pointerFromPath(`/${NPUB}`)).toEqual({ type: 'profile', pubkey: PK, relays: [] });
		expect(pointerFromPath(`/${NPUB}/`)).toEqual({ type: 'profile', pubkey: PK, relays: [] });
		expect(pointerFromPath(`/nostr:${NPUB}`)).toEqual({ type: 'profile', pubkey: PK, relays: [] });
		expect(pointerFromPath(`/nostr%3A${NPUB}`)).toEqual({ type: 'profile', pubkey: PK, relays: [] });
	});

	it('ID でないパス・2段以上のパスは無し', () => {
		expect(pointerFromPath('/')).toBeUndefined();
		expect(pointerFromPath('/api/ogp')).toBeUndefined();
		expect(pointerFromPath(`/p/${NPUB}`)).toBeUndefined();
		expect(pointerFromPath('/%E0%A4%A')).toBeUndefined();
	});

	it('書いたパスを読むと同じものに戻る（リレーは wss:// を2つまで）', () => {
		const event = {
			type: 'event' as const,
			id: ID,
			relays: ['wss://a.example', 'ws://insecure.example', 'wss://b.example', 'wss://c.example'],
			author: PK,
			kind: 1
		};
		const path = pathOfPointer(event);
		expect(path.startsWith('/nevent1')).toBe(true);
		expect(pointerFromPath(path)).toEqual({ ...event, relays: ['wss://a.example', 'wss://b.example'] });

		expect(pathOfPointer({ type: 'profile', pubkey: PK, relays: ['wss://x.example'] })).toBe(`/${NPUB}`);

		const article = { type: 'address' as const, kind: 30023, pubkey: PK, identifier: 'my-post', relays: [] };
		expect(pointerFromPath(pathOfPointer(article))).toEqual(article);
	});
});

describe('decodePointer', () => {
	it('nprofile のリレーも読む', () => {
		const nprofile = nip19.nprofileEncode({ pubkey: PK, relays: ['wss://r.example'] });
		expect(decodePointer(nprofile)).toEqual({ type: 'profile', pubkey: PK, relays: ['wss://r.example'] });
	});
});
