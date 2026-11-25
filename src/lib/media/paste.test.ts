// 入力欄に貼り付けたものから、添付する画像・動画を取り出す
import { describe, expect, it } from 'vitest';
import { pastedMedia } from './paste';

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
