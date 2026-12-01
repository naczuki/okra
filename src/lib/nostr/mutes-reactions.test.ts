import { describe, expect, it } from 'vitest';
import {
	addMuteItem,
	isMutedBy,
	isNip04Ciphertext,
	muteItemsOf,
	parsePrivateTags,
	removeMuteItem,
	threadRootOf
} from './mutelist';
import { groupReactions, reactionGroupKey, sameReaction } from './reactions.svelte';
import type { NostrEvent } from './types';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const ROOT = '1'.repeat(64);
const PARENT = '2'.repeat(64);

function ev(partial: Partial<NostrEvent>): NostrEvent {
	return {
		id: '9'.repeat(64),
		pubkey: A,
		created_at: 0,
		kind: 1,
		tags: [],
		content: '',
		sig: '',
		...partial
	};
}

describe('ミュートリスト（NIP-51 kind:10000）', () => {
	it('p・e・t・word を取り出し、ほかの項目や壊れたものは無視する', () => {
		expect(
			muteItemsOf([
				['p', A],
				['e', ROOT],
				['t', 'nostr'],
				['t', '#Nostr'],
				['word', ' SPAM '],
				['word', ''],
				['emoji', 'x'],
				['p', 'xyz'],
				['p', A]
			])
		).toEqual({ pubkeys: [A], threads: [ROOT], hashtags: ['nostr'], words: ['spam'] });
	});

	it('ハッシュタグ・単語の追加と解除は、# や大文字・小文字の違いを同じものとみなす', () => {
		expect(addMuteItem([['t', 'Nostr']], [], 't', '#nostr').changed).toBe(false);
		expect(addMuteItem([], [], 'word', '  ').changed).toBe(false);
		expect(addMuteItem([], [], 'word', 'Spam').privateTags).toEqual([['word', 'spam']]);
		expect(addMuteItem([], [], 't', '#ネタバレ').privateTags).toEqual([['t', 'ネタバレ']]);
		const r = removeMuteItem([['word', 'SPAM'], ['t', 'x']], [['word', 'spam']], 'word', 'Spam');
		expect(r).toEqual({ publicTags: [['t', 'x']], privateTags: [], changed: true });
	});

	it('NIP-04 の暗号文は ?iv= で見分ける', () => {
		expect(isNip04Ciphertext('abc?iv=def')).toBe(true);
		expect(isNip04Ciphertext('AgAAAAAA')).toBe(false);
	});

	it('非公開の項目はタグの形のものだけ読む', () => {
		expect(parsePrivateTags('[["p","x"],["t"],[1],"s",[]]')).toEqual([['p', 'x'], ['t']]);
		expect(() => parsePrivateTags('{"p":1}')).toThrow();
	});

	it('追加は非公開の末尾。公開・非公開のどちらかにあれば何もしない', () => {
		const pub = [['p', A], ['t', 'x']];
		const priv = [['word', 'spam']];
		const added = addMuteItem(pub, priv, 'p', B);
		expect(added.changed).toBe(true);
		expect(added.publicTags).toBe(pub);
		expect(added.privateTags).toEqual([['word', 'spam'], ['p', B]]);
		expect(addMuteItem(pub, priv, 'p', A).changed).toBe(false);
		expect(addMuteItem(pub, [['e', ROOT]], 'e', ROOT).changed).toBe(false);
	});

	it('解除は公開・非公開の両方から外し、ほかの項目は残す', () => {
		const r = removeMuteItem([['p', A], ['t', 'x']], [['p', A], ['e', ROOT]], 'p', A);
		expect(r).toEqual({ publicTags: [['t', 'x']], privateTags: [['e', ROOT]], changed: true });
		expect(removeMuteItem([['t', 'x']], [], 'p', A).changed).toBe(false);
	});

	it('スレッドの ID は最初の投稿（返信でなければその投稿）', () => {
		expect(threadRootOf(ev({ id: C }))).toBe(C);
		expect(threadRootOf(ev({ tags: [['e', ROOT, '', 'root'], ['e', PARENT, '', 'reply']] }))).toBe(ROOT);
		expect(threadRootOf(ev({ kind: 1111, tags: [['E', ROOT], ['e', PARENT]] }))).toBe(ROOT);
	});

	describe('ハッシュタグ・単語', () => {
		const m = { pubkeys: new Set<string>(), threads: new Set<string>(), hashtags: new Set(['nostr']), words: new Set(['ネタバレ', 'spam']) };
		it('ハッシュタグが付いた投稿を隠す（大文字・小文字は区別しない）', () => {
			expect(isMutedBy(ev({ tags: [['t', 'Nostr']] }), m)).toBe(true);
			expect(isMutedBy(ev({ tags: [['t', 'other']] }), m)).toBe(false);
		});
		it('本文に単語を含む投稿を隠す', () => {
			expect(isMutedBy(ev({ content: '映画のネタバレあり' }), m)).toBe(true);
			expect(isMutedBy(ev({ content: 'This is SPAM' }), m)).toBe(true);
			expect(isMutedBy(ev({ content: 'こんにちは' }), m)).toBe(false);
			expect(isMutedBy(ev({ kind: 1111, content: 'spam' }), m)).toBe(true);
		});
		it('記事はタイトルと要約も見る', () => {
			expect(isMutedBy(ev({ kind: 30023, tags: [['title', '最終回のネタバレ']] }), m)).toBe(true);
		});
		it('カスタム絵文字のショートコード・URL も見る（リアクションも）', () => {
			const e = { hashtags: new Set<string>(), words: new Set(['kusa']), pubkeys: new Set<string>(), threads: new Set<string>() };
			expect(isMutedBy(ev({ kind: 7, content: ':kusa:', tags: [['emoji', 'kusa', 'https://x/a.png']] }), e)).toBe(true);
			const u = { ...e, words: new Set(['https://x/a.png']) };
			expect(isMutedBy(ev({ kind: 7, content: ':w:', tags: [['emoji', 'w', 'https://x/a.png']] }), u)).toBe(true);
			expect(isMutedBy(ev({ kind: 7, content: '+' }), e)).toBe(false);
			expect(isMutedBy(ev({ kind: 1, content: ':ok:', tags: [['emoji', 'ok', 'https://x/b.png'], ['p', 'kusa']] }), e)).toBe(false);
		});
		it('リポストは元の投稿の本文・タグで判断する', () => {
			const inner = ev({ id: C, pubkey: B, content: 'ネタバレ注意' });
			expect(isMutedBy(ev({ kind: 6, tags: [['e', C]], content: JSON.stringify(inner) }), m)).toBe(true);
			const tagged = ev({ id: C, pubkey: B, tags: [['t', 'nostr']] });
			expect(isMutedBy(ev({ kind: 6, tags: [['e', C]], content: JSON.stringify(tagged) }), m)).toBe(true);
			expect(isMutedBy(ev({ kind: 6, tags: [['e', C]], content: JSON.stringify(ev({ id: C })) }), m)).toBe(false);
		});
	});

	describe('isMutedBy', () => {
		const m = { pubkeys: new Set([B]), threads: new Set([ROOT]) };
		it('ミュートしたユーザーの投稿・リアクション', () => {
			expect(isMutedBy(ev({ pubkey: B }), m)).toBe(true);
			expect(isMutedBy(ev({ pubkey: B, kind: 7, tags: [['e', C]] }), m)).toBe(true);
			expect(isMutedBy(ev({ pubkey: A }), m)).toBe(false);
		});
		it('except の人はユーザーのミュートを無視する', () => {
			expect(isMutedBy(ev({ pubkey: B }), m, B)).toBe(false);
		});
		it('ミュートしたスレッドの元の投稿・返信・コメント・そこへのリアクション', () => {
			expect(isMutedBy(ev({ id: ROOT }), m)).toBe(true);
			expect(isMutedBy(ev({ tags: [['e', ROOT, '', 'root'], ['e', PARENT, '', 'reply']] }), m)).toBe(true);
			expect(isMutedBy(ev({ kind: 1111, tags: [['E', ROOT], ['e', PARENT]] }), m)).toBe(true);
			expect(isMutedBy(ev({ kind: 7, tags: [['e', ROOT]] }), m)).toBe(true);
		});
		it('リポストは元の投稿の作者とスレッドも見る', () => {
			expect(isMutedBy(ev({ kind: 6, tags: [['e', C], ['p', B]] }), m)).toBe(true);
			const inner = ev({ id: C, pubkey: A, tags: [['e', ROOT, '', 'root']] });
			expect(isMutedBy(ev({ kind: 6, tags: [['e', C]], content: JSON.stringify(inner) }), m)).toBe(true);
			expect(isMutedBy(ev({ kind: 6, tags: [['e', C], ['p', A]] }), m)).toBe(false);
		});
		it('ザップは送り主で見る', () => {
			expect(isMutedBy(ev({ kind: 9735, pubkey: C, tags: [['P', B]] }), m)).toBe(true);
			const desc = JSON.stringify({ pubkey: B, tags: [] });
			expect(isMutedBy(ev({ kind: 9735, pubkey: C, tags: [['description', desc]] }), m)).toBe(true);
			expect(isMutedBy(ev({ kind: 9735, pubkey: B, tags: [['P', A]] }), m)).toBe(false);
		});
	});
});

describe('リアクションのまとめ方', () => {
	const r = (content: string, tags: string[][] = [], pubkey = A) =>
		ev({ kind: 7, content, tags, pubkey, id: `${content}${pubkey}`.padEnd(64, '0') });

	it('見た目が同じもの（+・空・⭐・⭐️、-・👎、異体字セレクタ違い）は同じキー', () => {
		expect(reactionGroupKey('+')).toBe('+');
		expect(reactionGroupKey('')).toBe('+');
		expect(reactionGroupKey('⭐')).toBe('+');
		expect(reactionGroupKey('⭐️')).toBe('+');
		expect(reactionGroupKey('👎')).toBe('-');
		expect(reactionGroupKey('❤')).toBe(reactionGroupKey('❤️'));
		expect(reactionGroupKey('🎉')).not.toBe(reactionGroupKey('+'));
	});

	it('まとめて数え、表示は絵文字として出る方を使う', () => {
		const groups = groupReactions([
			r('+', [], A),
			r('⭐', [], B),
			r('⭐️', [], C),
			r('❤', [], A),
			r('❤️', [], B)
		]);
		expect(groups.map((g) => [g.content, g.events.length])).toEqual([
			['+', 3],
			['❤️', 2]
		]);
	});

	it('カスタム絵文字は画像の URL が同じならまとめる', () => {
		const url = 'https://x.test/a.png';
		const groups = groupReactions([
			r(':a:', [['emoji', 'a', url]], A),
			r(':b:', [['emoji', 'b', url]], B),
			r(':a:', [['emoji', 'a', 'https://x.test/other.png']], C)
		]);
		expect(groups.map((g) => [g.emojiUrl, g.events.length])).toEqual([
			[url, 2],
			['https://x.test/other.png', 1]
		]);
	});

	it('デフォルトのリアクションと同じかどうかも見た目で判断する', () => {
		expect(sameReaction(r('⭐'), { content: '+' })).toBe(true);
		expect(sameReaction(r('🎉'), { content: '+' })).toBe(false);
		const url = 'https://x.test/a.png';
		expect(sameReaction(r(':b:', [['emoji', 'b', url]]), { content: ':a:', emoji: { shortcode: 'a', url } })).toBe(
			true
		);
	});
});
