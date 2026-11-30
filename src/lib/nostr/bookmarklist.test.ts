// ブックマーク（NIP-51 kind:10003）の項目の読み書き
import { describe, expect, it } from 'vitest';
import { addBookmark, bookmarkItems, mergeLegacyItems, removeBookmark } from './bookmarklist';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const ART = `30023:${'c'.repeat(64)}:post-1`;

describe('bookmarkItems', () => {
	it('新しく足したもの（末尾）から、公開のあとに非公開を並べる。e・a 以外と形の違うものは外す', () => {
		const items = bookmarkItems(
			[['e', A], ['t', 'nostr'], ['a', ART, 'wss://r'], ['e', 'zz']],
			[['e', B], ['e', A]]
		);
		expect(items).toEqual([
			{ type: 'a', value: ART, relay: 'wss://r', private: false },
			{ type: 'e', value: A, relay: undefined, private: false },
			{ type: 'e', value: B, relay: undefined, private: true }
		]);
	});
});

describe('addBookmark', () => {
	it('公開なら公開の末尾、非公開なら非公開の末尾に足す', () => {
		expect(addBookmark([['e', A]], [], { type: 'e', value: B, relay: 'wss://r' }, false)).toEqual({
			publicTags: [['e', A], ['e', B, 'wss://r']],
			privateTags: [],
			changed: true
		});
		expect(addBookmark([['e', A]], [], { type: 'a', value: ART }, true)).toEqual({
			publicTags: [['e', A]],
			privateTags: [['a', ART]],
			changed: true
		});
	});
	it('どちらかにもうあれば変えない', () => {
		expect(addBookmark([], [['e', A]], { type: 'e', value: A }, false).changed).toBe(false);
	});
});

describe('removeBookmark', () => {
	it('公開・非公開の両方から外し、ほかのタグは残す', () => {
		expect(removeBookmark([['e', A], ['t', 'x']], [['e', A], ['e', B]], 'e', A)).toEqual({
			publicTags: [['t', 'x']],
			privateTags: [['e', B]],
			changed: true
		});
	});
	it('無ければ変えない', () => {
		expect(removeBookmark([['e', B]], [], 'e', A).changed).toBe(false);
	});
});

describe('mergeLegacyItems', () => {
	it('kind:10003 の項目のあとに、古い形式にだけある項目を legacy を付けてつなぐ', () => {
		const current = bookmarkItems([['e', A]], []);
		const legacy = bookmarkItems([['d', 'bookmark'], ['e', A], ['e', B], ['a', ART]], []);
		expect(mergeLegacyItems(current, legacy)).toEqual([
			{ type: 'e', value: A, relay: undefined, private: false },
			{ type: 'a', value: ART, relay: undefined, private: false, legacy: true },
			{ type: 'e', value: B, relay: undefined, private: false, legacy: true }
		]);
	});
});
