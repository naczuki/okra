import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { articleFormOf, articleMentions, buildArticle, emptyArticleForm, isValidD, newArticleD, parseTopics } from './articleEdit';
import type { NostrEvent } from './types';

const ME = 'b'.repeat(64);
const OTHER = 'c'.repeat(64);

function ev(p: Partial<NostrEvent>): NostrEvent {
	return { id: 'f'.repeat(64), pubkey: ME, created_at: 1000, kind: 30023, tags: [], content: '', sig: '', ...p } as NostrEvent;
}

describe('parseTopics', () => {
	it('スペース・読点・カンマで区切り、# を外し、大文字小文字の違う同じものは1つにする', () => {
		expect(parseTopics(' #nostr 日記、Nostr,okra  ')).toEqual(['nostr', '日記', 'okra']);
		expect(parseTopics('')).toEqual([]);
	});
});

describe('newArticleD', () => {
	const now = 1_700_000_000_000;
	const stamp = Math.floor(now / 1000).toString(36);
	it('タイトルの英数字から作る', () => {
		expect(newArticleD('okra を1か月使ってみた', now)).toBe(`okra-1-${stamp}`);
	});
	it('英数字が無ければ article', () => {
		expect(newArticleD('年末のまとめ', now)).toBe(`article-${stamp}`);
	});
	it('全角英数字も使う', () => {
		expect(newArticleD('ＮＩＰ２３', now)).toBe(`nip23-${stamp}`);
	});
});

describe('isValidD', () => {
	it('空・前後の空白・改行はだめ', () => {
		expect(isValidD('abc')).toBe(true);
		expect(isValidD('')).toBe(false);
		expect(isValidD(' abc')).toBe(false);
		expect(isValidD('a\nb')).toBe(false);
	});
});

describe('articleMentions', () => {
	it('nostr:npub / nprofile の公開鍵を重ねずに返す', () => {
		const npub = nip19.npubEncode(OTHER);
		const nprofile = nip19.nprofileEncode({ pubkey: OTHER });
		expect(articleMentions(`a nostr:${npub} b nostr:${nprofile} npub1zzz`)).toEqual([OTHER]);
	});
});

describe('buildArticle', () => {
	it('新しい記事：d・title・summary・image・published_at・t を付ける', () => {
		const form = { ...emptyArticleForm(), title: ' タイトル ', content: '本文', summary: '要約', image: 'https://x/a.png', topics: 'a b', d: 'my-post' };
		const p = buildArticle(form, undefined, 5000);
		expect(p.kind).toBe(30023);
		expect(p.content).toBe('本文');
		expect(p.created_at).toBe(5000);
		expect(p.tags).toEqual([
			['d', 'my-post'],
			['title', 'タイトル'],
			['summary', '要約'],
			['image', 'https://x/a.png'],
			['published_at', '5000'],
			['t', 'a'],
			['t', 'b']
		]);
	});

	it('空の要約・画像は付けない', () => {
		const p = buildArticle({ ...emptyArticleForm(), title: 'x', content: 'y', d: 'd1' }, undefined, 10);
		expect(p.tags.map((t) => t[0])).toEqual(['d', 'title', 'published_at']);
	});

	it('書き直し：d と published_at を引き継ぎ、ほかのタグは残し、created_at は前より後にする', () => {
		const prev = ev({
			created_at: 9000,
			tags: [
				['d', 'old'],
				['title', '前'],
				['published_at', '100'],
				['t', 'x'],
				['a', '30023:abc:ref'],
				['client', 'other'],
				['alt', '前のタイトル']
			]
		});
		const form = { ...articleFormOf(prev), title: '新', d: 'changed' };
		const p = buildArticle(form, prev, 5000);
		expect(p.created_at).toBe(9001);
		expect(p.tags).toEqual([
			['d', 'old'],
			['title', '新'],
			['published_at', '100'],
			['t', 'x'],
			['a', '30023:abc:ref']
		]);
	});

	it('書き直し：前の版に published_at が無ければ前の版の created_at', () => {
		const prev = ev({ created_at: 777, tags: [['d', 'x']] });
		const p = buildArticle({ ...articleFormOf(prev), title: 't', content: 'c' }, prev, 1000);
		expect(p.tags).toContainEqual(['published_at', '777']);
	});

	it('本文のメンションを p タグにする', () => {
		const npub = nip19.npubEncode(OTHER);
		const p = buildArticle({ ...emptyArticleForm(), title: 't', content: `hi nostr:${npub}`, d: 'x' }, undefined, 1);
		expect(p.tags).toContainEqual(['p', OTHER]);
	});
});

describe('articleFormOf', () => {
	it('公開済みの記事から入力欄を作る', () => {
		const e = ev({
			content: '本文',
			tags: [
				['d', 'id1'],
				['title', 'T'],
				['summary', 'S'],
				['image', 'https://i'],
				['t', 'a'],
				['t', 'b'],
				['t', 'a']
			]
		});
		expect(articleFormOf(e)).toEqual({ title: 'T', content: '本文', summary: 'S', image: 'https://i', topics: 'a b', d: 'id1' });
	});
});
