// 削除要求（kind:5）の送り先。自分の書き込みリレーだけでなく、消す投稿を受け取ったリレーと、
// 宛先（p タグ）の人の読み込みリレーにも送る（リプライやチャンネルの投稿の削除が相手側に残らないように）
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const ME = 'a'.repeat(64);
const YOU = 'b'.repeat(64);

const mocks = vi.hoisted(() => ({
	seen: new Map<string, string[]>(),
	inbox: vi.fn(async (_pubkeys: string[]) => [] as string[]),
	publish: vi.fn(async (params: { kind: number; tags: string[][] }, _opts?: unknown) => ({
		id: 'f'.repeat(64),
		pubkey: 'a'.repeat(64),
		created_at: 1,
		content: '',
		sig: '',
		...params
	}))
}));

vi.mock('./client', () => ({
	publish: mocks.publish,
	relayHint: (id: string) => mocks.seen.get(id)?.[0] ?? '',
	seenRelays: (id: string) => [...(mocks.seen.get(id) ?? [])],
	subscribe: () => ({ update() {}, close() {} })
}));
vi.mock('./cache.svelte', () => ({ inboxRelays: mocks.inbox }));
vi.mock('../stores/auth.svelte', () => ({ auth: { pubkey: 'a'.repeat(64) } }));

const { deleteEvents, clearDeletions } = await import('./deletions.svelte');

function note(id: string, tags: string[][] = []): NostrEvent {
	return { id: id.repeat(64), pubkey: ME, created_at: 1, kind: 1, tags, content: '', sig: '' };
}

beforeEach(() => {
	mocks.seen.clear();
	mocks.inbox.mockReset();
	mocks.inbox.mockResolvedValue([]);
	mocks.publish.mockClear();
	clearDeletions();
});

describe('削除要求の送り先', () => {
	it('消す投稿を受け取ったリレーにも送る（書き込みリレーはそのまま）', async () => {
		const target = note('1');
		mocks.seen.set(target.id, ['wss://mine.example', 'wss://channel.example']);
		await deleteEvents([target]);
		const [, opts] = mocks.publish.mock.calls[0];
		expect(opts).toEqual({ relays: ['wss://mine.example', 'wss://channel.example'] });
	});

	it('リプライの宛先の読み込みリレーにも送る。自分あての p タグは調べない', async () => {
		mocks.inbox.mockResolvedValue(['wss://inbox.example']);
		const target = note('2', [
			['e', '9'.repeat(64)],
			['p', YOU],
			['p', ME]
		]);
		mocks.seen.set(target.id, ['wss://mine.example']);
		await deleteEvents([target]);
		expect(mocks.inbox).toHaveBeenCalledWith([YOU]);
		const [, opts] = mocks.publish.mock.calls[0];
		expect(opts).toEqual({ relays: ['wss://mine.example', 'wss://inbox.example'] });
	});

	it('宛先のリレーが調べられなくても、削除は送る', async () => {
		mocks.inbox.mockRejectedValue(new Error('timeout'));
		const target = note('3', [['p', YOU]]);
		await deleteEvents([target]);
		expect(mocks.publish).toHaveBeenCalledTimes(1);
		const [params, opts] = mocks.publish.mock.calls[0];
		expect(params.kind).toBe(5);
		expect(opts).toEqual({ relays: [] });
	});

	it('同じリレーは1回だけ', async () => {
		mocks.inbox.mockResolvedValue(['wss://a.example']);
		const a = note('4', [['p', YOU]]);
		const b = note('5');
		mocks.seen.set(a.id, ['wss://a.example']);
		mocks.seen.set(b.id, ['wss://a.example', 'wss://b.example']);
		await deleteEvents([a, b]);
		const [, opts] = mocks.publish.mock.calls[0];
		expect(opts).toEqual({ relays: ['wss://a.example', 'wss://b.example'] });
	});
});
