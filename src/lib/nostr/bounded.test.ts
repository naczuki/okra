import { describe, expect, it } from 'vitest';
import { SvelteMap } from 'svelte/reactivity';
import { trimOldest } from './bounded';

describe('trimOldest', () => {
	it('上限以下なら何もしない', () => {
		const m = new Map([['a', 1], ['b', 2]]);
		trimOldest(m, 2);
		expect([...m.keys()]).toEqual(['a', 'b']);
	});

	it('超えたら先に入れたものから消し、消したキーを知らせる', () => {
		const s = new Set(['a', 'b', 'c', 'd']);
		const evicted: string[] = [];
		trimOldest(s, 2, (k) => evicted.push(k));
		expect([...s]).toEqual(['c', 'd']);
		expect(evicted).toEqual(['a', 'b']);
	});

	it('SvelteMap も同じように消せる', () => {
		const m = new SvelteMap([['a', 1], ['b', 2], ['c', 3]]);
		trimOldest(m, 1);
		expect([...m.keys()]).toEqual(['c']);
	});
});
