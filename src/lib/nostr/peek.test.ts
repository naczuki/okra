import { describe, expect, it } from 'vitest';
import {
	acceptPeekEvent,
	acceptPeekInner,
	hasKana,
	isBotValue,
	kanaWriters,
	recentUsers,
	reportedUsers,
	repostTarget,
	showInnerInPeek,
	showInPeek
} from './peek';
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

describe('中身の無いリポスト', () => {
	// 12-07 実物：momostr で転送された Mastodon の投稿を、中身なし（e・p タグだけ）でリポストしたもの
	const repost = ev({
		kind: 6,
		tags: [
			['e', 'inner', 'wss://relay.momostr.pink/', 'author'],
			['p', 'author']
		]
	});

	it('元の投稿の ID・リレーヒント・作者を取り出す', () => {
		expect(repostTarget(repost)).toEqual({ id: 'inner', relays: ['wss://relay.momostr.pink/'], author: 'author' });
		expect(repostTarget(ev({ kind: 6, tags: [['e', 'x'], ['p', 'q']] }))).toEqual({ id: 'x', relays: [], author: 'q' });
	});

	it('中身があるリポスト・投稿は対象外（acceptPeekEvent で見る）', () => {
		expect(repostTarget(ev({ kind: 6, content: JSON.stringify(ev({})), tags: [['e', 'id']] }))).toBeUndefined();
		expect(repostTarget(ev({ kind: 1, tags: [['e', 'x']] }))).toBeUndefined();
	});

	it('元の投稿の proxy・content-warning・ハッシュタグの多さを見る', () => {
		expect(acceptPeekInner(ev({ tags: [['proxy', 'https://mstdn.jp/@a/1', 'activitypub']] }))).toBe(false);
		expect(acceptPeekInner(ev({ tags: [['content-warning', '']] }))).toBe(false);
		expect(acceptPeekInner(ev({ tags: [['t', 'naza']] }))).toBe(true);
	});
});

describe('showInnerInPeek（リポストの元の投稿にも外側と同じ条件）', () => {
	const inner = ev({ pubkey: 'x', content: 'きょうは寒い' });
	it('proxy・bot・プロフィールなしは出さない', () => {
		expect(showInnerInPeek(ev({ pubkey: 'x', content: 'あ', tags: [['proxy', 'u', 'activitypub']] }), {}, new Set())).toBe(false);
		expect(showInnerInPeek(inner, { bot: true }, new Set())).toBe(false);
		expect(showInnerInPeek(inner, undefined, new Set())).toBe(false);
	});
	it('日本語のユーザー：自己紹介・TL の投稿・元の投稿そのもののどれかにかな', () => {
		expect(showInnerInPeek(inner, {}, new Set())).toBe(true);
		const kanji = ev({ pubkey: 'x', content: '寒波' });
		expect(showInnerInPeek(kanji, {}, new Set())).toBe(false);
		expect(showInnerInPeek(kanji, { about: 'ねこ' }, new Set())).toBe(true);
		expect(showInnerInPeek(kanji, {}, new Set(['x']))).toBe(true);
		expect(showInnerInPeek(ev({ pubkey: 'x', content: 'hello' }), {}, new Set())).toBe(false);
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

describe('ハッシュタグの多い投稿', () => {
	const tags = (n: number) => Array.from({ length: n }, (_, i) => ['t', `tag${i}`]);

	it('10個以上は出さない（リポストの中身も）', () => {
		expect(acceptPeekEvent(ev({ tags: tags(8) }))).toBe(true);
		expect(acceptPeekEvent(ev({ tags: tags(10) }))).toBe(false);
		expect(acceptPeekEvent(ev({ kind: 6, content: JSON.stringify(ev({ tags: tags(20) })) }))).toBe(false);
	});
});

describe('reportedUsers', () => {
	const report = (by: string, target: string) => ev({ kind: 1984, pubkey: by, tags: [['p', target, 'spam']] });

	it('5人以上に通報されたユーザーだけ', () => {
		const by5 = ['a', 'b', 'c', 'd', 'e'].map((r) => report(r, 's'));
		const by4 = ['a', 'b', 'c', 'd'].map((r) => report(r, 'n'));
		const out = reportedUsers([...by5, ...by4]);
		expect([...out]).toEqual(['s']);
	});

	it('同じ人の何度もの通報・自分への通報は数えない', () => {
		expect(reportedUsers([report('x', 's'), report('x', 's'), report('x', 's')]).size).toBe(0);
		expect(reportedUsers(['s', 'w', 'x', 'y', 'z'].map((r) => report(r, 's'))).size).toBe(0);
	});
});
