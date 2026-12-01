// 「もっと見る」の誕生日（NIP-24）とアカウント（NIP-39）、kind:0 の birthday の読み方
import { describe, expect, it } from 'vitest';
import { birthdayOf, parseProfile } from './cache.svelte';
import { birthdayText, identitiesOf, isBirthdayOn } from './profileExtras';
import type { NostrEvent } from './types';

const ev = (kind: number, tags: string[][], content = ''): NostrEvent => ({
	id: '0'.repeat(64),
	pubkey: '1'.repeat(64),
	created_at: 1,
	kind,
	tags,
	content,
	sig: ''
});

describe('birthdayOf', () => {
	it('年・月・日を読む（どれかが無くてもよい）', () => {
		expect(birthdayOf({ year: 2000, month: 3, day: 14 })).toEqual({ year: 2000, month: 3, day: 14 });
		expect(birthdayOf({ month: 3, day: 14 })).toEqual({ month: 3, day: 14 });
	});
	it('範囲外・数でないものは捨て、何も残らなければ undefined', () => {
		expect(birthdayOf({ month: 13, day: '14' })).toBeUndefined();
		expect(birthdayOf({ month: 3, day: 0 })).toEqual({ month: 3 });
		expect(birthdayOf('2000-03-14')).toBeUndefined();
		expect(birthdayOf([2000, 3, 14])).toBeUndefined();
		expect(birthdayOf(undefined)).toBeUndefined();
	});
});

describe('parseProfile', () => {
	it('birthday を読む', () => {
		const p = parseProfile(ev(0, [], JSON.stringify({ name: 'a', birthday: { month: 3, day: 14 } })));
		expect(p?.birthday).toEqual({ month: 3, day: 14 });
	});
});

describe('birthdayText', () => {
	it('ある部分だけを書く', () => {
		expect(birthdayText({ year: 2000, month: 3, day: 14 })).toBe('2000年3月14日');
		expect(birthdayText({ month: 3, day: 14 })).toBe('3月14日');
		expect(birthdayText({ year: 2000 })).toBe('2000年');
	});
});

describe('identitiesOf', () => {
	it('i タグを platform:identity の形で読み、分かるサービスはページの URL を付ける', () => {
		const list = identitiesOf(
			ev(10011, [
				['i', 'github:naczuki', 'gist'],
				['i', 'mastodon:social.example/@natsuki', '1'],
				['i', 'telegram:1087295469', 'ref/1'],
				['i', 'GitHub:naczuki', 'dup']
			])
		);
		expect(list.map((x) => [x.label, x.url])).toEqual([
			['github:naczuki', 'https://github.com/naczuki'],
			['mastodon:social.example/@natsuki', 'https://social.example/@natsuki'],
			['telegram:1087295469', undefined]
		]);
	});
	it('形の違うもの・URL に使えない文字のものはリンクにしない', () => {
		const list = identitiesOf(
			ev(10011, [
				['i', 'nocolon'],
				['i', ':empty'],
				['i', 'git hub:x'],
				['i', 'github:a/../../evil'],
				['i', 'github:<script>']
			])
		);
		expect(list.map((x) => [x.label, x.url])).toEqual([
			['github:a/../../evil', undefined],
			['github:<script>', undefined]
		]);
	});
});

describe('isBirthdayOn', () => {
	const day = new Date(2026, 2, 14, 23, 59);
	it('月と日が同じなら true（年は見ない）', () => {
		expect(isBirthdayOn({ year: 2000, month: 3, day: 14 }, day)).toBe(true);
		expect(isBirthdayOn({ month: 3, day: 14 }, day)).toBe(true);
	});
	it('違う日・月か日が無い・誕生日が無いなら false', () => {
		expect(isBirthdayOn({ month: 3, day: 15 }, day)).toBe(false);
		expect(isBirthdayOn({ month: 4, day: 14 }, day)).toBe(false);
		expect(isBirthdayOn({ month: 3 }, day)).toBe(false);
		expect(isBirthdayOn({ year: 2000 }, day)).toBe(false);
		expect(isBirthdayOn(undefined, day)).toBe(false);
	});
});
