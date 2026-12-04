// ほかの人のカスタム絵文字を自分のリストに追加する（NIP-30・NIP-51）。リレーと署名を差し替えて、
// セットごと追加は kind:10030 に a タグを足すこと（最新版のタグと content は残す）、
// 1つだけ追加は元の絵文字セットのアドレス（NIP-30 の4つ目の値）を残すこと、を見る
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const SET = `30030:${OTHER}:blobs`;

const state = vi.hoisted(() => ({
	latest: undefined as NostrEvent | undefined,
	published: [] as { kind: number; content: string; tags: string[][]; created_at?: number }[],
	fetched: [] as unknown[]
}));

vi.mock('./client', () => ({
	fetchLatest: vi.fn(async () => state.latest),
	fetchEvents: vi.fn(async (filters: unknown) => {
		state.fetched.push(filters);
		return [];
	}),
	streamEvents: vi.fn(async () => []),
	publish: vi.fn(async (params: { kind: number; content: string; tags: string[][]; created_at?: number }) => {
		state.published.push(params);
		return { ...params, id: 'f'.repeat(64), pubkey: ME, created_at: params.created_at ?? 0, sig: '' };
	}),
	replaceableCreatedAt: (latest?: { created_at: number }) => Math.max(1000, (latest?.created_at ?? 0) + 1),
	setRelays: vi.fn(),
	writeRelays: () => [],
	subscribe: () => ({ update() {}, close() {} }),
	relayHint: () => ''
}));

vi.mock('../stores/settings.svelte', () => ({
	settings: { indexRelays: [], fallbackRelays: [], searchRelays: [] }
}));

const { addEmojiSetRef, addEmojiTo, emojiTagFor, hasEmojiSetRef, removeFromEmojiList, session } = await import('./session.svelte');

function emojiList(tags: string[][], content = '', created_at = 100): NostrEvent {
	return { id: `${created_at}`.padStart(64, '0'), pubkey: ME, created_at, kind: 10030, tags, content, sig: '' };
}

beforeEach(() => {
	state.latest = undefined;
	state.published = [];
	state.fetched = [];
	session.pubkey = ME;
	session.emojiList = undefined;
	session.myEmojiSets = [];
	session.referencedEmojiSets = [];
});

describe('emojiTagFor', () => {
	it('自分の絵文字リストに入れるときは、元の絵文字セットのアドレスを4つ目に残す', () => {
		expect(emojiTagFor({ kind: 10030 }, { shortcode: 'ok', url: 'https://x.test/ok.png', address: SET })).toEqual([
			'emoji',
			'ok',
			'https://x.test/ok.png',
			SET
		]);
		expect(emojiTagFor({ kind: 10030 }, { shortcode: 'ok', url: 'https://x.test/ok.png' })).toEqual([
			'emoji',
			'ok',
			'https://x.test/ok.png'
		]);
	});

	it('自分の絵文字セットに入れるときは付けない（そのセットの絵文字になる）。絵文字セットでないアドレスも付けない', () => {
		expect(emojiTagFor({ kind: 30030, d: 'mine' }, { shortcode: 'ok', url: 'https://x.test/ok.png', address: SET })).toEqual([
			'emoji',
			'ok',
			'https://x.test/ok.png'
		]);
		expect(
			emojiTagFor({ kind: 10030 }, { shortcode: 'ok', url: 'https://x.test/ok.png', address: `30023:${OTHER}:x` })
		).toEqual(['emoji', 'ok', 'https://x.test/ok.png']);
	});
});

describe('addEmojiSetRef', () => {
	it('最新版のタグと content を残して、末尾に a タグを足す', async () => {
		state.latest = emojiList([['emoji', 'a', 'https://x.test/a.png'], ['a', `30030:${ME}:mine`]], 'secret', 2000);
		session.emojiList = emojiList([], '', 1500);
		await addEmojiSetRef(SET, 'wss://r.example');
		expect(state.published).toHaveLength(1);
		const p = state.published[0];
		expect(p.kind).toBe(10030);
		expect(p.content).toBe('secret');
		expect(p.tags).toEqual([
			['emoji', 'a', 'https://x.test/a.png'],
			['a', `30030:${ME}:mine`],
			['a', SET, 'wss://r.example']
		]);
		// 取得した最新版より新しい created_at で保存する（端末の時計がずれていても上書きが負けないように）
		expect(p.created_at).toBe(2001);
		expect(hasEmojiSetRef(SET)).toBe(true);
	});

	it('まだ絵文字リストが無ければ新しく作る', async () => {
		await addEmojiSetRef(SET);
		expect(state.published[0].tags).toEqual([['a', SET]]);
	});

	it('もう入っていれば送らない', async () => {
		state.latest = emojiList([['a', SET]]);
		session.emojiList = state.latest;
		await expect(addEmojiSetRef(SET)).rejects.toThrow('この絵文字セットはすでに追加されています');
		expect(state.published).toHaveLength(0);
	});

	it('手元に絵文字リストがあるのに最新版を取れなければ、消してしまわないよう送らない', async () => {
		session.emojiList = emojiList([['emoji', 'a', 'https://x.test/a.png']]);
		await expect(addEmojiSetRef(SET)).rejects.toThrow('取得できませんでした');
		expect(state.published).toHaveLength(0);
	});

	it('絵文字セット（kind:30030）でないアドレスは足さない', async () => {
		await expect(addEmojiSetRef(`30023:${OTHER}:x`)).rejects.toThrow();
		expect(state.published).toHaveLength(0);
	});
});

describe('addEmojiTo（ほかの人の絵文字を1つ追加）', () => {
	it('自分の絵文字リストには、元の絵文字セットのアドレスも残して足す', async () => {
		state.latest = emojiList([['emoji', 'a', 'https://x.test/a.png']], '', 300);
		session.emojiList = state.latest;
		await addEmojiTo({ kind: 10030 }, { shortcode: 'blob', url: 'https://x.test/blob.png', address: SET });
		expect(state.published[0].tags).toEqual([
			['emoji', 'a', 'https://x.test/a.png'],
			['emoji', 'blob', 'https://x.test/blob.png', SET]
		]);
	});
});

describe('removeFromEmojiList', () => {
	const setEvent: NostrEvent = { id: '1'.repeat(64), pubkey: OTHER, created_at: 50, kind: 30030, tags: [['d', 'blobs']], content: '', sig: '' };

	it('セットは a タグだけを外す。ほかのタグと content は残し、ピッカー用に読み込んだセットも外す', async () => {
		state.latest = emojiList([['a', SET, 'wss://r.test'], ['emoji', 'ok', 'https://x.test/ok.png'], ['a', `30030:${OTHER}:cats`]], 'secret');
		session.emojiList = state.latest;
		session.referencedEmojiSets = [setEvent];
		await removeFromEmojiList({ type: 'a', address: SET });
		expect(state.published).toHaveLength(1);
		expect(state.published[0].kind).toBe(10030);
		expect(state.published[0].content).toBe('secret');
		expect(state.published[0].tags).toEqual([['emoji', 'ok', 'https://x.test/ok.png'], ['a', `30030:${OTHER}:cats`]]);
		expect(state.published[0].created_at).toBe(1000);
		expect(hasEmojiSetRef(SET)).toBe(false);
		expect(session.referencedEmojiSets).toEqual([]);
	});

	it('1つずつ足した絵文字は、そのショートコードの emoji タグだけを外す', async () => {
		state.latest = emojiList([['emoji', 'ok', 'https://x.test/ok.png'], ['emoji', 'ng', 'https://x.test/ng.png'], ['a', SET]]);
		session.emojiList = state.latest;
		await removeFromEmojiList({ type: 'emoji', shortcode: 'ok' });
		expect(state.published[0].tags).toEqual([['emoji', 'ng', 'https://x.test/ng.png'], ['a', SET]]);
	});

	it('最新版にもう無ければ送らない（ほかの端末で外した）', async () => {
		state.latest = emojiList([['emoji', 'ng', 'https://x.test/ng.png']]);
		await removeFromEmojiList({ type: 'emoji', shortcode: 'ok' });
		expect(state.published).toHaveLength(0);
		expect(session.emojiList).toBe(state.latest);
	});

	it('最新版を取れなければ、消してしまわないよう送らない', async () => {
		session.emojiList = emojiList([['a', SET]]);
		await expect(removeFromEmojiList({ type: 'a', address: SET })).rejects.toThrow();
		expect(state.published).toHaveLength(0);
	});
});
