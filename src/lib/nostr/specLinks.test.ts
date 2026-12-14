import { describe, expect, it } from 'vitest';
import { KIND_LIST_URL, specAriaLabel, splitSpecs, type SpecLink } from './specLinks';
import { nipOfKind } from './kindNips';
import { tokenize } from './content';
import { markdownToBlocks } from './markdown';
import type { NostrEvent } from './types';

const NIPS = 'https://github.com/nostr-protocol/nips/blob/master/';
const links = (s: string) => splitSpecs(s).filter((p): p is SpecLink => typeof p !== 'string');
const urlOf = (s: string) => links(s).map((l) => l.url);
const ev = (content: string): NostrEvent => ({ id: 'a'.repeat(64), pubkey: 'b'.repeat(64), created_at: 0, kind: 1, tags: [], content, sig: '' });

describe('splitSpecs：NIP', () => {
	it.each([
		['NIP-01', '01'],
		['NIP-5A', '5A'],
		['nip-05', '05'],
		['NIP05', '05'],
		['nip05', '05'],
		['NIP-1', '01'],
		['NIP-7d', '7D']
	])('%s → %s.md', (src, id) => {
		expect(urlOf(src)).toEqual([`${NIPS}${id}.md`]);
	});

	it('前後の文字はそのまま残す', () => {
		expect(splitSpecs('これは NIP-01 です')).toEqual([
			'これは ',
			{ text: 'NIP-01', url: `${NIPS}01.md`, label: 'NIP-01 を GitHub で開く' },
			' です'
		]);
	});

	it.each(['NIP-100', 'NIP-XY', 'xNIP-01', 'NIP-01a', 'SNIP-01'])('%s はリンクにしない', (src) => {
		expect(links(src)).toEqual([]);
	});

	it('日本語に続いていても拾う', () => {
		expect(urlOf('仕様はNIP-23を見て')).toEqual([`${NIPS}23.md`]);
	});

	it('本体に無い番号（提案中のドラフト）は PR の一覧につなぐ', () => {
		expect(links('NIP-5D')).toEqual([
			{
				text: 'NIP-5D',
				url: 'https://github.com/nostr-protocol/nips/pulls?q=is%3Apr+NIP-5D+in%3Atitle',
				label: 'NIP-5D の提案（PR）を GitHub で探す'
			}
		]);
		expect(urlOf('nip-5d')).toEqual(['https://github.com/nostr-protocol/nips/pulls?q=is%3Apr+NIP-5D+in%3Atitle']);
		expect(urlOf('NIP-12')).toEqual(['https://github.com/nostr-protocol/nips/pulls?q=is%3Apr+NIP-12+in%3Atitle']);
	});

	it('unrecommended の NIP も本体にあるのでページにつなぐ', () => {
		expect(urlOf('NIP-04 NIP-EE NIP-BE')).toEqual([`${NIPS}04.md`, `${NIPS}EE.md`, `${NIPS}BE.md`]);
	});
});

describe('splitSpecs：kind', () => {
	it.each([
		['kind:1', '10'],
		['kind 30023', '23'],
		['kind1', '10'],
		['kind：30030', '51'],
		['kind: 0', '01'],
		['Kind:7', '25'],
		['kind:9005', '29'],
		['kind:39003', '29']
	])('%s → NIP-%s', (src, nip) => {
		expect(urlOf(src)).toEqual([`${NIPS}${nip}.md`]);
	});

	it('NIP の無い kind は kind の一覧のその kind へ', () => {
		expect(urlOf('kind:30')).toEqual([`${KIND_LIST_URL}#kind-30`]); // NKBIP だけの kind
		expect(urlOf('kind:30031')).toEqual([`${KIND_LIST_URL}#kind-30031`]);
		expect(links('kind:30031')[0].label).toBe('kind:30031（Sticker pack）を kind の一覧で開く');
	});

	it('一覧にも無い kind は kind の一覧の先頭へ', () => {
		expect(urlOf('kind:99999')).toEqual([KIND_LIST_URL]);
		expect(urlOf('kind:9389')).toEqual([KIND_LIST_URL]);
		expect(links('kind:9389')[0].label).toBe('kind:9389、一覧に無い番号。kind の一覧を開く');
	});

	it.each(['kinds:[1]', 'mykind:1', 'kind:1a', 'kind:123456', 'kind of'])('%s はリンクにしない', (src) => {
		expect(links(src)).toEqual([]);
	});
});

describe('splitSpecs：外すところ', () => {
	it('` ` で囲んだコードの中はリンクにしない', () => {
		expect(urlOf('`kind:1` と kind:6')).toEqual([`${NIPS}18.md`]);
	});
	it(':shortcode: の中はリンクにしない', () => {
		expect(links(':nip05: です')).toEqual([]);
	});
});

describe('読み上げ名', () => {
	it('画面の文字が名前に入るようにする', () => {
		const [nip] = links('NIP-01');
		expect(specAriaLabel(nip)).toBe('NIP-01 を GitHub で開く');
		const [low] = links('nip05');
		expect(specAriaLabel(low)).toBe('nip05、NIP-05 を GitHub で開く');
		const [kind] = links('kind:30023');
		expect(specAriaLabel(kind)).toBe('kind:30023 の NIP-23 を GitHub で開く');
		const [draft] = links('nip5d');
		expect(specAriaLabel(draft)).toBe('nip5d、NIP-5D の提案（PR）を GitHub で探す');
	});
});

describe('nipOfKind', () => {
	it('README の表から', () => {
		expect(nipOfKind(1)).toBe('10');
		expect(nipOfKind(35128)).toBe('5A');
		expect(nipOfKind(1631)).toBe('34');
		expect(nipOfKind(12345)).toBeUndefined();
	});
	it('NIP が2つある kind は NIP-51 ではない方', () => {
		expect(nipOfKind(10002)).toBe('65');
		expect(nipOfKind(10008)).toBe('58');
		expect(nipOfKind(10009)).toBe('29');
		expect(nipOfKind(10050)).toBe('17');
		expect(nipOfKind(10992)).toBe('CD');
		expect(nipOfKind(30008)).toBe('58');
		expect(nipOfKind(10000)).toBe('51');
		expect(nipOfKind(30063)).toBe('82'); // NIP-51 と NIP-82 の両方。51 ではない方
		expect(nipOfKind(30029)).toBe('51');
	});
});

describe('tokenize（投稿の本文）', () => {
	it('URL・ハッシュタグ・nostr: の中はリンクにしない', () => {
		const tokens = tokenize(ev('https://example.com/?kind=1 https://github.com/nostr-protocol/nips/blob/master/01.md #NIP05 NIP-02'));
		expect(tokens.filter((t) => t.type === 'spec').map((t) => t.type === 'spec' && t.text)).toEqual(['NIP-02']);
		expect(tokens.filter((t) => t.type === 'link')).toHaveLength(2);
		expect(tokens.some((t) => t.type === 'hashtag' && t.tag === 'NIP05')).toBe(true);
	});
});

describe('markdownToBlocks（長文記事）', () => {
	const html = (s: string) =>
		markdownToBlocks(s, { dataSaver: false })
			.map((b) => (b.type === 'html' ? b.html : ''))
			.join('');

	it('本文の NIP・kind を札のリンクにする', () => {
		const h = html('仕様は NIP-23 で、kind:30023 です');
		expect(h).toContain(`<a class="spec-link" href="${NIPS}23.md"`);
		expect(h.match(/spec-link/g)).toHaveLength(2);
	});

	it('コード・リンクの文字・URL の中はそのまま', () => {
		const h = html('`kind:1` と [NIP-01 の説明](https://example.com) と https://example.com/?kind=1\n\n```\nNIP-02\n```');
		expect(h).not.toContain('spec-link');
	});

	it('前に英字が続く kind はリンクにしない', () => {
		expect(html('mykind:1 と akind 2')).not.toContain('spec-link');
	});
});
