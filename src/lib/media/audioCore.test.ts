import { describe, expect, it } from 'vitest';
import { isAudioFile, isMp3, mp3Name } from './audioCore';

describe('isAudioFile', () => {
	it('MIME タイプが audio/… なら音声', () => {
		expect(isAudioFile({ type: 'audio/x-m4a', name: 'a.m4a' })).toBe(true);
		expect(isAudioFile({ type: 'video/mp4', name: 'a.m4a' })).toBe(false);
	});
	it('MIME タイプが空なら拡張子で見る', () => {
		expect(isAudioFile({ type: '', name: 'voice.OPUS' })).toBe(true);
		expect(isAudioFile({ type: '', name: 'doc.txt' })).toBe(false);
	});
});

describe('isMp3', () => {
	it('mp3 の書き方の揺れも mp3', () => {
		for (const t of ['audio/mpeg', 'audio/mp3', 'audio/MPEG3', 'audio/mpg']) expect(isMp3(t)).toBe(true);
	});
	it('m4a・wav・ogg・空は mp3 でない（毎回 mp3 に直す）', () => {
		for (const t of ['audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/ogg', '']) expect(isMp3(t)).toBe(false);
	});
});

describe('mp3Name', () => {
	it('拡張子を mp3 に替える', () => {
		expect(mp3Name('新規録音 3.m4a')).toBe('新規録音 3.mp3');
		expect(mp3Name('clip')).toBe('clip.mp3');
	});
});
