import { describe, expect, it } from 'vitest';
import { addressOf, clientName, contentWarning, emojiTags, isAddressableKind, isSafeUrl, pictureSrc, reactionTarget, replyAuthorHint, replyInfo } from './tags';
import { groupReactions } from './reactions.svelte';
import { CLIENT_NAME, replaceableCreatedAt, withClientTag } from './client';
import { settings } from '../stores/settings.svelte';
import type { NostrEvent } from './types';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

function ev(tags: string[][], content = '', kind = 1, pubkey = '1'.repeat(64)): NostrEvent {
	return { id: Math.random().toString(16).slice(2), pubkey, created_at: 0, kind, tags, content, sig: '' };
}

describe('isSafeUrl', () => {
	it('http / https だけ通す', () => {
		expect(isSafeUrl('https://x.test/a.png')).toBe(true);
		expect(isSafeUrl('http://x.test')).toBe(true);
		expect(isSafeUrl('javascript:alert(1)')).toBe(false);
		expect(isSafeUrl('data:image/png;base64,AAAA')).toBe(false);
		expect(isSafeUrl('not a url')).toBe(false);
		expect(isSafeUrl(undefined)).toBe(false);
	});
});

describe('pictureSrc', () => {
	it('http(s) の URL はそのまま', () => {
		expect(pictureSrc('https://x.test/a.png')).toBe('https://x.test/a.png');
		expect(pictureSrc(' http://x.test/a.png ')).toBe('http://x.test/a.png');
	});
	it('data: の画像を通し、base64 の途中の空白・改行は除く', () => {
		expect(pictureSrc('data:image/png;base64,iVBO Rw0K\nGgoA')).toBe('data:image/png;base64,iVBORw0KGgoA');
		expect(pictureSrc('data:image/jpeg;base64,/9j/')).toBe('data:image/jpeg;base64,/9j/');
		expect(pictureSrc('DATA:image/webp;base64,UklG')).toBe('DATA:image/webp;base64,UklG');
		// base64 でない SVG は空白も中身なので変えない
		expect(pictureSrc('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E')).toBe(
			'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E'
		);
	});
	it('画像でない data:・ほかのスキームは使わない', () => {
		expect(pictureSrc('data:text/html;base64,PHNjcmlwdD4=')).toBeUndefined();
		expect(pictureSrc('data:image/x-icon;base64,AAAA')).toBeUndefined();
		expect(pictureSrc('javascript:alert(1)')).toBeUndefined();
		expect(pictureSrc('not a url')).toBeUndefined();
		expect(pictureSrc('')).toBeUndefined();
		expect(pictureSrc(undefined)).toBeUndefined();
	});
});

describe('emojiTags', () => {
	it('ショートコードが不正なもの・URL が危険なものは除く', () => {
		const e = ev([
			['emoji', 'ok', 'https://x.test/ok.png', `30030:${A}:set`],
			['emoji', 'bad code', 'https://x.test/x.png'],
			['emoji', 'js', 'javascript:alert(1)']
		]);
		expect(emojiTags(e)).toEqual([
			{ shortcode: 'ok', url: 'https://x.test/ok.png', address: `30030:${A}:set` }
		]);
	});
});

describe('replyInfo（NIP-10）', () => {
	it('マーカー付き：root と reply', () => {
		expect(replyInfo(ev([['e', A, '', 'root'], ['e', B, '', 'reply']]))).toEqual({ root: A, reply: B });
	});
	it('root だけなら root への直接の返信', () => {
		expect(replyInfo(ev([['e', A, '', 'root']]))).toEqual({ root: A, reply: A });
	});
	it('マーカー無し（非推奨）：最初が root、最後が reply', () => {
		expect(replyInfo(ev([['e', A], ['e', C], ['e', B]]))).toEqual({ root: A, reply: B });
	});
	it('e タグが無ければ返信ではない', () => {
		expect(replyInfo(ev([['p', A]]))).toEqual({});
	});
});

describe('replyAuthorHint（NIP-10 の e タグの5番目）', () => {
	it('p タグの無い返信でも、返信先の e タグの5番目から作者が分かる', () => {
		expect(replyAuthorHint(ev([['e', A, '', 'root', C]]))).toBe(C);
	});
	it('root と reply があれば reply の方の作者', () => {
		expect(replyAuthorHint(ev([['e', A, '', 'root', B], ['e', B, '', 'reply', C]]))).toBe(C);
	});
	it('5番目が無い・公開鍵の形でないときは分からない', () => {
		expect(replyAuthorHint(ev([['e', A, '', 'root']]))).toBeUndefined();
		expect(replyAuthorHint(ev([['e', A, '', 'root', 'xyz']]))).toBeUndefined();
	});
	it('返信でなければ分からない', () => {
		expect(replyAuthorHint(ev([['p', A]]))).toBeUndefined();
	});
});

describe('reactionTarget（NIP-25）', () => {
	it('最後の e タグが対象', () => {
		expect(reactionTarget(ev([['e', A], ['e', B]], '+', 7))).toBe(B);
	});
});

describe('groupReactions', () => {
	it('「+」と空は同じ、カスタム絵文字は URL ごとに分ける', () => {
		const groups = groupReactions([
			ev([['e', A]], '+', 7),
			ev([['e', A]], '', 7),
			ev([['e', A], ['emoji', 'x', 'https://x.test/1.png']], ':x:', 7),
			ev([['e', A], ['emoji', 'x', 'https://x.test/2.png']], ':x:', 7),
			ev([['e', A]], '🎉', 7)
		]);
		expect(groups.map((g) => [g.content, g.emojiUrl, g.events.length])).toEqual([
			['+', undefined, 2],
			[':x:', 'https://x.test/1.png', 1],
			[':x:', 'https://x.test/2.png', 1],
			['🎉', undefined, 1]
		]);
	});
});

describe('replaceableCreatedAt', () => {
	it('最新版より必ず新しい時刻にする', () => {
		const now = Math.floor(Date.now() / 1000);
		expect(replaceableCreatedAt()).toBeGreaterThanOrEqual(now);
		expect(replaceableCreatedAt({ created_at: now + 100 })).toBe(now + 101);
	});
});

describe('clientName（NIP-89 の client タグ）', () => {
	it('client タグの2つ目の値を返す', () => {
		expect(clientName(ev([['client', 'eHagaki', `31990:${A}:1`]]))).toBe('eHagaki');
	});
	it('無いとき・空のときは undefined', () => {
		expect(clientName(ev([]))).toBeUndefined();
		expect(clientName(ev([['client']]))).toBeUndefined();
		expect(clientName(ev([['client', '  ']]))).toBeUndefined();
	});
	it('空のものは飛ばして次の client タグを使う', () => {
		expect(clientName(ev([['client', ''], ['client', 'okra']]))).toBe('okra');
	});
	it('改行などの空白は1つにまとめ、長いものも切らない（省略は表示でする）', () => {
		expect(clientName(ev([['client', ' my\n  client ']]))).toBe('my client');
		expect(clientName(ev([['client', 'あ'.repeat(50)]]))).toBe('あ'.repeat(50));
	});
});

describe('withClientTag', () => {
	it('設定がオンなら client タグを足す（元の配列は変えない）', () => {
		settings.clientTag = true;
		const tags = [['e', A]];
		expect(withClientTag(tags)).toEqual([['e', A], ['client', CLIENT_NAME]]);
		expect(tags).toEqual([['e', A]]);
	});
	it('設定がオフなら足さない', () => {
		settings.clientTag = false;
		expect(withClientTag([['e', A]])).toEqual([['e', A]]);
		settings.clientTag = true;
	});
	it('もう client タグがあれば足さない', () => {
		settings.clientTag = true;
		expect(withClientTag([['client', 'x']])).toEqual([['client', 'x']]);
	});
});

describe('contentWarning', () => {
	it('タグが無ければ undefined、理由が無ければ空、あれば空白をまとめた理由', () => {
		expect(contentWarning(ev([['t', 'x']]))).toBeUndefined();
		expect(contentWarning(ev([['content-warning']]))).toBe('');
		expect(contentWarning(ev([['content-warning', '  ネタバレ\n注意 ']]))).toBe('ネタバレ 注意');
	});
});

describe('addressOf（普通の置き換え型）', () => {
	const base = { id: 'x', pubkey: 'pk', created_at: 0, content: '', sig: '' };
	it('kind:0 などは d タグを見ない（NIP-01 の `0:pubkey:`）', () => {
		expect(addressOf({ ...base, kind: 0, tags: [] })).toBe('0:pk:');
		expect(addressOf({ ...base, kind: 10002, tags: [['d', 'x']] })).toBe('10002:pk:');
	});
	it('kind:30000〜39999 は d タグで区別する', () => {
		expect(addressOf({ ...base, kind: 30023, tags: [['d', 'a']] })).toBe('30023:pk:a');
		expect(isAddressableKind(30023)).toBe(true);
		expect(isAddressableKind(0)).toBe(false);
	});
});
