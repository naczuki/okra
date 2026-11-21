import { describe, expect, it } from 'vitest';
import { classify } from './notifications';
import { commentInfo } from './tags';
import { isDeleted, registerDeletion, clearDeletions } from './deletions.svelte';
import { Feed } from './feed.svelte';
import type { NostrEvent } from './types';

const ME = '1'.repeat(64);
const YOU = '2'.repeat(64);
const ARTICLE = `30023:${ME}:slug`;
let n = 0;

function ev(kind: number, tags: string[][] = [], pubkey = YOU, created_at = 100): NostrEvent {
	n++;
	return { id: n.toString(16).padStart(64, '0'), pubkey, created_at, kind, tags, content: '', sig: '' };
}

describe('NIP-22 コメント（kind:1111）', () => {
	const top = ev(1111, [
		['A', ARTICLE, '', ''],
		['K', '30023'],
		['P', ME],
		['a', ARTICLE],
		['e', 'a'.repeat(64)],
		['k', '30023'],
		['p', ME]
	]);

	it('大文字はスレッドの元、小文字は直接の返信先', () => {
		expect(commentInfo(top)).toMatchObject({
			rootAddress: ARTICLE,
			rootKind: '30023',
			rootPubkey: ME,
			parentAddress: ARTICLE,
			parentId: 'a'.repeat(64),
			parentKind: '30023',
			parentPubkey: ME
		});
	});

	it('自分の記事へのコメントはリプライの通知', () => {
		expect(classify(top, ME)).toMatchObject({ type: 'reply', actor: YOU });
	});

	it('スレッドの元（P）だけが自分でもリプライの通知', () => {
		const reply = ev(1111, [
			['A', ARTICLE],
			['K', '30023'],
			['P', ME],
			['e', 'b'.repeat(64), '', YOU],
			['k', '1111'],
			['p', YOU]
		]);
		expect(classify(reply, ME)).toMatchObject({ type: 'reply', targetId: 'b'.repeat(64) });
	});
});

describe('NIP-09 削除要求', () => {
	it('削除要求の作者と同じ作者のイベントだけ消えたとみなす', () => {
		clearDeletions();
		const mine = ev(1, [], ME);
		const yours = ev(1, [], YOU);
		registerDeletion(ev(5, [['e', mine.id], ['e', yours.id]], ME));
		expect(isDeleted(mine)).toBe(true);
		// 他人のイベントは、自分が削除要求を出しても消えない
		expect(isDeleted(yours)).toBe(false);
	});

	it('a タグは削除要求の時刻までの版が対象', () => {
		clearDeletions();
		registerDeletion(ev(5, [['a', ARTICLE]], ME, 200));
		const old = ev(30023, [['d', 'slug']], ME, 150);
		const newer = ev(30023, [['d', 'slug']], ME, 250);
		expect(isDeleted(old)).toBe(true);
		expect(isDeleted(newer)).toBe(false);
	});
});

describe('Feed の件数の上限', () => {
	const note = (t: number) => ev(1, [], YOU, t);

	it('新着で上限を超えたら古い方を外す', () => {
		const feed = new Feed(() => null, { maxItems: 3 });
		feed.addMany([note(1), note(2), note(3)]);
		feed.add(note(4));
		expect(feed.items.map((e) => e.created_at)).toEqual([4, 3, 2]);
		expect(feed.trimmedNewer).toBe(false);
	});

	it('古い方を読んで上限を超えたら新しい方を外し、そのあとの新着は差し込まない', () => {
		const feed = new Feed(() => null, { maxItems: 3 });
		feed.addMany([note(10), note(9), note(8)]);
		feed.addMany([note(7), note(6)], 'older');
		expect(feed.items.map((e) => e.created_at)).toEqual([8, 7, 6]);
		expect(feed.trimmedNewer).toBe(true);
		feed.add(note(11));
		expect(feed.items.map((e) => e.created_at)).toEqual([8, 7, 6]);
	});
});

describe('Feed：一番上を見ていない間の新着', () => {
	const note = (t: number) => ev(1, [], YOU, t);
	const times = (feed: Feed) => feed.items.map((e) => e.created_at);

	it('一番上を見ていない間は差し込まずに取っておき、戻ったら入れる', () => {
		const feed = new Feed(() => null);
		feed.addMany([note(3), note(2), note(1)]);
		const view = {};
		feed.hold(view, true);
		feed.add(note(4));
		feed.add(note(5));
		expect(times(feed)).toEqual([3, 2, 1]);
		feed.hold(view, false);
		expect(times(feed)).toEqual([5, 4, 3, 2, 1]);
	});

	it('取っておいている間は上限を超えず、見ている古い方が外れない', () => {
		const feed = new Feed(() => null, { maxItems: 3 });
		feed.addMany([note(3), note(2), note(1)]);
		const view = {};
		feed.hold(view, true);
		feed.add(note(4));
		expect(times(feed)).toEqual([3, 2, 1]);
		// 一番上に戻ったら入れて、上限を超えた古い方を外す
		feed.hold(view, false);
		expect(times(feed)).toEqual([4, 3, 2]);
	});

	it('出している画面が全部一番上に戻るまで取っておく', () => {
		const feed = new Feed(() => null);
		feed.addMany([note(1)]);
		const a = {};
		const b = {};
		feed.hold(a, true);
		feed.hold(b, true);
		feed.add(note(2));
		feed.hold(a, false);
		expect(times(feed)).toEqual([1]);
		feed.hold(b, false);
		expect(times(feed)).toEqual([2, 1]);
	});

	it('取っておいている間に読み直したら、それまでに取っておいた分は捨てる', () => {
		const feed = new Feed(() => null);
		feed.addMany([note(1)]);
		const view = {};
		feed.hold(view, true);
		feed.add(note(2));
		feed.stop();
		feed.addMany([note(5), note(4)]);
		feed.add(note(6));
		feed.hold(view, false);
		expect(times(feed)).toEqual([6, 5, 4]);
	});

	it('一番上を見ていない画面が無ければ、すぐに差し込む', () => {
		const feed = new Feed(() => null);
		feed.addMany([note(1)]);
		const view = {};
		feed.hold(view, false);
		feed.add(note(2));
		expect(times(feed)).toEqual([2, 1]);
	});
});
