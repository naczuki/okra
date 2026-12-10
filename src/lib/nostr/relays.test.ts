import { describe, expect, it } from 'vitest';
import { isPublicRelayUrl, normalizeRelayUrl, parseLegacyRelays, parseRelayList, relayListTags } from './relays';
import { channelRef } from './tags';
import type { NostrEvent } from './types';

function ev(kind: number, tags: string[][]): NostrEvent {
	return { id: '0'.repeat(64), pubkey: '1'.repeat(64), created_at: 0, kind, tags, content: '', sig: '' };
}

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

describe('normalizeRelayUrl', () => {
	it('wss:// / ws:// だけ通し、末尾の / を外す', () => {
		expect(normalizeRelayUrl(' wss://yabu.me/ ')).toBe('wss://yabu.me');
		expect(normalizeRelayUrl('wss://yabu.me')).toBe('wss://yabu.me');
		expect(normalizeRelayUrl('ws://localhost:7777')).toBe('ws://localhost:7777');
		expect(normalizeRelayUrl('wss://relay.example.com/sub/path')).toBe('wss://relay.example.com/sub/path');
	});
	it('ホスト名は小文字にそろう', () => {
		expect(normalizeRelayUrl('wss://Relay.Example.COM')).toBe('wss://relay.example.com');
	});
	it('ほかのスキームや壊れた URL は undefined', () => {
		expect(normalizeRelayUrl('https://yabu.me')).toBeUndefined();
		expect(normalizeRelayUrl('yabu.me')).toBeUndefined();
		expect(normalizeRelayUrl('wss://')).toBeUndefined();
		expect(normalizeRelayUrl('wss://user:pass@relay.example.com')).toBeUndefined();
		expect(normalizeRelayUrl('')).toBeUndefined();
	});
});

describe('parseRelayList', () => {
	it('マーカーなしは読み書き両方、read / write はそれだけ（NIP-65）', () => {
		const list = parseRelayList(
			ev(10002, [
				['r', 'wss://both.example'],
				['r', 'wss://read.example', 'read'],
				['r', 'wss://write.example', 'write'],
				['r', 'https://not-a-relay.example'],
				['p', A]
			])
		);
		expect(list).toEqual([
			{ url: 'wss://both.example', read: true, write: true },
			{ url: 'wss://read.example', read: true, write: false },
			{ url: 'wss://write.example', read: false, write: true }
		]);
	});
	it('同じリレーが read と write で2回あれば、両方にまとめる', () => {
		const list = parseRelayList(
			ev(10002, [
				['r', 'wss://x.example', 'read'],
				['r', 'wss://x.example/', 'write']
			])
		);
		expect(list).toEqual([{ url: 'wss://x.example', read: true, write: true }]);
	});
});

describe('relayListTags', () => {
	it('読み書き両方はマーカーなし、片方だけはマーカー付き、どちらもなしは入れない', () => {
		expect(
			relayListTags([
				{ url: 'wss://both.example', read: true, write: true },
				{ url: 'wss://read.example', read: true, write: false },
				{ url: 'wss://write.example', read: false, write: true },
				{ url: 'wss://none.example', read: false, write: false },
				{ url: 'wss://both.example/', read: true, write: false }
			])
		).toEqual([
			['r', 'wss://both.example'],
			['r', 'wss://read.example', 'read'],
			['r', 'wss://write.example', 'write']
		]);
	});
	it('読んで書き戻すと同じになる', () => {
		const tags = [
			['r', 'wss://a.example'],
			['r', 'wss://b.example', 'read'],
			['r', 'wss://c.example', 'write']
		];
		expect(relayListTags(parseRelayList(ev(10002, tags)))).toEqual(tags);
	});
});

describe('channelRef', () => {
	it('kind:42 の root マーカーの e タグがチャンネル', () => {
		const e = ev(42, [
			['e', B, 'wss://reply.example', 'reply'],
			['e', A, 'wss://root.example', 'root'],
			['p', '2'.repeat(64)]
		]);
		expect(channelRef(e)).toEqual({ id: A, relay: 'wss://root.example' });
	});
	it('マーカーのない古い形式は最初の e タグ', () => {
		expect(channelRef(ev(42, [['e', A], ['e', B]]))).toEqual({ id: A, relay: undefined });
	});
	it('kind:42 以外や e タグがないものは undefined', () => {
		expect(channelRef(ev(1, [['e', A, '', 'root']]))).toBeUndefined();
		expect(channelRef(ev(42, [['p', A]]))).toBeUndefined();
		expect(channelRef(ev(42, [['e', 'not-hex', '', 'root']]))).toBeUndefined();
	});
});

describe('parseLegacyRelays', () => {
	const contacts = (content: string): NostrEvent => ({ ...ev(3, []), content });
	it('kind:3 の content に書かれた古い形式のリレーを読む', () => {
		const list = parseLegacyRelays(
			contacts(
				JSON.stringify({
					'wss://both.example/': { read: true, write: true },
					'wss://read.example': { read: true, write: false },
					'wss://nomode.example': {},
					'wss://none.example': { read: false, write: false },
					'https://not-relay.example': { read: true, write: true }
				})
			)
		);
		expect(list).toEqual([
			{ url: 'wss://both.example', read: true, write: true },
			{ url: 'wss://read.example', read: true, write: false },
			{ url: 'wss://nomode.example', read: true, write: true }
		]);
	});
	it('空・JSON でない・配列は空', () => {
		expect(parseLegacyRelays(undefined)).toEqual([]);
		expect(parseLegacyRelays(contacts(''))).toEqual([]);
		expect(parseLegacyRelays(contacts('hello'))).toEqual([]);
		expect(parseLegacyRelays(contacts('[]'))).toEqual([]);
	});
});

describe('isPublicRelayUrl（ほかの人が書いたリレーにつないでよいか）', () => {
	it('wss:// の公開ホストはつなぐ（ポートやパスがあってもよい）', () => {
		for (const url of ['wss://yabu.me', 'wss://relay.example.com/sub', 'wss://relay.example.com:4443', ' wss://nos.lol/ ']) {
			expect(isPublicRelayUrl(url)).toBe(true);
		}
	});
	it('ws://、localhost・プライベート IP・内部向けの名前、認証情報つき、読めないものはつながない', () => {
		for (const url of [
			'ws://relay.example.com',
			'wss://localhost:7777',
			'wss://127.0.0.1',
			'wss://192.168.1.10',
			'wss://10.0.0.5:8080',
			'wss://[::1]',
			'wss://[fd00::1]',
			'wss://printer.local',
			'wss://intranet',
			'wss://user:pass@relay.example.com',
			'https://relay.example.com',
			'relay.example.com',
			''
		]) {
			expect(isPublicRelayUrl(url), url).toBe(false);
		}
	});
});
