import { describe, expect, it } from 'vitest';
import {
	composeContent,
	composeOutput,
	contentWarningTags,
	hashtagsOf,
	hashtagTags,
	imetaTag
} from './compose';
import { buildPost } from './post';

const A = 'a'.repeat(64);
const ID1 = '1'.repeat(64);
const empty = { reply: null, quotes: [], channel: null };

describe('hashtagsOf / hashtagTags', () => {
	it('行頭か空白（全角スペース・改行を含む）のあとの # だけをハッシュタグにする', () => {
		expect(hashtagsOf('#a b #c\n#d　#e')).toEqual(['a', 'c', 'd', 'e']);
		expect(hashtagsOf('x#a https://x.test/#frag ##b')).toEqual([]);
	});

	it('# の次の空白・# までがタグ。日本語も使える', () => {
		expect(hashtagsOf('今日の #ごはん、おいしい #foo#bar')).toEqual(['ごはん、おいしい', 'foo']);
	});

	it('t タグは小文字。大文字小文字だけ違うものは1つ', () => {
		expect(hashtagTags('#Nostr #nostr #Okra')).toEqual([
			['t', 'nostr'],
			['t', 'okra']
		]);
	});
});

describe('contentWarningTags', () => {
	it('CW がオフで #nsfw も無ければ付けない', () => {
		expect(contentWarningTags([], { enabled: false, reason: 'x' })).toEqual([]);
	});

	it('CW をオンにしたら content-warning（理由つき）と t の nsfw', () => {
		expect(contentWarningTags([['t', 'a']], { enabled: true, reason: ' ネタバレ ' })).toEqual([
			['content-warning', 'ネタバレ'],
			['t', 'nsfw']
		]);
		expect(contentWarningTags([], { enabled: true, reason: '  ' })).toEqual([['content-warning'], ['t', 'nsfw']]);
	});

	it('#nsfw があれば CW がオフでも content-warning を付け、nsfw は重ねない', () => {
		expect(contentWarningTags([['t', 'nsfw']], { enabled: false, reason: '' })).toEqual([['content-warning']]);
		expect(contentWarningTags([['t', 'nsfw']], { enabled: true, reason: 'r' })).toEqual([['content-warning', 'r']]);
	});
});

describe('imetaTag', () => {
	it('url のあと、m・x・ox・size・dim・blurhash・alt の順。空のものは入れない', () => {
		expect(
			imetaTag({
				url: 'https://x.test/a.webp',
				alt: 'alt text',
				dim: '10x20',
				size: '123',
				ox: 'o'.repeat(64),
				x: '',
				m: 'image/webp'
			})
		).toEqual([
			'imeta',
			'url https://x.test/a.webp',
			'm image/webp',
			`ox ${'o'.repeat(64)}`,
			'size 123',
			'dim 10x20',
			'alt alt text'
		]);
	});
});

describe('composeContent', () => {
	it('添付の URL は本文のあとに1行ずつ。本文の末尾の空白・改行は落とす', () => {
		expect(composeContent('こんにちは\n\n', ['https://x.test/a', 'https://x.test/b'])).toBe(
			'こんにちは\nhttps://x.test/a\nhttps://x.test/b'
		);
		expect(composeContent('  ', ['https://x.test/a'])).toBe('https://x.test/a');
		expect(composeContent('  字下げ', [])).toBe('  字下げ');
	});
});

describe('composeOutput', () => {
	it('タグは t → content-warning → imeta の順。buildPost でそのまま送るイベントになる', () => {
		const output = composeOutput({
			text: '見て #Photo',
			media: [{ url: 'https://x.test/a.webp', m: 'image/webp', size: '100', dim: '1x1' }],
			contentWarning: { enabled: true, reason: '' },
			context: empty
		});
		expect(output.content).toBe('見て #Photo\nhttps://x.test/a.webp');
		expect(output.tags).toEqual([
			['t', 'photo'],
			['content-warning'],
			['t', 'nsfw'],
			['imeta', 'url https://x.test/a.webp', 'm image/webp', 'size 100', 'dim 1x1']
		]);
		expect(buildPost(output)).toEqual({ kind: 1, content: output.content, tags: output.tags });
	});

	it('返信の文脈は buildPost が e/p タグにする', () => {
		const output = composeOutput({
			text: 'へんじ',
			media: [],
			contentWarning: { enabled: false, reason: '' },
			context: { ...empty, reply: { eventId: ID1, relayHints: [], authorPubkey: A } }
		});
		const target = { id: ID1, pubkey: A, created_at: 0, kind: 1, tags: [], content: '', sig: '' };
		expect(buildPost(output, { replyTarget: target }).tags).toEqual([
			['e', ID1, '', 'root', A],
			['p', A]
		]);
	});
});
