import { describe, expect, it } from 'vitest';
import { summarizeKind } from './kindSummary';
import type { NostrEvent } from './types';

const ev = (kind: number, tags: string[][] = [], content = ''): NostrEvent => ({
	id: 'a'.repeat(64),
	pubkey: 'b'.repeat(64),
	created_at: 0,
	kind,
	tags,
	content,
	sig: ''
});

describe('summarizeKind', () => {
	it('ふつうの投稿はまとめない', () => {
		expect(summarizeKind(ev(1, [], 'こんにちは'))).toBeUndefined();
		expect(summarizeKind(ev(1))).toBeUndefined();
	});
	it('フォローリストは人数', () => {
		expect(summarizeKind(ev(3, [['p', 'x'], ['p', 'y']], '{"wss://a":{}}'))?.lines).toEqual(['2 ユーザーをフォロー']);
	});
	it('DM は暗号文を出さない', () => {
		const s = summarizeKind(ev(4, [['p', 'x']], 'abc?iv=def'));
		expect(s?.lines).toEqual([]);
		expect(s?.locked).toContain('暗号化');
	});
	it('ミュートリストは公開の件数と、非公開の部分', () => {
		const s = summarizeKind(ev(10000, [['p', 'x'], ['word', 'ネタバレ'], ['t', 'tag']], 'cipher'));
		expect(s?.lines).toEqual(['公開 3 件']);
		expect(s?.locked).toBeDefined();
	});
	it('非公開だけのミュートリストは件数を出さない', () => {
		const s = summarizeKind(ev(10000, [], 'cipher'));
		expect(s?.lines).toEqual([]);
		expect(s?.locked).toBeDefined();
	});
	it('空のリスト', () => {
		expect(summarizeKind(ev(10003))?.lines).toEqual(['何も入っていません']);
	});
	it('リストは名前を付ける', () => {
		expect(summarizeKind(ev(30000, [['d', 'x'], ['title', '友だち'], ['p', 'y']]))?.label).toBe('リスト「友だち」');
	});
	it('知らない種類で中身が空なら kind の番号', () => {
		expect(summarizeKind(ev(12345))?.label).toBe('kind:12345 のイベント');
		expect(summarizeKind(ev(12345, [], 'text'))).toBeUndefined();
		expect(summarizeKind(ev(30311, [['d', 'x']]))).toBeUndefined();
	});
});
