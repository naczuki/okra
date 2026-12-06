// ピッカーの上の「最近使った絵文字」：新しい順・見た目が同じものは1つ・上限・保存したものの読み直し
import { describe, expect, it, vi } from 'vitest';

vi.mock('../nostr/client', () => ({
	fetchEvents: vi.fn(async () => []),
	fetchEventsWithStats: vi.fn(async () => ({ events: [], stats: new Map() })),
	publish: vi.fn(),
	relayHint: () => '',
	seenRelays: () => [],
	subscribe: () => ({ update() {}, close() {} })
}));

const { addRecent, parseRecent, INITIAL_RECENT, RECENT_MAX } = await import('./recentReactions.svelte');

const URL_A = 'https://example.com/a.png';

describe('addRecent', () => {
	it('使ったものを先頭に入れ、前にあった同じものは外す', () => {
		const list = [{ content: '🎉' }, { content: '👀' }, { content: '🙏' }];
		expect(addRecent(list, { content: '👀' })).toEqual([{ content: '👀' }, { content: '🎉' }, { content: '🙏' }]);
	});

	it('見た目が同じもの（「+」と「⭐」、異体字セレクタだけ違うもの）は1つにまとめる', () => {
		expect(addRecent([{ content: '+' }, { content: '❤' }], { content: '⭐' })).toEqual([
			{ content: '⭐' },
			{ content: '❤' }
		]);
		expect(addRecent([{ content: '❤' }], { content: '❤️' })).toEqual([{ content: '❤️' }]);
	});

	it('カスタム絵文字は画像の URL が同じなら同じ（名前が違っても）', () => {
		const old = { content: ':a:', emoji: { shortcode: 'a', url: URL_A } };
		const next = addRecent([old, { content: '🎉' }], {
			content: ':b:',
			emoji: { shortcode: 'b', url: URL_A, address: '30030:x:set' }
		});
		expect(next).toEqual([
			{ content: ':b:', emoji: { shortcode: 'b', url: URL_A, address: '30030:x:set' } },
			{ content: '🎉' }
		]);
	});

	it('上限を超えた古いものは捨てる', () => {
		let list: { content: string }[] = [];
		for (let i = 0; i < RECENT_MAX + 3; i++) list = addRecent(list, { content: `r${i}` });
		expect(list).toHaveLength(RECENT_MAX);
		expect(list[0]).toEqual({ content: `r${RECENT_MAX + 2}` });
	});
});

describe('parseRecent', () => {
	it('まだ保存していなければ前の固定の並び', () => {
		expect(parseRecent({})).toBe(INITIAL_RECENT);
		expect(parseRecent(null)).toBe(INITIAL_RECENT);
	});

	it('保存したものを読み、形の合わないものは捨てる', () => {
		const ok = { content: ':a:', emoji: { shortcode: 'a', url: URL_A } };
		expect(
			parseRecent({
				version: 1,
				items: [{ content: '🎉' }, ok, { content: '' }, { content: ':x:', emoji: { shortcode: 'x', url: 'javascript:1' } }, 3]
			})
		).toEqual([{ content: '🎉' }, ok]);
	});

	it('見た目が同じものが重なって保存されていたら、前の方だけ残す', () => {
		expect(parseRecent({ items: [{ content: '❤️' }, { content: '👀' }, { content: '❤' }] })).toEqual([
			{ content: '❤️' },
			{ content: '👀' }
		]);
	});
});
