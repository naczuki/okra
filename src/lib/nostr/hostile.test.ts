// ほかの人が細工した・壊れたイベントが届いても、例外を投げない・時間をかけすぎない・つなぐ先を増やしすぎない
// （2026-12-22 の診断で見つけたもの）
import { describe, expect, it } from 'vitest';
import * as nip19 from 'nostr-tools/nip19';
import { own } from '../own';
import { parseCalendar } from './calendar';
import { validFilters } from './client';
import { emojify, tokenize } from './content';
import { parseEmbedded, repostContent } from './embedded';
import { decodePointer } from './links';
import { markdownToBlocks, plainExcerpt } from './markdown';
import { isMutedBy } from './mutelist';
import { classify } from './notifications';
import { acceptPeekEvent } from './peek';
import { parsePoll } from './poll';
import { capHints, HINTS_PER_BATCH, HINTS_PER_REF } from './relays';
import { parseZapReceipt } from './zap';
import type { NostrEvent } from './types';

const ME = '1'.repeat(64);
const YOU = '2'.repeat(64);
const ID = 'a'.repeat(64);

function ev(kind: number, content = '', tags: string[][] = []): NostrEvent {
	return { id: ID, pubkey: YOU, created_at: 1, kind, content, tags, sig: '' };
}

/** fn にかかった時間（ミリ秒） */
function took(fn: () => unknown): number {
	const from = performance.now();
	fn();
	return performance.now() - from;
}

/** 形の壊れた、埋め込みのイベント（JSON） */
const BROKEN = [
	'',
	'null',
	'1',
	'"x"',
	'[]',
	'{}',
	'{"tags":{}}',
	'{"tags":"x"}',
	'{"tags":[null]}',
	'{"tags":[[]],"content":5,"kind":"a","pubkey":7}',
	'{"tags":[["P"],["P",1],["e",null]],"content":{},"pubkey":null}'
];

describe('own：自分で入れた名前だけ取り出す', () => {
	it('どのオブジェクトにもある名前では、何も返さない', () => {
		const map: Record<string, string> = { cat: 'https://x.test/cat.png' };
		expect(own(map, 'cat')).toBe('https://x.test/cat.png');
		for (const name of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'dog']) {
			expect(own(map, name)).toBeUndefined();
		}
	});

	it('本文の「:constructor:」は絵文字にしない（文字のまま）', () => {
		const text = 'あ :constructor: :toString: :cat: い';
		const emojis = { cat: 'https://x.test/cat.png' };
		for (const tokens of [
			emojify(text, emojis),
			tokenize(ev(1, text, [['emoji', 'cat', emojis.cat]]))
		]) {
			expect(tokens.filter((t) => t.type === 'emoji')).toHaveLength(1);
			expect(tokens.map((t) => (t.type === 'text' ? t.text : '')).join('')).toContain(':constructor: :toString:');
		}
	});
});

describe('parseEmbedded：埋め込まれたイベント', () => {
	it('形を揃える。tags が配列でないものは読まない', () => {
		expect(parseEmbedded('{"tags":{}}')).toBeUndefined();
		expect(parseEmbedded('{"tags":[null,["p","x"],["e",1]],"content":5}')).toMatchObject({
			tags: [['p', 'x']],
			content: ''
		});
	});

	it('同じリポストは1回だけ読む', () => {
		const repost = ev(6, JSON.stringify(ev(1, 'あ')));
		expect(repostContent(repost)?.content).toBe('あ');
		expect(repostContent(repost)).toBe(repostContent(repost));
	});

	it('壊れた zap の受領書・リポストで例外にならない（1件で通知タブが空になっていた）', () => {
		const sets = {
			users: new Set<string>(),
			pubkeys: new Set(['z']),
			threads: new Set<string>(),
			hashtags: new Set(['x']),
			words: ['x'],
			kinds: new Set<number>()
		} as unknown as Parameters<typeof isMutedBy>[1];
		for (const json of BROKEN) {
			const receipt = ev(9735, '', [['p', ME], ['description', json], ['bolt11', 'lnbc10u1pxxxx']]);
			expect(() => parseZapReceipt(receipt), json).not.toThrow();
			expect(() => classify(receipt, ME), json).not.toThrow();
			for (const kind of [6, 16]) {
				const repost = ev(kind, json, [['e', ID], ['p', ME]]);
				expect(() => classify(repost, ME), json).not.toThrow();
				expect(() => isMutedBy(repost, sets), json).not.toThrow();
				expect(() => acceptPeekEvent(repost), json).not.toThrow();
			}
		}
	});
});

describe('validFilters：正しくない ID・公開鍵を問い合わせに入れない', () => {
	it('正しい値だけ残す（1つ混ざるだけで、リレーが問い合わせ全体を断るため）', () => {
		expect(validFilters({ kinds: [0], authors: [YOU, 'not-a-pubkey', 'A'.repeat(64)] })).toEqual([
			{ kinds: [0], authors: [YOU] }
		]);
	});

	it('1つも残らない条件は送らない（条件なしで全部を聞くことにならないように）', () => {
		expect(validFilters([{ ids: ['zzz'] }, { kinds: [1], '#t': ['zzz'] }])).toEqual([{ kinds: [1], '#t': ['zzz'] }]);
	});

	it('全部正しければ、そのまま返す', () => {
		const filter = { kinds: [1], '#e': [ID], '#p': [ME] };
		expect(validFilters(filter)[0]).toBe(filter);
	});
});

describe('リレーヒントの数', () => {
	const many = Array.from({ length: 60 }, (_, i) => `wss://r${i}.example`);

	it('capHints：参照ごとと全部の上限。どの参照の1つ目も落とさない', () => {
		expect(capHints([many])).toEqual(many.slice(0, HINTS_PER_REF));
		const refs = Array.from({ length: 12 }, (_, i) => many.map((r) => r.replace('.', `-${i}.`)));
		const out = capHints(refs);
		expect(out).toHaveLength(HINTS_PER_BATCH);
		for (const r of refs) expect(out).toContain(r[0]);
	});

	it('capHints：同じリレーは1つに数える', () => {
		expect(capHints([['wss://a.example'], ['wss://a.example/'], ['wss://b.example']])).toEqual([
			'wss://a.example',
			'wss://b.example'
		]);
	});

	it('nevent・投票に書かれたリレーは10個まで', () => {
		const pointer = decodePointer(nip19.neventEncode({ id: ID, relays: many }));
		expect(pointer && 'relays' in pointer ? pointer.relays : []).toHaveLength(10);
		const poll = parsePoll(ev(1068, 'どれ？', [['option', 'a', 'A'], ['option', 'b', 'B'], ...many.map((r) => ['relay', r])]));
		expect(poll?.relays).toHaveLength(10);
	});
});

describe('長さの2乗の時間がかからない・深い入れ子で止まらない', () => {
	it('「)」が続く長い URL', () => {
		// 直す前は6万字で10秒以上
		expect(took(() => tokenize(ev(1, `https://x.test/${')'.repeat(60_000)}`)))).toBeLessThan(1000);
	});

	it('URL の閉じ括弧は、対になる開き括弧があるときだけ URL に含める', () => {
		const url = (text: string) => tokenize(ev(1, text)).find((t) => t.type === 'link');
		expect(url('（https://x.test/a_(b) を見て')).toMatchObject({ url: 'https://x.test/a_(b)' });
		expect(url('(https://x.test/a) を見て')).toMatchObject({ url: 'https://x.test/a' });
		expect(url('(https://x.test/a_(b)). を見て')).toMatchObject({ url: 'https://x.test/a_(b)' });
	});

	it('引用を何千も重ねた Markdown は、整形せずに文字のまま出す', () => {
		const blocks = markdownToBlocks(`${'>'.repeat(5000)} <img src=x onerror=alert(1)>`, { dataSaver: false });
		const html = blocks.map((b) => (b.type === 'html' ? b.html : '')).join('');
		expect(html).toContain('&gt;');
		expect(html).not.toContain('<img');
	});

	it('要約は先頭だけから作る', () => {
		expect(took(() => plainExcerpt('['.repeat(80_000)))).toBeLessThan(500);
		expect(took(() => plainExcerpt('![a]('.repeat(16_000)))).toBeLessThan(500);
		expect(plainExcerpt(`はじめ\n\`\`\`\n${'x'.repeat(9000)}\n\`\`\`\nおわり`)).toBe('はじめ');
	});
});

describe('parseCalendar：Date で表せない時刻', () => {
	it('例外にせず、開始なら予定として読まない・終了なら終了だけ無視する', () => {
		const huge = '99999999999999999';
		const tags = (start: string, end: string) => [['d', 'a'], ['title', 'x'], ['start', start], ['end', end]];
		expect(parseCalendar(ev(31923, '', tags(huge, huge)), 1e9, 'Asia/Tokyo')).toBeUndefined();
		expect(parseCalendar(ev(31923, '', tags('1800000000', huge)), 1e9, 'Asia/Tokyo')).toBeDefined();
	});
});
