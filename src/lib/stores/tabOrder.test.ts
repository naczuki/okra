import { describe, expect, it } from 'vitest';
import { moveKey, orderTabs } from './tabOrder';

const tabs = (...keys: string[]) => keys.map((key) => ({ key }));
const keys = (list: { key: string }[]) => list.map((t) => t.key);

describe('タブの並び', () => {
	const all = tabs('home', 'notifications', 'channel:a', 'channels', 'global', 'list');

	it('並べ替えていなければ、もとの並び', () => {
		expect(keys(orderTabs(all, undefined))).toEqual(keys(all));
		expect(keys(orderTabs(all, []))).toEqual(keys(all));
	});

	it('保存した並びに従う', () => {
		const order = ['global', 'home', 'notifications', 'channel:a', 'channels', 'list'];
		expect(keys(orderTabs(all, order))).toEqual(order);
	});

	it('あとから足したタブは、もとの並びで直前にあるタブの後ろに入る', () => {
		const order = ['global', 'home', 'notifications', 'channel:a', 'channels', 'list'];
		const more = tabs('home', 'notifications', 'channel:a', 'channel:b', 'channels', 'global', 'list');
		expect(keys(orderTabs(more, order))).toEqual([
			'global',
			'home',
			'notifications',
			'channel:a',
			'channel:b',
			'channels',
			'list'
		]);
	});

	it('無くなったタブ（ピン留めを外したチャンネル）は飛ばす', () => {
		const order = ['list', 'channel:x', 'home', 'notifications', 'channels', 'global'];
		const now = tabs('home', 'notifications', 'channels', 'global', 'list');
		expect(keys(orderTabs(now, order))).toEqual(['list', 'home', 'notifications', 'channels', 'global']);
	});

	it('先頭のタブが保存した並びに無ければ、先頭に入る', () => {
		expect(keys(orderTabs(tabs('home', 'global'), ['global']))).toEqual(['home', 'global']);
	});

	it('動かす', () => {
		expect(moveKey(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
		expect(moveKey(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
		expect(moveKey(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
	});
});
