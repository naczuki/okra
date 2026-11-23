import { describe, expect, it } from 'vitest';
import { compressedVideoName, even, VIDEO_PRESETS, videoResize } from './videoCore';

describe('videoResize', () => {
	it('横長は幅を、縦長は高さを、強さの長さまでにする（偶数にそろえる）', () => {
		expect(videoResize(1920, 1080, VIDEO_PRESETS.high.maxSize)).toEqual({
			options: { width: 1280 },
			size: { width: 1280, height: 720 }
		});
		expect(videoResize(1080, 1920, VIDEO_PRESETS.medium.maxSize)).toEqual({
			options: { height: 640 },
			size: { width: 360, height: 640 }
		});
		expect(videoResize(1000, 1000, VIDEO_PRESETS.low.maxSize)).toEqual({
			options: { height: 320 },
			size: { width: 320, height: 320 }
		});
	});

	it('小さい動画は大きくしない', () => {
		expect(videoResize(480, 270, 1280)).toEqual({ options: { width: 480 }, size: { width: 480, height: 270 } });
	});

	it('奇数は偶数に切り上げる', () => {
		expect(even(271)).toBe(272);
		expect(videoResize(641, 361, 1280).size).toEqual({ width: 642, height: 362 });
	});
});

describe('compressedVideoName', () => {
	it('「元の名前_compressed.mp4」', () => {
		expect(compressedVideoName('movie.MOV')).toBe('movie_compressed.mp4');
		expect(compressedVideoName('clip')).toBe('clip_compressed.mp4');
	});
});
