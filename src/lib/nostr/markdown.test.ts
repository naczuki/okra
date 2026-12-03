import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { markdownToBlocks, plainExcerpt } from './markdown';
import { articleMeta, parseAddress } from './article';
import { Feed } from './feed.svelte';
import { parseAppSettings } from './session.svelte';
import type { NostrEvent } from './types';

const ID = 'a'.repeat(64);
const PK = 'b'.repeat(64);
const opts = { dataSaver: false };

function html(content: string, o = opts): string {
	return markdownToBlocks(content, o)
		.map((b) => (b.type === 'html' ? b.html : `[embed ${b.ref}]`))
		.join('');
}

describe('markdownToBlocks', () => {
	it('普通の Markdown を HTML にする', () => {
		const out = html('# 見出し\n\n**太字** と [リンク](https://x.test)');
		expect(out).toContain('<h1>見出し</h1>');
		expect(out).toContain('<strong>太字</strong>');
		expect(out).toContain('href="https://x.test"');
	});

	it('NIP-23：生の HTML は文字として出す', () => {
		const out = html('<script>alert(1)</script>\n\n<b>x</b>');
		expect(out).not.toContain('<script>');
		expect(out).not.toContain('<b>');
		expect(out).toContain('&lt;script&gt;');
	});

	it('javascript: のリンクは外して文字だけ残す', () => {
		const out = html('[押して](javascript:alert(1))');
		expect(out).not.toContain('javascript:');
		expect(out).toContain('押して');
	});

	it('nostr:npub はアプリ内で開けるメンションのリンクにする', () => {
		const npub = nip19.npubEncode(PK);
		const out = html(`こんにちは nostr:${npub} さん`);
		expect(out).toContain(`data-pubkey="${PK}"`);
		expect(out).toContain(`href="https://njump.me/${npub}"`);
	});

	it('nevent だけの段落も、文中の nevent も引用カード（文中のものは段落を前後で分ける）', () => {
		const nevent = nip19.neventEncode({ id: ID });
		const blocks = markdownToBlocks(`前\n\nnostr:${nevent}\n\n文中 nostr:${nevent} です`, opts);
		expect(blocks.map((b) => b.type)).toEqual(['html', 'embed', 'html', 'embed', 'html']);
		expect(blocks[1]).toEqual({ type: 'embed', ref: nevent });
		expect((blocks[2] as { html: string }).html).toBe('<p>文中</p>\n');
		expect(blocks[3]).toEqual({ type: 'embed', ref: nevent });
		expect((blocks[4] as { html: string }).html).toBe('<p>です</p>\n');
	});

	it('改行で区切った参照も、前後の文と分けてカードにする', () => {
		const note = nip19.noteEncode(ID);
		const naddr = nip19.naddrEncode({ kind: 30023, pubkey: PK, identifier: 'x' });
		const blocks = markdownToBlocks(`見て\nnostr:${note}\nnostr:${naddr}\n**よい**`, opts);
		expect(blocks.map((b) => (b.type === 'embed' ? b.ref : b.html))).toEqual([
			'<p>見て</p>\n',
			note,
			naddr,
			'<p><strong>よい</strong></p>\n'
		]);
	});

	it('文字が付いたリンクやリストの中の参照はリンクのまま', () => {
		const nevent = nip19.neventEncode({ id: ID });
		const blocks = markdownToBlocks(`[この投稿](nostr:${nevent})\n\n- nostr:${nevent}`, opts);
		expect(blocks.map((b) => b.type)).toEqual(['html']);
		const out = (blocks[0] as { html: string }).html;
		expect(out).toContain(`data-nostr="${nevent}"`);
		expect(out).toContain('この投稿');
	});

	it('コードの中の nostr: はそのまま', () => {
		const npub = nip19.npubEncode(PK);
		const out = html('`nostr:' + npub + '`');
		expect(out).toContain(`<code>nostr:${npub}</code>`);
	});

	it('通信量を抑えるモードでは画像をボタンにする', () => {
		const md = '![図](https://x.test/a.png)';
		expect(html(md)).toContain('<img src="https://x.test/a.png"');
		const saver = html(md, { dataSaver: true });
		expect(saver).not.toContain('<img');
		expect(saver).toContain('data-src="https://x.test/a.png"');
	});
});

describe('plainExcerpt', () => {
	it('Markdown の記号やURLを落として先頭を切り出す', () => {
		expect(plainExcerpt('# 題\n\n**本文**です。[リンク](https://x.test) ![](https://x.test/a.png)')).toBe(
			'題 本文です。リンク'
		);
		expect(plainExcerpt('あ'.repeat(200), 10)).toBe(`${'あ'.repeat(10)}…`);
	});
});

function article(d: string, created_at: number, tags: string[][] = []): NostrEvent {
	return {
		id: `${d}${created_at}`.padEnd(64, '0'),
		pubkey: PK,
		created_at,
		kind: 30023,
		tags: [['d', d], ...tags],
		content: '本文です',
		sig: ''
	};
}

describe('articleMeta / parseAddress', () => {
	it('title・summary・published_at を読む。無ければ代わりの値', () => {
		const m = articleMeta(article('slug', 200, [['title', 'タイトル'], ['published_at', '100'], ['t', 'nostr']]));
		expect(m).toMatchObject({ title: 'タイトル', summary: '本文です', publishedAt: 100, topics: ['nostr'] });
		expect(articleMeta(article('slug', 200)).title).toBe('slug');
		expect(m.address).toBe(`30023:${PK}:slug`);
	});
	it('書き直した時刻（updatedAt）は公開から1分より後に書き直したときだけ', () => {
		expect(articleMeta(article('a', 200, [['published_at', '100']])).updatedAt).toBe(200);
		expect(articleMeta(article('a', 150, [['published_at', '100']])).updatedAt).toBeUndefined();
		expect(articleMeta(article('a', 200)).updatedAt).toBeUndefined();
	});
	it('アドレスを分解する', () => {
		expect(parseAddress(`30023:${PK}:a:b`)).toEqual({ kind: 30023, pubkey: PK, identifier: 'a:b' });
		expect(parseAddress('x:y:z')).toBeUndefined();
	});
});

describe('Feed：記事は最新版だけ残す', () => {
	it('同じ記事の古い版は新しい版に置き換わる', () => {
		const feed = new Feed(() => null);
		feed.addMany([article('a', 100), article('b', 150)]);
		feed.add(article('a', 200));
		feed.add(article('a', 120));
		expect(feed.items.map((e) => [e.tags[0][1], e.created_at])).toEqual([
			['a', 200],
			['b', 150]
		]);
	});
});

describe('parseAppSettings', () => {
	const ev = (content: string): NostrEvent => ({
		id: ID,
		pubkey: PK,
		created_at: 0,
		kind: 30078,
		tags: [['d', 'okra/settings']],
		content,
		sig: ''
	});
	it('無いとき・壊れているときは「+」', () => {
		expect(parseAppSettings(undefined).defaultReaction).toEqual({ content: '+' });
		expect(parseAppSettings(ev('{')).defaultReaction).toEqual({ content: '+' });
	});
	it('文字のリアクションとカスタム絵文字を読む', () => {
		expect(parseAppSettings(ev('{"defaultReaction":{"content":"🎉"}}')).defaultReaction).toEqual({
			content: '🎉'
		});
		const custom = parseAppSettings(
			ev(
				JSON.stringify({
					defaultReaction: { content: ':ok:', emoji: { shortcode: 'ok', url: 'https://x.test/ok.png' } }
				})
			)
		).defaultReaction;
		expect(custom).toEqual({
			content: ':ok:',
			emoji: { shortcode: 'ok', url: 'https://x.test/ok.png', address: undefined }
		});
	});
	it('URL が危険なカスタム絵文字は使わない', () => {
		const bad = parseAppSettings(
			ev(JSON.stringify({ defaultReaction: { content: ':x:', emoji: { shortcode: 'x', url: 'javascript:1' } } }))
		).defaultReaction;
		expect(bad).toEqual({ content: '+' });
	});
});
