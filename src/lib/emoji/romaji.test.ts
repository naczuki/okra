import { describe, expect, it } from 'vitest';
import { toRomaji } from './romaji';
import { SHORTCODE_RE } from '../nostr/tags';

describe('toRomaji', () => {
	it.each([
		['えらい', 'erai'],
		['ありがとう', 'arigatou'],
		['すごーい', 'sugooi'],
		['ちょっと', 'chotto'],
		['まっちゃ', 'maccha'],
		['きゃー', 'kyaa'],
		['しんや', 'shinya'],
		['ファイト', 'faito'],
		['ティー', 'tii'],
		['ヴァイオリン', 'vaiorin'],
		['えらい！', 'erai'],
		['OKです', 'OKdesu'],
		['ＯＫ１２', 'OK12'],
		['ｶﾞﾝﾊﾞﾚ', 'ganbare'],
		['えらい\nね', 'eraine'],
		['えっ', 'e'],
		['ぁ', 'a'],
		['ーあ', 'a'],
		['いすゞ', 'isusu']
	])('%s → %s', (text, expected) => {
		const r = toRomaji(text);
		expect(r).toBe(expected);
		expect(SHORTCODE_RE.test(r!)).toBe(true);
	});

	it('漢字など読めない字が入っていたら null', () => {
		expect(toRomaji('最高')).toBeNull();
		expect(toRomaji('えらい人')).toBeNull();
		expect(toRomaji('日々')).toBeNull();
		expect(toRomaji('한국')).toBeNull();
		expect(toRomaji('café')).toBeNull();
	});

	it('記号だけなら null', () => {
		expect(toRomaji('！？')).toBeNull();
		expect(toRomaji('♡')).toBeNull();
		expect(toRomaji('')).toBeNull();
	});
});
