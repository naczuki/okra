// バッジ（NIP-58）の読み方と、プロフィールバッジ（kind:10008）の書き換え
import { describe, expect, it } from 'vitest';
import {
	awardAddress,
	awardMatches,
	badgeInfo,
	hideBadge,
	migrateTags,
	moveBadge,
	newestProfileBadges,
	parseBadgeAddress,
	profileBadgeRefs,
	showBadge
} from './badges';
import type { NostrEvent } from './types';

const ISSUER = 'a'.repeat(64);
const ME = 'b'.repeat(64);
const E1 = '1'.repeat(64);
const E2 = '2'.repeat(64);
const E3 = '3'.repeat(64);
const A1 = `30009:${ISSUER}:okra`;
const A2 = `30009:${ISSUER}:star`;
const A3 = `30009:${ISSUER}:early`;

const ev = (kind: number, tags: string[][], pubkey = ME, created_at = 1): NostrEvent => ({
	id: '0'.repeat(64),
	pubkey,
	created_at,
	kind,
	tags,
	content: '',
	sig: ''
});

describe('parseBadgeAddress', () => {
	it('30009:<公開鍵>:<d> だけを読む', () => {
		expect(parseBadgeAddress(A1)).toEqual({ pubkey: ISSUER, d: 'okra' });
		expect(parseBadgeAddress(`30008:${ISSUER}:x`)).toBeUndefined();
		expect(parseBadgeAddress('30009:zz:x')).toBeUndefined();
		expect(parseBadgeAddress(undefined)).toBeUndefined();
	});
});

describe('profileBadgeRefs', () => {
	it('続けて並んだ a・e の組だけを、並びのまま読む', () => {
		const list = ev(10008, [
			['a', A1],
			['e', E1, 'wss://r'],
			['a', `30008:${ME}:set`],
			['a', A2],
			['e', E2],
			['e', E3],
			['a', A3],
			['a', A1],
			['e', E1]
		]);
		expect(profileBadgeRefs(list)).toEqual([
			{ a: A1, e: E1, relay: 'wss://r' },
			{ a: A2, e: E2 }
		]);
	});
});

describe('newestProfileBadges', () => {
	it('kind:10008 と古い kind:30008（profile_badges）の新しい方。同じ時刻なら kind:10008', () => {
		const n = ev(10008, [], ME, 5);
		const o = ev(30008, [['d', 'profile_badges']], ME, 6);
		const set = ev(30008, [['d', 'other']], ME, 9);
		expect(newestProfileBadges([n, o, set])).toBe(o);
		expect(newestProfileBadges([ev(30008, [['d', 'profile_badges']], ME, 5), n])).toBe(n);
		expect(newestProfileBadges([undefined])).toBeUndefined();
	});
});

describe('awardAddress / awardMatches', () => {
	const award = ev(8, [['a', A1], ['p', ME, 'wss://r']], ISSUER);
	it('定義を作った人が贈ったものだけを読む', () => {
		expect(awardAddress(award)).toBe(A1);
		expect(awardAddress(ev(8, [['a', A1], ['p', ME]], ME))).toBeUndefined();
	});
	it('その人への、その定義のものか', () => {
		expect(awardMatches(award, A1, ME)).toBe(true);
		expect(awardMatches(award, A2, ME)).toBe(false);
		expect(awardMatches(award, A1, ISSUER)).toBe(false);
	});
});

describe('badgeInfo', () => {
	it('名前・説明・画像。並べる画像は 256px に近い thumb', () => {
		const def = ev(
			30009,
			[
				['d', 'okra'],
				['name', 'オクラ栽培 1年目'],
				['description', '育てきった人に'],
				['image', 'https://x/big.png', '1024x1024'],
				['thumb', 'https://x/16.png', '16x16'],
				['thumb', 'https://x/nosize.png'],
				['thumb', 'https://x/256.png', '256x256'],
				['thumb', 'javascript:alert(1)', '256x256']
			],
			ISSUER
		);
		expect(badgeInfo(def)).toEqual({
			name: 'オクラ栽培 1年目',
			description: '育てきった人に',
			image: 'https://x/big.png',
			thumb: 'https://x/256.png'
		});
	});
	it('name が無ければ d、画像が無ければ undefined', () => {
		expect(badgeInfo(ev(30009, [['d', 'okra'], ['image', 'data:x']], ISSUER))).toEqual({
			name: 'okra',
			description: undefined,
			image: undefined,
			thumb: undefined
		});
	});
});

describe('showBadge / hideBadge / moveBadge', () => {
	const base = [['a', A1], ['e', E1], ['client', 'x'], ['a', A2], ['e', E2]];
	it('出すときは末尾に足し、もう出していれば変えない', () => {
		expect(showBadge(base, { a: A3, e: E3, relay: 'wss://r' })).toEqual({
			tags: [...base, ['a', A3], ['e', E3, 'wss://r']],
			changed: true
		});
		expect(showBadge(base, { a: A1, e: E1 }).changed).toBe(false);
	});
	it('外すときは組ごと外し、ほかのタグは残す', () => {
		expect(hideBadge(base, E1)).toEqual({ tags: [['client', 'x'], ['a', A2], ['e', E2]], changed: true });
		expect(hideBadge(base, E3).changed).toBe(false);
	});
	it('並べ替えは組を入れ替え、ほかのタグの位置は変えない', () => {
		expect(moveBadge(base, E2, -1)).toEqual({
			tags: [['a', A2], ['e', E2], ['client', 'x'], ['a', A1], ['e', E1]],
			changed: true
		});
		expect(moveBadge(base, E1, -1).changed).toBe(false);
		expect(moveBadge(base, E2, 1).changed).toBe(false);
	});
});

describe('migrateTags', () => {
	it('古い kind:30008 から作るときは d タグを外す', () => {
		expect(migrateTags(ev(30008, [['d', 'profile_badges'], ['a', A1], ['e', E1]]))).toEqual([['a', A1], ['e', E1]]);
		expect(migrateTags(ev(10008, [['a', A1], ['e', E1]]))).toEqual([['a', A1], ['e', E1]]);
		expect(migrateTags(undefined)).toEqual([]);
	});
});
