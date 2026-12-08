// 入力欄に貼り付けたものから、添付する画像・動画を取り出す
import { describe, expect, it } from 'vitest';
import { pastedImageUrl, pastedMedia } from './paste';

const file = (name: string, type: string) => new File([new Uint8Array([1, 2, 3])], name, { type });
const clip = (opts: { files?: File[]; items?: File[]; text?: string }) => ({
	files: opts.files ?? [],
	items: (opts.items ?? opts.files ?? []).map((f) => ({ kind: 'file', getAsFile: () => f })),
	getData: (format: string) => (format === 'text/plain' ? (opts.text ?? '') : '')
});

describe('pastedMedia', () => {
	it('画像と動画を取り出す', () => {
		const png = file('image.png', 'image/png');
		const mp4 = file('a.mp4', 'video/mp4');
		expect(pastedMedia(clip({ files: [png, mp4] }))).toEqual([png, mp4]);
	});
	it('音声も取り出す（MIME タイプが空でも拡張子で）', () => {
		const mp3 = file('a.mp3', 'audio/mpeg');
		const opus = file('voice.opus', '');
		expect(pastedMedia(clip({ files: [mp3, opus] }))).toEqual([mp3, opus]);
	});
	it('画像・動画でないファイルは除く', () => {
		const png = file('image.png', 'image/png');
		expect(pastedMedia(clip({ files: [file('a.pdf', 'application/pdf'), png] }))).toEqual([png]);
	});
	it('文字も入っていれば、文字として貼るので何も返さない（表計算のセルなど）', () => {
		expect(pastedMedia(clip({ files: [file('image.png', 'image/png')], text: 'A1' }))).toEqual([]);
	});
	it('空白だけの文字は文字として扱わない', () => {
		const png = file('image.png', 'image/png');
		expect(pastedMedia(clip({ files: [png], text: ' \n' }))).toEqual([png]);
	});
	it('files が空なら items から取る', () => {
		const png = file('image.png', 'image/png');
		expect(pastedMedia(clip({ files: [], items: [png] }))).toEqual([png]);
	});
	it('文字だけ・中身なしは何も返さない', () => {
		expect(pastedMedia(clip({ text: 'hello' }))).toEqual([]);
		expect(pastedMedia(null)).toEqual([]);
	});
});

describe('pastedImageUrl', () => {
	const html = (h: string) => ({ getData: (f: string) => (f === 'text/html' ? h : '') });
	it('ブラウザでコピーした GIF・WebP・PNG の画像の URL を返す', () => {
		expect(pastedImageUrl(html('<meta charset="utf-8"><img src="https://example.com/a/b.gif" alt="x">'))).toBe('https://example.com/a/b.gif');
		expect(pastedImageUrl(html("<img alt='x' src='https://example.com/b.WEBP?x=1&amp;y=2'>"))).toBe('https://example.com/b.WEBP?x=1&y=2');
		expect(pastedImageUrl(html('<img src="https://example.com/c.png">'))).toBe('https://example.com/c.png');
	});
	it('JPEG・data: URL・画像が2つ以上・HTML なしは取りにいかない', () => {
		expect(pastedImageUrl(html('<img src="https://example.com/a.jpg">'))).toBeUndefined();
		expect(pastedImageUrl(html('<img src="data:image/gif;base64,R0lGOD">'))).toBeUndefined();
		expect(pastedImageUrl(html('<img src="https://e.com/a.gif"><img src="https://e.com/b.gif">'))).toBeUndefined();
		expect(pastedImageUrl(html(''))).toBeUndefined();
		expect(pastedImageUrl(null)).toBeUndefined();
	});
});
