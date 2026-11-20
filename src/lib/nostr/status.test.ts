import { describe, expect, it } from 'vitest';
import type { NostrEvent } from './types';
import {
	expiryTime,
	generalStatusTags,
	isActiveStatus,
	parseStatus,
	statusEmojiTags,
	statusLink
} from './status';
import { relayInfoUrl, supportedNips } from './relayInfo';

const A = 'a'.repeat(64);
const E = 'e'.repeat(64);

function ev(tags: string[][], content = '作業中', created_at = 1_700_000_000): NostrEvent {
	return { id: '0'.repeat(64), pubkey: A, created_at, kind: 30315, tags, content, sig: '' };
}

describe('ステータス（NIP-38 kind:30315）', () => {
	it('general と music だけを読む', () => {
		expect(parseStatus(ev([['d', 'general']]))?.type).toBe('general');
		expect(parseStatus(ev([['d', 'music']]))?.type).toBe('music');
		expect(parseStatus(ev([['d', 'other']]))).toBeUndefined();
		expect(parseStatus({ ...ev([['d', 'general']]), kind: 1 })).toBeUndefined();
	});

	it('content が空なら消したとみなし、期限（NIP-40）を過ぎたものも出さない', () => {
		const now = 1_700_000_100;
		expect(isActiveStatus(parseStatus(ev([['d', 'general']])), now)).toBe(true);
		expect(isActiveStatus(parseStatus(ev([['d', 'general']], '')), now)).toBe(false);
		expect(isActiveStatus(parseStatus(ev([['d', 'general']], '  ')), now)).toBe(false);
		expect(isActiveStatus(parseStatus(ev([['d', 'music'], ['expiration', String(now)]])), now)).toBe(false);
		expect(isActiveStatus(parseStatus(ev([['d', 'music'], ['expiration', String(now + 1)]])), now)).toBe(true);
		expect(isActiveStatus(undefined, now)).toBe(false);
	});

	it('リンクは r（http/https）→ e → a → p の順', () => {
		expect(statusLink(ev([['d', 'general'], ['p', A], ['r', 'https://nostr.world']]))).toEqual({
			type: 'url',
			url: 'https://nostr.world'
		});
		// spotify: などの URL はリンクにしない
		expect(statusLink(ev([['d', 'music'], ['r', 'spotify:search:x']]))).toBeUndefined();
		expect(statusLink(ev([['d', 'general'], ['e', E, 'wss://r.example.com'], ['p', A]]))).toEqual({
			type: 'event',
			id: E,
			relays: ['wss://r.example.com']
		});
		expect(statusLink(ev([['d', 'general'], ['a', `30023:${A}:post`]]))).toEqual({
			type: 'address',
			address: `30023:${A}:post`,
			relays: []
		});
		expect(statusLink(ev([['d', 'general'], ['p', A]]))).toEqual({ type: 'profile', pubkey: A });
	});

	it('カスタム絵文字（NIP-30）を読む', () => {
		const s = parseStatus(ev([['d', 'general'], ['emoji', 'pc', 'https://example.com/pc.png']], ':pc: 作業中'));
		expect(s?.emojis).toEqual({ pc: 'https://example.com/pc.png' });
	});
});

describe('自分のステータスのタグ', () => {
	const emojis = [
		{ shortcode: 'pc', url: 'https://example.com/pc.png' },
		{ shortcode: 'cat', url: 'https://example.com/cat.png', address: `30030:${A}:set` }
	];

	it('本文で使った自分の絵文字だけ emoji タグにする（同じものは1つ）', () => {
		expect(statusEmojiTags(':pc: と :cat: と :pc: と :none:', emojis)).toEqual([
			['emoji', 'pc', 'https://example.com/pc.png'],
			['emoji', 'cat', 'https://example.com/cat.png', `30030:${A}:set`]
		]);
	});

	it('リンク・絵文字・期限を付ける', () => {
		expect(
			generalStatusTags({ content: ':pc: 作業中', url: 'https://example.com', expiration: 1_700_003_600, emojis })
		).toEqual([
			['d', 'general'],
			['r', 'https://example.com'],
			['emoji', 'pc', 'https://example.com/pc.png'],
			['expiration', '1700003600']
		]);
	});

	it('消すときは d タグだけ（content は空）', () => {
		expect(generalStatusTags({ content: '', url: 'https://example.com', expiration: 1, emojis })).toEqual([
			['d', 'general']
		]);
	});

	it('期限の選択肢を時刻にする', () => {
		const now = new Date(2026, 10, 20, 15, 30, 0).getTime();
		const sec = Math.floor(now / 1000);
		expect(expiryTime('none', now)).toBeUndefined();
		expect(expiryTime('30m', now)).toBe(sec + 1800);
		expect(expiryTime('1h', now)).toBe(sec + 3600);
		expect(expiryTime('4h', now)).toBe(sec + 4 * 3600);
		expect(expiryTime('1w', now)).toBe(sec + 7 * 86400);
		expect(expiryTime('today', now)).toBe(Math.floor(new Date(2026, 10, 20, 23, 59, 59).getTime() / 1000));
	});
});

describe('リレー情報（NIP-11）', () => {
	it('wss の URL を https にして問い合わせる', () => {
		expect(relayInfoUrl('wss://yabu.me')).toBe('https://yabu.me/');
		expect(relayInfoUrl('ws://localhost:7777/path')).toBe('http://localhost:7777/path');
		expect(relayInfoUrl('https://example.com')).toBeUndefined();
		expect(relayInfoUrl('nope')).toBeUndefined();
	});

	it('supported_nips を数字の配列で読む', () => {
		expect(supportedNips({ supported_nips: [1, 11, 40, '42'] })).toEqual([1, 11, 40, 42]);
		expect(supportedNips({})).toEqual([]);
		expect(supportedNips(null)).toEqual([]);
	});
});
