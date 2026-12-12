import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { buildPost, channelRelaysOf, PostBuildError, type ComposerOutput } from './post';
import type { NostrEvent } from './types';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const ME = 'f'.repeat(64);
const ID1 = '1'.repeat(64);
const ID2 = '2'.repeat(64);
const ID3 = '3'.repeat(64);

function ev(id: string, pubkey: string, kind: number, tags: string[][] = [], content = ''): NostrEvent {
	return { id, pubkey, created_at: 0, kind, tags, content, sig: '' };
}

function out(
	content: string,
	context: Partial<ComposerOutput['context']> = {},
	tags: string[][] = []
): ComposerOutput {
	return { content, tags, context: { reply: null, quotes: [], channel: null, ...context } };
}

describe('buildPost', () => {
	it('ふつうの投稿は kind:1。eHagaki のタグ（ハッシュタグ・CW・絵文字・imeta）はそのまま使う', () => {
		const tags = [
			['t', 'nostr'],
			['content-warning', 'ネタバレ'],
			['emoji', 'wave', 'https://x.test/w.png'],
			['imeta', 'url https://x.test/a.webp', 'm image/webp']
		];
		expect(buildPost(out('こんにちは #nostr', {}, tags))).toEqual({ kind: 1, content: 'こんにちは #nostr', tags });
	});

	it('参照を表すタグ（e・p・q・client など）は eHagaki から来ても使わない', () => {
		const p = buildPost(out('a', {}, [['p', A], ['client', 'eHagaki'], ['t', 'x']]));
		expect(p.tags).toEqual([['t', 'x']]);
	});

	it('本文が空なら送らない', () => {
		expect(() => buildPost(out('  \n'))).toThrow(PostBuildError);
	});

	it('スレッドの最初の投稿への返信：root の e タグ（作者付き）と、返信先の作者の p タグ', () => {
		const target = ev(ID1, A, 1);
		const p = buildPost(out('返信', { reply: { eventId: ID1, relayHints: ['wss://r.test'], authorPubkey: A } }), {
			replyTarget: target
		});
		expect(p.kind).toBe(1);
		expect(p.tags).toEqual([
			['e', ID1, 'wss://r.test', 'root', A],
			['p', A]
		]);
	});

	it('返信への返信：スレッドの最初の投稿を root、返信先を reply にする。p は返信先の作者だけ', () => {
		const target = ev(ID2, B, 1, [
			['e', ID1, 'wss://root.test', 'root', A],
			['p', A],
			['p', C]
		]);
		const p = buildPost(out('返信', { reply: { eventId: ID2, relayHints: [], authorPubkey: B } }), {
			replyTarget: target
		});
		expect(p.tags).toEqual([
			['e', ID1, 'wss://root.test', 'root', A],
			['e', ID2, '', 'reply', B],
			['p', B]
		]);
	});

	it('マーカーの無い古い形の返信にも返信できる（最初の e を root にする）', () => {
		const target = ev(ID2, B, 1, [['e', ID1]]);
		const p = buildPost(out('返信', { reply: { eventId: ID2, relayHints: [] } }), { replyTarget: target });
		expect(p.tags.slice(0, 2)).toEqual([
			['e', ID1, '', 'root'],
			['e', ID2, '', 'reply', B]
		]);
	});

	it('返信先が手元に無いとき・違う投稿のときは送らない', () => {
		const reply = { eventId: ID1, relayHints: [], authorPubkey: A };
		expect(() => buildPost(out('a', { reply }))).toThrow('リプライ先の投稿が見つかりませんでした');
		expect(() => buildPost(out('a', { reply }), { replyTarget: ev(ID2, A, 1) })).toThrow(PostBuildError);
		expect(() => buildPost(out('a', { reply }), { replyTarget: ev(ID1, B, 1) })).toThrow(PostBuildError);
	});

	it('リアクション（kind:7）への返信は NIP-22 の kind:1111', () => {
		const target = ev(ID1, A, 7);
		const p = buildPost(out('返信', { reply: { eventId: ID1, relayHints: ['wss://r.test'], authorPubkey: A } }), {
			replyTarget: target
		});
		expect(p.kind).toBe(1111);
		expect(p.tags).toEqual([
			['E', ID1, 'wss://r.test', A],
			['K', '7'],
			['P', A],
			['e', ID1, 'wss://r.test', A],
			['k', '7'],
			['p', A]
		]);
	});

	it('投票（kind:1068）への返信は、投票をスレッドの元にした NIP-22 の kind:1111', () => {
		const p = buildPost(out('コメント', { reply: { eventId: ID1, relayHints: [], authorPubkey: A } }), {
			replyTarget: ev(ID1, A, 1068)
		});
		expect(p.kind).toBe(1111);
		expect(p.tags).toEqual([
			['E', ID1, '', A],
			['K', '1068'],
			['P', A],
			['e', ID1, '', A],
			['k', '1068'],
			['p', A]
		]);
	});

	it('コメント（kind:1111）への返信は、スレッドの元のタグを引き継いだ kind:1111', () => {
		const target = ev(ID2, B, 1111, [
			['A', `30023:${A}:article`, 'wss://a.test'],
			['K', '30023'],
			['P', A],
			['a', `30023:${A}:article`],
			['k', '30023'],
			['p', A]
		]);
		const p = buildPost(out('返信', { reply: { eventId: ID2, relayHints: [], authorPubkey: B } }), {
			replyTarget: target
		});
		expect(p.kind).toBe(1111);
		expect(p.tags).toEqual([
			['A', `30023:${A}:article`, 'wss://a.test'],
			['K', '30023'],
			['P', A],
			['e', ID2, '', B],
			['k', '1111'],
			['p', B]
		]);
	});

	it('スレッドの元が分からないコメントや、ほかの kind には返信しない', () => {
		const reply = { eventId: ID1, relayHints: [] };
		expect(() => buildPost(out('a', { reply }), { replyTarget: ev(ID1, A, 1111, [['e', ID2]]) })).toThrow(
			PostBuildError
		);
		expect(() => buildPost(out('a', { reply }), { replyTarget: ev(ID1, A, 30023) })).toThrow('kind:30023');
	});

	it('チャンネルへの書き込みは kind:42。チャンネルの root の e タグを先頭に付ける', () => {
		const channel = { eventId: ID3, relayHints: ['wss://hint.test'], channelRelays: ['wss://ch.test'] };
		const p = buildPost(out('こんにちは', { channel }, [['t', 'x']]));
		expect(p).toEqual({
			kind: 42,
			content: 'こんにちは',
			tags: [
				['e', ID3, 'wss://ch.test', 'root'],
				['t', 'x']
			]
		});
		expect(channelRelaysOf(out('a', { channel }))).toEqual(['wss://ch.test', 'wss://hint.test']);
	});

	it('チャンネルの中での返信は、root の次に reply の e タグと作者の p タグ（返信先が手元に無くてもよい）', () => {
		const channel = { eventId: ID3, relayHints: [] };
		const p = buildPost(out('返信', { channel, reply: { eventId: ID1, relayHints: ['wss://r.test'], authorPubkey: A } }));
		expect(p.kind).toBe(42);
		expect(p.tags).toEqual([
			['e', ID3, '', 'root'],
			['e', ID1, 'wss://r.test', 'reply', A],
			['p', A]
		]);
	});

	it('引用は q タグ（作者の p タグは付けない）。本文に無ければ末尾に nostr:nevent… を足す', () => {
		const q = { eventId: ID1, relayHints: ['wss://r.test'], authorPubkey: A };
		const p = buildPost(out('これ見て', { quotes: [q] }));
		const uri = `nostr:${nip19.neventEncode({ id: ID1, relays: ['wss://r.test'], author: A })}`;
		expect(p.content).toBe(`これ見て\n${uri}`);
		expect(p.tags).toEqual([['q', ID1, 'wss://r.test', A]]);
	});

	it('本文に引用の nevent が書いてあれば足さない。本文中の nevent・note も q タグにする（重ねない）', () => {
		const uri = `nostr:${nip19.neventEncode({ id: ID1, relays: ['wss://r.test'], author: A })}`;
		const note = `nostr:${nip19.noteEncode(ID2)}`;
		const p = buildPost(out(`前 ${uri} 後 ${note}`, { quotes: [{ eventId: ID1, relayHints: [], authorPubkey: A }] }));
		expect(p.content).toBe(`前 ${uri} 後 ${note}`);
		expect(p.tags).toEqual([
			['q', ID1, '', A],
			['q', ID2, '']
		]);
	});

	it('naddr の引用は q タグにアドレス（kind:公開鍵:d）を書き、作者は付けない。本文に無ければ末尾に nostr:naddr… を足す', () => {
		const address = { kind: 30023, pubkey: A, identifier: 'okra' };
		const p = buildPost(out('これ読んで', { quotes: [{ eventId: '', relayHints: ['wss://r.test'], address }] }));
		const uri = `nostr:${nip19.naddrEncode({ ...address, relays: ['wss://r.test'] })}`;
		expect(p.content).toBe(`これ読んで\n${uri}`);
		expect(p.tags).toEqual([['q', `30023:${A}:okra`, 'wss://r.test']]);
	});

	it('本文中の naddr も q タグにする。引用欄と同じものは足さない・重ねない', () => {
		const address = { kind: 30030, pubkey: B, identifier: 'veg' };
		const uri = `nostr:${nip19.naddrEncode({ ...address, relays: ['wss://r.test'] })}`;
		const p = buildPost(out(`前 ${uri} 後`, { quotes: [{ eventId: '', relayHints: [], address }] }));
		expect(p.content).toBe(`前 ${uri} 後`);
		expect(p.tags).toEqual([['q', `30030:${B}:veg`, '']]);
	});

	it('引用だけで本文が無くても、nevent を足したので送れる', () => {
		const p = buildPost(out('', { quotes: [{ eventId: ID1, relayHints: [] }] }));
		expect(p.content.startsWith('nostr:nevent1')).toBe(true);
	});

	it('本文のメンション（nostr:npub… / nostr:nprofile…）の人に p タグ。返信先の作者と重ねない', () => {
		const target = ev(ID1, A, 1);
		const content = `@ nostr:${nip19.npubEncode(B)} と nostr:${nip19.nprofileEncode({ pubkey: C, relays: ['wss://r.test'] })} と nostr:${nip19.npubEncode(A)}`;
		const p = buildPost(out(content, { reply: { eventId: ID1, relayHints: [], authorPubkey: A } }), { replyTarget: target });
		expect(p.tags.filter((t) => t[0] === 'p')).toEqual([['p', A], ['p', B], ['p', C]]);
	});

	it('自分への返信でも p タグは付ける（ほかのクライアントと同じ）', () => {
		const p = buildPost(out('a', { reply: { eventId: ID1, relayHints: [], authorPubkey: ME } }), {
			replyTarget: ev(ID1, ME, 1)
		});
		expect(p.tags).toContainEqual(['p', ME]);
	});
});
