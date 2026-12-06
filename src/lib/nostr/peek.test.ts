import { describe, expect, it } from 'vitest';
import { acceptPeekEvent, hasKana, isBotValue, kanaWriters, recentUsers, showInPeek } from './peek';
import type { NostrEvent } from './types';

const ev = (over: Partial<NostrEvent>): NostrEvent => ({
	id: 'id',
	pubkey: 'a',
	created_at: 1,
	kind: 1,
	tags: [],
	content: '',
	sig: '',
	...over
});

describe('hasKana', () => {
	it('ひらがな・カタカナ・半角カタカナを数える', () => {
		expect(hasKana('きょうは寒い')).toBe(true);
		expect(hasKana('コーヒー')).toBe(true);
		expect(hasKana('ｴﾄﾞｳｨﾝ')).toBe(true);
	});

	it('「・」「ー」だけ・漢字だけ・英語は数えない', () => {
		expect(hasKana('🍛(・～・)mogmog')).toBe(false);
		expect(hasKana('ー')).toBe(false);
		expect(hasKana('対人近接格闘術')).toBe(false);
		expect(hasKana('GM')).toBe(false);
		expect(hasKana(undefined)).toBe(false);
	});
});

describe('isBotValue', () => {
	it('true と文字列の "true" を bot と見る', () => {
		expect(isBotValue(true)).toBe(true);
		expect(isBotValue('true')).toBe(true);
		expect(isBotValue(false)).toBe(false);
		expect(isBotValue('false')).toBe(false);
		expect(isBotValue(undefined)).toBe(false);
	});
});

describe('acceptPeekEvent', () => {
	it('投稿とリポストだけ', () => {
		expect(acceptPeekEvent(ev({ kind: 1 }))).toBe(true);
		expect(acceptPeekEvent(ev({ kind: 6, content: JSON.stringify(ev({})) }))).toBe(true);
		expect(acceptPeekEvent(ev({ kind: 7 }))).toBe(false);
	});

	it('proxy タグ（RSS などの転送）と content-warning は外す', () => {
		expect(acceptPeekEvent(ev({ tags: [['proxy', 'https://natalie.mu/x', 'rss']] }))).toBe(false);
		expect(acceptPeekEvent(ev({ tags: [['content-warning', '']] }))).toBe(false);
	});

	it('リポストの中の投稿の proxy・content-warning も見る', () => {
		const inner = ev({ tags: [['proxy', 'https://example.com', 'activitypub']] });
		expect(acceptPeekEvent(ev({ kind: 6, content: JSON.stringify(inner) }))).toBe(false);
	});
});

describe('showInPeek', () => {
	const note = ev({ pubkey: 'a', content: '対人近接格闘術' });

	it('プロフィールが届くまで出さない', () => {
		expect(showInPeek(note, undefined, new Set(['a']))).toBe(false);
	});

	it('bot は出さない', () => {
		expect(showInPeek(note, { about: 'ぼっとです', bot: true }, new Set())).toBe(false);
	});

	it('自己紹介か、そのユーザーのほかの投稿にかながあれば、かなの無い投稿も出す', () => {
		expect(showInPeek(note, { about: 'どうも' }, new Set())).toBe(true);
		expect(showInPeek(note, { about: '' }, new Set(['a']))).toBe(true);
		expect(showInPeek(note, { about: 'Hello' }, new Set())).toBe(false);
	});
});

describe('kanaWriters', () => {
	it('自分の投稿にかながあるユーザーだけ（リポストの中身は数えない）', () => {
		const writers = kanaWriters([
			ev({ pubkey: 'a', content: 'こんにちは' }),
			ev({ pubkey: 'b', kind: 6, content: JSON.stringify(ev({ content: 'こんにちは' })) }),
			ev({ pubkey: 'c', content: 'hello' })
		]);
		expect([...writers]).toEqual(['a']);
	});
});

describe('recentUsers', () => {
	it('最新の投稿が新しい順。数は表示用に数える', () => {
		const list = recentUsers([
			ev({ pubkey: 'a', created_at: 30 }),
			ev({ pubkey: 'b', created_at: 20 }),
			ev({ pubkey: 'b', created_at: 15 }),
			ev({ pubkey: 'b', created_at: 10 }),
			ev({ pubkey: 'c', created_at: 5 })
		]);
		expect(list.map((u) => [u.pubkey, u.count])).toEqual([
			['a', 1],
			['b', 3],
			['c', 1]
		]);
	});

	it('skip のユーザーは入れない', () => {
		expect(recentUsers([ev({ pubkey: 'a' })], new Set(['a']))).toEqual([]);
	});
});
