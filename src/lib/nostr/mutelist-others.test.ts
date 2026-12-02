// 設定画面で見せる「このアプリで使わない項目」の書き方
import { describe, expect, it } from 'vitest';
import { describeOtherMuteTag, isMuteListMetaTag } from './mutelist';

describe('describeOtherMuteTag', () => {
	it('知っているタグは「言葉（タグ名）」にする', () => {
		expect(describeOtherMuteTag(['client', 'noStrudel'])).toEqual({ kind: '作ったクライアント（client）', values: ['noStrudel'], reason: undefined });
		expect(describeOtherMuteTag(['a', '30000:abc:x', 'wss://r'])).toEqual({ kind: 'リストや記事など（a）', values: ['30000:abc:x', 'wss://r'], reason: undefined });
	});
	it('知らないタグ・名前のないタグ', () => {
		expect(describeOtherMuteTag(['foo', 'bar']).kind).toBe('知らない種類（foo）');
		expect(describeOtherMuteTag(['constructor', 'x']).kind).toBe('知らない種類（constructor）');
		expect(describeOtherMuteTag([]).kind).toBe('名前のないタグ');
	});
	it('使えない p・e・t・word には理由を添える', () => {
		expect(describeOtherMuteTag(['p', 'npub1abc']).reason).toBe('ID の形が読めないため使いません');
		expect(describeOtherMuteTag(['word', ' ']).reason).toBe('中身が空のため使いません');
	});
	it('配列でないものは JSON で見せる', () => {
		expect(describeOtherMuteTag('x')).toEqual({ kind: '知らない種類', values: ['"x"'] });
	});
});

describe('isMuteListMetaTag', () => {
	it('alt・client は説明書きとして数えない', () => {
		expect(isMuteListMetaTag(['alt', 'Mute List'])).toBe(true);
		expect(isMuteListMetaTag(['client', 'noStrudel'])).toBe(true);
		expect(isMuteListMetaTag(['a', '30000:x:y'])).toBe(false);
		expect(isMuteListMetaTag(['p', 'npub1abc'])).toBe(false);
	});
});
