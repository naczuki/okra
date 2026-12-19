import { describe, expect, it } from 'vitest';
import { formatWhen, formatWhenShort, parseCalendar, todayOf } from './calendar';
import type { NostrEvent } from './types';

const ev = (kind: number, tags: string[][]): NostrEvent => ({
	id: 'x',
	pubkey: 'p'.repeat(64),
	created_at: 0,
	kind,
	tags: [['d', 'a'], ...tags],
	content: '',
	sig: ''
});
const TZ = 'Asia/Tokyo';
// 2026-12-19 10:00 JST
const NOW = Date.UTC(2026, 11, 19, 1, 0) / 1000;
const today = todayOf(NOW, TZ);
const sec = (iso: string) => Date.parse(iso) / 1000;

describe('parseCalendar（時刻つき kind:31923）', () => {
	it('日本時間で日・時刻を出す', () => {
		const info = parseCalendar(
			ev(31923, [
				['title', ' Nostr\n忘年会 '],
				['start', String(sec('2026-12-26T19:00:00+09:00'))],
				['end', String(sec('2026-12-26T22:00:00+09:00'))],
				['location', '渋谷']
			]),
			NOW,
			TZ
		)!;
		expect(info.title).toBe('Nostr 忘年会');
		expect(info.start).toEqual({ year: 2026, month: 12, day: 26, weekday: 6 });
		expect(info.lastDay).toBeUndefined();
		expect(formatWhen(info, today)).toBe('12月26日（土）19:00〜22:00');
		expect(formatWhenShort(info, today)).toBe('19:00〜22:00');
		expect(info.location).toBe('渋谷');
		expect(info.status).toBeUndefined();
		expect(info.local).toBeUndefined();
	});

	it('予定の時間帯が違えば現地の時刻を添える', () => {
		const info = parseCalendar(
			ev(31923, [
				['title', 'meetup'],
				['start', String(sec('2026-12-23T20:00:00+01:00'))],
				['start_tzid', 'Europe/Rome']
			]),
			NOW,
			TZ
		)!;
		expect(formatWhen(info, today)).toBe('12月24日（木）4:00');
		expect(info.local?.text).toBe('12月23日（水）20:00');
		expect(info.local?.zone).toBeTruthy();
	});

	it('時間帯が同じ・読めない時間帯なら現地は出さない', () => {
		const start = String(sec('2026-12-26T19:00:00+09:00'));
		expect(parseCalendar(ev(31923, [['start', start], ['start_tzid', 'Asia/Tokyo']]), NOW, TZ)!.local).toBeUndefined();
		expect(parseCalendar(ev(31923, [['start', start], ['start_tzid', 'Mars/Base']]), NOW, TZ)!.local).toBeUndefined();
	});

	it('日をまたぐ予定・来年の予定は日付から書く', () => {
		const info = parseCalendar(
			ev(31923, [
				['start', String(sec('2026-12-31T22:00:00+09:00'))],
				['end', String(sec('2027-01-01T02:00:00+09:00'))]
			]),
			NOW,
			TZ
		)!;
		expect(formatWhenShort(info, today)).toBe('12月31日（木）22:00〜2027年1月1日（金）2:00');
	});

	it('終わった・開催中', () => {
		const past = parseCalendar(
			ev(31923, [
				['start', String(sec('2026-12-12T14:00:00+09:00'))],
				['end', String(sec('2026-12-12T17:00:00+09:00'))]
			]),
			NOW,
			TZ
		)!;
		expect(past.status).toBe('past');
		const ongoing = parseCalendar(
			ev(31923, [
				['start', String(sec('2026-12-19T09:00:00+09:00'))],
				['end', String(sec('2026-12-19T12:00:00+09:00'))]
			]),
			NOW,
			TZ
		)!;
		expect(ongoing.status).toBe('ongoing');
	});

	it('終わりが無い予定は、始まった日のうちは終了にしない', () => {
		const tags = (iso: string) => [['start', String(sec(iso))]];
		expect(parseCalendar(ev(31923, tags('2026-12-19T09:00:00+09:00')), NOW, TZ)!.status).toBeUndefined();
		expect(parseCalendar(ev(31923, tags('2026-12-18T09:00:00+09:00')), NOW, TZ)!.status).toBe('past');
	});

	it('end が start より前なら使わない・start が読めなければ undefined', () => {
		const info = parseCalendar(
			ev(31923, [
				['start', String(sec('2026-12-26T19:00:00+09:00'))],
				['end', String(sec('2026-12-26T18:00:00+09:00'))]
			]),
			NOW,
			TZ
		)!;
		expect(info.endTime).toBeUndefined();
		expect(parseCalendar(ev(31923, [['start', '2026-12-26']]), NOW, TZ)).toBeUndefined();
		expect(parseCalendar(ev(1, [['start', '1']]), NOW, TZ)).toBeUndefined();
	});

	it('title が無ければ古い name', () => {
		expect(parseCalendar(ev(31923, [['name', '古い名前'], ['start', '1800000000']]), NOW, TZ)!.title).toBe('古い名前');
	});
});

describe('parseCalendar（日付だけ kind:31922）', () => {
	it('end はその日を含まないので1日前までを出す', () => {
		const info = parseCalendar(
			ev(31922, [
				['title', '年末年始のお休み'],
				['start', '2026-12-29'],
				['end', '2027-01-04']
			]),
			NOW,
			TZ
		)!;
		expect(info.allDay).toBe(true);
		expect(info.lastDay).toEqual({ year: 2027, month: 1, day: 3, weekday: 0 });
		expect(formatWhen(info, today)).toBe('12月29日（火）〜2027年1月3日（日）');
	});

	it('1日だけなら「終日」', () => {
		const info = parseCalendar(ev(31922, [['start', '2026-12-23'], ['end', '2026-12-24']]), NOW, TZ)!;
		expect(info.lastDay).toBeUndefined();
		expect(formatWhenShort(info, today)).toBe('終日');
	});

	it('今日を含めば開催中、過ぎれば終了', () => {
		expect(parseCalendar(ev(31922, [['start', '2026-12-18'], ['end', '2026-12-21']]), NOW, TZ)!.status).toBe('ongoing');
		expect(parseCalendar(ev(31922, [['start', '2026-12-18']]), NOW, TZ)!.status).toBe('past');
	});

	it('ありえない日付は読まない', () => {
		expect(parseCalendar(ev(31922, [['start', '2026-02-30']]), NOW, TZ)).toBeUndefined();
	});
});
