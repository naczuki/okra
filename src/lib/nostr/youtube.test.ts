import { describe, expect, it } from 'vitest';
import { parseYouTubeOembed, youtubeEmbedUrl, youtubeThumbnail, youtubeVideo } from './youtube';

describe('youtubeVideo', () => {
	it('いろいろな形の動画の URL から ID を取る', () => {
		for (const url of [
			'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
			'https://youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
			'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
			'https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc',
			'https://youtu.be/dQw4w9WgXcQ',
			'https://youtu.be/dQw4w9WgXcQ?si=xyz',
			'https://www.youtube.com/live/dQw4w9WgXcQ?feature=share',
			'https://www.youtube.com/embed/dQw4w9WgXcQ',
			'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
			'http://www.youtube.com/watch?v=dQw4w9WgXcQ'
		]) {
			expect(youtubeVideo(url), url).toEqual({ id: 'dQw4w9WgXcQ', short: false });
		}
	});

	it('ショート動画は short にする', () => {
		expect(youtubeVideo('https://youtube.com/shorts/abcdefghijk?si=1')).toEqual({
			id: 'abcdefghijk',
			short: true
		});
	});

	it('t= / start= を秒にする', () => {
		expect(youtubeVideo('https://youtu.be/dQw4w9WgXcQ?t=90')?.start).toBe(90);
		expect(youtubeVideo('https://youtu.be/dQw4w9WgXcQ?t=90s')?.start).toBe(90);
		expect(youtubeVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s')?.start).toBe(90);
		expect(youtubeVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1h2m3s')?.start).toBe(3723);
		expect(youtubeVideo('https://www.youtube.com/embed/dQw4w9WgXcQ?start=42')?.start).toBe(42);
		expect(youtubeVideo('https://youtu.be/dQw4w9WgXcQ?t=0')).toEqual({ id: 'dQw4w9WgXcQ', short: false });
		expect(youtubeVideo('https://youtu.be/dQw4w9WgXcQ?t=abc')).toEqual({ id: 'dQw4w9WgXcQ', short: false });
	});

	it('動画でない URL・ほかのサイトは undefined', () => {
		for (const url of [
			'https://www.youtube.com/',
			'https://www.youtube.com/@channel',
			'https://www.youtube.com/playlist?list=PL123',
			'https://www.youtube.com/watch?v=short',
			'https://youtu.be/',
			'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
			'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ',
			'javascript:alert(1)',
			'not a url'
		]) {
			expect(youtubeVideo(url), url).toBeUndefined();
		}
	});
});

describe('youtubeEmbedUrl', () => {
	it('自動再生と開始位置を付ける', () => {
		expect(youtubeEmbedUrl({ id: 'dQw4w9WgXcQ', short: false })).toBe(
			'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1'
		);
		expect(youtubeEmbedUrl({ id: 'dQw4w9WgXcQ', short: false, start: 90 })).toBe(
			'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&start=90'
		);
	});
});

describe('parseYouTubeOembed', () => {
	it('タイトルとチャンネル名を取る', () => {
		expect(
			parseYouTubeOembed({ title: ' 動画の題 ', author_name: 'チャンネル', type: 'video' })
		).toEqual({ title: '動画の題', author: 'チャンネル' });
	});
	it('チャンネル名が無くてもタイトルだけ返す', () => {
		expect(parseYouTubeOembed({ title: '題' })).toEqual({ title: '題' });
	});
	it('タイトルが無い・形が違うときは undefined', () => {
		expect(parseYouTubeOembed({ title: '' })).toBeUndefined();
		expect(parseYouTubeOembed({ title: 1 })).toBeUndefined();
		expect(parseYouTubeOembed(null)).toBeUndefined();
		expect(parseYouTubeOembed('Unauthorized')).toBeUndefined();
	});
});

describe('youtubeThumbnail', () => {
	it('まず高画質の WebP、戻すときは hqdefault', () => {
		const v = { id: 'dQw4w9WgXcQ', short: false };
		expect(youtubeThumbnail(v)).toBe('https://i.ytimg.com/vi_webp/dQw4w9WgXcQ/maxresdefault.webp');
		expect(youtubeThumbnail(v, true)).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
	});
});
