// プロフィールのピン留め（NIP-51 kind:10001）のタグの読み書き
import { describe, expect, it } from 'vitest';
import { addPin, pinnedIdsOf, removePin } from './pinlist';
import type { NostrEvent } from './types';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const list = (tags: string[][]): NostrEvent => ({
	id: '0'.repeat(64),
	pubkey: '1'.repeat(64),
	created_at: 1,
	kind: 10001,
	tags,
	content: '',
	sig: ''
});

describe('pinnedIdsOf', () => {
	it('e タグの ID をリストの順に返し、重なりと形の違うものは外す', () => {
		expect(pinnedIdsOf(list([['e', A], ['t', 'x'], ['e', 'zz'], ['e', B, 'wss://r'], ['e', A]]))).toEqual([A, B]);
	});
	it('リストが無ければ空', () => {
		expect(pinnedIdsOf(undefined)).toEqual([]);
	});
});

describe('addPin', () => {
	it('末尾に足し、ほかのタグは残す', () => {
		expect(addPin([['e', A], ['client', 'x']], B, 'wss://r')).toEqual({
			tags: [['e', A], ['client', 'x'], ['e', B, 'wss://r']],
			changed: true
		});
	});
	it('もうあれば変えない', () => {
		const tags = [['e', A]];
		expect(addPin(tags, A)).toEqual({ tags, changed: false });
	});
});

describe('removePin', () => {
	it('同じ ID の e タグを全部外し、ほかは残す', () => {
		expect(removePin([['e', A], ['e', B], ['a', 'x'], ['e', A, 'wss://r']], A)).toEqual({
			tags: [['e', B], ['a', 'x']],
			changed: true
		});
	});
	it('無ければ変えない', () => {
		expect(removePin([['e', C]], A).changed).toBe(false);
	});
});
