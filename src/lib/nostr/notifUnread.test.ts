// 通知タブの新着の点：見た記録（端末に保存）・ホームで見たもの・はじめて使うとき
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NostrEvent } from './types';

const feed = vi.hoisted(() => ({ items: [] as NostrEvent[], pendingNew: [] as NostrEvent[] }));
vi.mock('./feeds.svelte', () => ({ notificationFeed: feed }));
vi.mock('./mutes.svelte', () => ({ isMuted: (e: NostrEvent) => e.content === 'muted' }));
vi.mock('./notificationScope.svelte', () => ({ notificationInScope: (e: NostrEvent) => e.content !== 'out' }));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v)
});

const { hasUnreadNotifications, markAllNotificationsSeen, markNotificationsSeen, useNotifAccount } = await import(
	'./notifUnread.svelte'
);

const ME = 'a'.repeat(64);
const now = () => Math.floor(Date.now() / 1000);
let n = 0;
function ev(created_at: number, content = ''): NostrEvent {
	return { id: String(++n).padStart(64, '0'), pubkey: 'b'.repeat(64), created_at, kind: 7, tags: [['p', ME]], content, sig: '' };
}

beforeEach(() => {
	store.clear();
	feed.items = [];
	feed.pendingNew = [];
	useNotifAccount(null);
});

describe('通知の新着の点', () => {
	it('はじめて使うときは、それまでの通知を見たことにする', () => {
		feed.items = [ev(now() - 60)];
		useNotifAccount(ME);
		expect(hasUnreadNotifications()).toBe(false);
		expect(JSON.parse(store.get(`okra.notifSeen.v1:${ME}`)!).at).toBeGreaterThan(0);
	});

	it('見た時刻より新しい通知があれば点を出す。取っておいている新着も数える', () => {
		store.set(`okra.notifSeen.v1:${ME}`, JSON.stringify({ at: now() - 100 }));
		useNotifAccount(ME);
		feed.items = [ev(now() - 200)];
		expect(hasUnreadNotifications()).toBe(false);
		feed.pendingNew = [ev(now() - 10)];
		expect(hasUnreadNotifications()).toBe(true);
	});

	it('範囲の外とミュートしたものでは点を出さない', () => {
		store.set(`okra.notifSeen.v1:${ME}`, JSON.stringify({ at: now() - 100 }));
		useNotifAccount(ME);
		feed.items = [ev(now() - 10, 'out'), ev(now() - 10, 'muted')];
		expect(hasUnreadNotifications()).toBe(false);
	});

	it('ホームで見た通知は数えない。ほかの新しい通知は残る', () => {
		store.set(`okra.notifSeen.v1:${ME}`, JSON.stringify({ at: now() - 100 }));
		useNotifAccount(ME);
		const seen = ev(now() - 5);
		const other = ev(now() - 50);
		feed.items = [seen, other];
		markNotificationsSeen([seen]);
		expect(hasUnreadNotifications()).toBe(true);
		markNotificationsSeen([other]);
		expect(hasUnreadNotifications()).toBe(false);
	});

	it('通知タブで見たら消え、端末に覚える', () => {
		store.set(`okra.notifSeen.v1:${ME}`, JSON.stringify({ at: now() - 100 }));
		useNotifAccount(ME);
		feed.items = [ev(now() - 10)];
		markAllNotificationsSeen();
		expect(hasUnreadNotifications()).toBe(false);
		expect(JSON.parse(store.get(`okra.notifSeen.v1:${ME}`)!).at).toBeGreaterThanOrEqual(now() - 1);
	});
});
