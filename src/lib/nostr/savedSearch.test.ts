import { describe, expect, it } from 'vitest';
import { conditionKey, parseSavedSearches, planOf, stringifySavedSearches, type SavedSearch } from './savedSearch';

const PK = 'a'.repeat(64);
const PK2 = 'b'.repeat(64);

function saved(p: Partial<SavedSearch> = {}): SavedSearch {
	return { id: 'x', name: 'n', query: 'ラーメン', mentions: {}, from: '', scope: 'follows', list: '', kinds: [1], ...p };
}

describe('planOf', () => {
	it('キーワードだけなら、検索リレーで探す', () => {
		expect(planOf(saved())).toEqual({ keyword: 'ラーメン', authors: [], users: [], hints: [] });
	});
	it('キーワードと from なら、その人の中から探す', () => {
		expect(planOf(saved({ from: PK }))).toEqual({ keyword: 'ラーメン', authors: [PK], users: [], hints: [] });
	});
	it('@名前だけなら、その人の投稿を読む', () => {
		expect(planOf(saved({ query: '@みどり', mentions: { みどり: PK } }))).toEqual({
			keyword: '',
			authors: [],
			users: [PK],
			hints: []
		});
	});
	it('"…" で囲んだ1語は文字として探す', () => {
		expect(planOf(saved({ query: '"npub1xyz"' }))?.keyword).toBe('npub1xyz');
	});
	it('何も無ければ種類だけで読む', () => {
		expect(planOf(saved({ query: '  ' }))).toEqual({ keyword: '', authors: [], users: [], hints: [] });
	});
});

describe('conditionKey', () => {
	it('名前・並びが違っても同じ条件なら同じ', () => {
		expect(conditionKey(saved({ name: 'a', kinds: [1, 30023] }))).toBe(conditionKey(saved({ name: 'b', kinds: [30023, 1] })));
	});
	it('範囲・リストが違えば別', () => {
		expect(conditionKey(saved())).not.toBe(conditionKey(saved({ scope: 'all' })));
		expect(conditionKey(saved({ scope: 'list', list: 'x' }))).not.toBe(conditionKey(saved({ scope: 'list', list: 'y' })));
	});
	it('ユーザーを指定しているときは範囲を見ない', () => {
		expect(conditionKey(saved({ from: PK }))).toBe(conditionKey(saved({ from: PK, scope: 'all' })));
		expect(conditionKey(saved({ from: PK }))).not.toBe(conditionKey(saved({ from: PK2 })));
	});
});

describe('to', () => {
	it('to が違えば別の条件。範囲は見る', () => {
		expect(conditionKey(saved({ to: PK }))).not.toBe(conditionKey(saved()));
		expect(conditionKey(saved({ to: PK }))).not.toBe(conditionKey(saved({ to: PK2 })));
		expect(conditionKey(saved({ to: PK }))).not.toBe(conditionKey(saved({ to: PK, scope: 'all' })));
	});
	it('保存して読み戻せる。形の合わない to は捨てる', () => {
		expect(parseSavedSearches(stringifySavedSearches([saved({ to: PK })]))[0].to).toBe(PK);
		expect(parseSavedSearches(JSON.stringify({ searches: [{ id: '1', query: 'a', to: 'bad' }] }))[0].to).toBeUndefined();
	});
});

describe('parseSavedSearches', () => {
	it('書いたものを読み戻せる', () => {
		const list = [saved({ id: '1' }), saved({ id: '2', scope: 'list', list: 'd', kinds: [1, 42] })];
		expect(parseSavedSearches(stringifySavedSearches(list))).toEqual(list);
	});
	it('形の合わないもの・同じ id は捨てる', () => {
		const text = JSON.stringify({
			searches: [{ id: '1', query: 'a', kinds: ['x', 1, 70000], from: 'bad' }, { id: '1', query: 'b' }, { query: 'c' }, 3]
		});
		expect(parseSavedSearches(text)).toEqual([
			{ id: '1', name: 'a', query: 'a', mentions: {}, from: '', scope: 'follows', list: '', kinds: [1] }
		]);
	});
	it('JSON でなければ空', () => {
		expect(parseSavedSearches('nope')).toEqual([]);
	});
});
