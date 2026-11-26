import { describe, expect, it } from 'vitest';
import { decodeHidden, hasHiddenText, hiddenSummary, splitHidden, visibleOnly } from './hiddenText';
import { tokenize } from './content';
import type { NostrEvent } from './types';

/** nokakoi の encodeHiddenTagChars と同じ埋め込み方（UTF-8 の1バイトずつを U+E00F0＋バイト値 に） */
function encode(text: string): string {
	return [...new TextEncoder().encode(text)].map((b) => String.fromCodePoint(0xe00f0 + b)).join('');
}

function ev(content: string): NostrEvent {
	return { id: 'a'.repeat(64), pubkey: 'b'.repeat(64), created_at: 0, kind: 1, tags: [], content, sig: '' };
}

describe('hiddenText', () => {
	it('nokakoi から送られた投稿（幅ゼロのスペース＋埋め込み）を取り出す', () => {
		// nevent1qgsz…0tnmd（kind:1、id 74d56a3c…）の content をコードポイントのまま
		const cps =
			'200b e01d3 e0171 e0172 e01d3 e0171 e019a e01d3 e0171 e018f e01d3 e0171 e019f e015e e015f e015b e0151 e015b e015f e0159 e01d3 e0171 e017c e01d4 e01ad e01af e01d3 e0171 e0174 e01d3 e0171 e018f e01d3 e0171 e017f e01d3 e0171 e019a e01d3 e0170 e018c e01d3 e0172 e017b';
		const content = String.fromCodePoint(...cps.split(' ').map((h) => parseInt(h, 16)));
		expect(splitHidden(content)).toEqual([{ type: 'hidden', visible: '', text: 'あなたはnokakoiが使いたくな〜る' }]);
	});

	it('直前の1文字（絵文字の組み合わせも1文字）を見える文字にする', () => {
		expect(splitHidden(`こんにちは🥟${encode('大盛り餃子')}です`)).toEqual([
			{ type: 'text', text: 'こんにちは' },
			{ type: 'hidden', visible: '🥟', text: '大盛り餃子' },
			{ type: 'text', text: 'です' }
		]);
		expect(splitHidden(`👨‍👩‍👧${encode('家族')}`)).toEqual([{ type: 'hidden', visible: '👨‍👩‍👧', text: '家族' }]);
	});

	it('前が空白・改行なら空白は残して見える文字を空にする', () => {
		expect(splitHidden(`あ\n${encode('x')}`)).toEqual([
			{ type: 'text', text: 'あ\n' },
			{ type: 'hidden', visible: '', text: 'x' }
		]);
	});

	it('改行を含む文も取り出せる', () => {
		expect(splitHidden(`🥟${encode('1行目\n2行目')}`)).toEqual([{ type: 'hidden', visible: '🥟', text: '1行目\n2行目' }]);
	});

	it('UTF-8 として読めない埋め込みは消す', () => {
		const broken = String.fromCodePoint(0xe00f0 + 0xff);
		expect(decodeHidden(broken)).toBeUndefined();
		expect(splitHidden(`あ${broken}い`)).toEqual([{ type: 'text', text: 'あい' }]);
	});

	it('入れ子は開けた文の中にまた埋め込みとして残る', () => {
		const inner = `🍜${encode('中の文')}`;
		const parts = splitHidden(`🥟${encode(inner)}`);
		expect(parts).toEqual([{ type: 'hidden', visible: '🥟', text: inner }]);
		expect(hasHiddenText(inner)).toBe(true);
		expect(splitHidden(inner)).toEqual([{ type: 'hidden', visible: '🍜', text: '中の文' }]);
		expect(hiddenSummary(parts)).toBe('🍜');
	});

	it('押して開けない所では見える文字だけと、文の一覧を出す', () => {
		const parts = splitHidden(`🥟${encode('a')}​${encode('b')}`);
		expect(visibleOnly(parts)).toBe('🥟［］');
		expect(hiddenSummary(parts)).toBe('a / b');
	});

	it('埋め込みが無ければそのまま', () => {
		expect(hasHiddenText('ふつうの文')).toBe(false);
		expect(splitHidden('ふつうの文')).toEqual([{ type: 'text', text: 'ふつうの文' }]);
	});
});

describe('tokenize：埋め込み', () => {
	it('本文の中の埋め込みを hidden の部品にする', () => {
		expect(tokenize(ev(`見て🥟${encode('秘密')}ね`))).toEqual([
			{ type: 'text', text: '見て' },
			{ type: 'hidden', visible: '🥟', text: '秘密' },
			{ type: 'text', text: 'ね' }
		]);
	});

	it('URL とハッシュタグは埋め込みの前で終わる', () => {
		expect(tokenize(ev(`https://x.test/page${encode('a')} #tag${encode('b')}`))).toEqual([
			{ type: 'link', url: 'https://x.test/page' },
			{ type: 'hidden', visible: '', text: 'a' },
			{ type: 'text', text: ' ' },
			{ type: 'hashtag', tag: 'tag' },
			{ type: 'hidden', visible: '', text: 'b' }
		]);
	});

	it('知らないショートコードの後ろの埋め込みは、その最後の文字に付く', () => {
		expect(tokenize(ev(`:nope:${encode('x')}`))).toEqual([
			{ type: 'text', text: ':nope' },
			{ type: 'hidden', visible: ':', text: 'x' }
		]);
	});
});
