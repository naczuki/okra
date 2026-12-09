import { describe, expect, it } from 'vitest';
import { musicEmbed } from './music';

describe('musicEmbed', () => {
	it('Spotify', () => {
		expect(musicEmbed('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc')).toEqual({
			service: 'spotify',
			src: 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT',
			height: 152
		});
		expect(musicEmbed('https://open.spotify.com/intl-ja/album/2noRn2Aes5aoNVsU6iWThc')?.src).toBe(
			'https://open.spotify.com/embed/album/2noRn2Aes5aoNVsU6iWThc'
		);
		expect(musicEmbed('https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M')?.src).toBe(
			'https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M'
		);
		for (const url of [
			'https://open.spotify.com/',
			'https://open.spotify.com/user/abc',
			'https://open.spotify.com/track/',
			'https://spotify.link/abc',
			'https://open.spotify.com.evil.test/track/4cOdK2wGLETKBW3PvgPWqT'
		])
			expect(musicEmbed(url), url).toBeUndefined();
	});

	it('SoundCloud', () => {
		const e = musicEmbed('https://soundcloud.com/forss/flickermood?si=1&utm_source=x');
		expect(e?.service).toBe('soundcloud');
		expect(e?.height).toBe(166);
		expect(e?.src).toBe(
			'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fforss%2Fflickermood&auto_play=true&visual=false&show_teaser=false'
		);
		expect(musicEmbed('https://m.soundcloud.com/forss/sets/soulhack')?.src).toContain(
			encodeURIComponent('https://soundcloud.com/forss/sets/soulhack')
		);
		for (const url of [
			'https://soundcloud.com/forss',
			'https://soundcloud.com/forss/sets',
			'https://soundcloud.com/forss/likes',
			'https://soundcloud.com/discover/sets',
			'https://soundcloud.com/search/sounds',
			'https://on.soundcloud.com/abc',
			'https://soundcloud.com/forss/flickermood/comments'
		])
			expect(musicEmbed(url), url).toBeUndefined();
	});

	it('Apple Music', () => {
		expect(musicEmbed('https://music.apple.com/jp/album/discovery/697194953')).toEqual({
			service: 'apple',
			src: 'https://embed.music.apple.com/jp/album/discovery/697194953',
			height: 450
		});
		expect(musicEmbed('https://music.apple.com/jp/album/discovery/697194953?i=697195462&l=en')).toEqual({
			service: 'apple',
			src: 'https://embed.music.apple.com/jp/album/discovery/697194953?i=697195462',
			height: 175
		});
		expect(musicEmbed('https://music.apple.com/us/song/one-more-time/697195462')?.height).toBe(175);
		expect(musicEmbed('https://music.apple.com/jp/playlist/today/pl.f4d106fed2bd41149aaacabb233eb5eb')?.height).toBe(450);
		for (const url of [
			'https://music.apple.com/jp/artist/daft-punk/5468295',
			'https://music.apple.com/jp/browse',
			'https://music.apple.com/',
			'https://music.apple.com/jp/music-video/x/1'
		])
			expect(musicEmbed(url), url).toBeUndefined();
	});
});
