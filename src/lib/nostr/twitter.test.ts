import { describe, expect, it } from 'vitest';
import { tweetEmbedUrl, tweetPost, tweetUrl } from './twitter';

describe('tweetPost', () => {
	it('いろいろな形のポストの URL から ID を取る', () => {
		for (const [url, expected] of [
			['https://x.com/nasa/status/1234567890123456789', { id: '1234567890123456789', user: 'nasa' }],
			[
				'https://twitter.com/nasa/status/1234567890123456789',
				{ id: '1234567890123456789', user: 'nasa' }
			],
			[
				'https://www.twitter.com/nasa/status/1234567890123456789?s=20&t=abc',
				{ id: '1234567890123456789', user: 'nasa' }
			],
			[
				'https://mobile.twitter.com/nasa/status/1234567890123456789',
				{ id: '1234567890123456789', user: 'nasa' }
			],
			[
				'https://x.com/nasa/status/1234567890123456789/photo/1',
				{ id: '1234567890123456789', user: 'nasa' }
			],
			['https://x.com/i/web/status/1234567890123456789', { id: '1234567890123456789' }]
		] as const) {
			expect(tweetPost(url), url).toEqual(expected);
		}
	});

	it('ポストでない URL・ほかのサイトは undefined', () => {
		for (const url of [
			'https://x.com/',
			'https://x.com/nasa',
			'https://x.com/nasa/likes',
			'https://x.com/search?q=nostr',
			'https://x.com/nasa/status/abc',
			'https://x.com/nasa/status/',
			'https://fxtwitter.com/nasa/status/1234567890123456789',
			'https://x.com.evil.test/nasa/status/1234567890123456789',
			'javascript:alert(1)',
			'not a url'
		]) {
			expect(tweetPost(url), url).toBeUndefined();
		}
	});
});

describe('tweetEmbedUrl', () => {
	it('embedId と ID とテーマを付ける', () => {
		const url = tweetEmbedUrl(
			{ id: '1234567890123456789', user: 'nasa' },
			{ embedId: 'tweet-1', dark: true }
		);
		const u = new URL(url);
		expect(u.origin + u.pathname).toBe('https://platform.twitter.com/embed/index.html');
		expect(u.searchParams.get('id')).toBe('1234567890123456789');
		expect(u.searchParams.get('embedId')).toBe('tweet-1');
		expect(u.searchParams.get('theme')).toBe('dark');
		expect(u.searchParams.get('dnt')).toBe('true');
	});
});

describe('tweetUrl', () => {
	it('ユーザー名があればその形、なければ i/web の形', () => {
		expect(tweetUrl({ id: '123', user: 'nasa' })).toBe('https://x.com/nasa/status/123');
		expect(tweetUrl({ id: '123' })).toBe('https://x.com/i/web/status/123');
	});
});
