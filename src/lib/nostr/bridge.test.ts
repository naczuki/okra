import { describe, expect, it } from 'vitest';
import { bridgeOrigin } from './bridge';
import type { NostrEvent } from './types';

function ev(tags: string[][]): NostrEvent {
	return { id: '0'.repeat(64), pubkey: '1'.repeat(64), created_at: 0, kind: 1, tags, content: '', sig: '' };
}

// タグの形は 2026-11-25 にリレー（relay.ditto.pub・relay.momostr.pink）から取った実際の投稿のもの
describe('bridgeOrigin（NIP-48 の proxy タグ）', () => {
	it('proxy タグが無ければ undefined', () => {
		expect(bridgeOrigin(ev([['client', 'okra']]))).toBeUndefined();
		expect(bridgeOrigin(ev([['proxy', 'https://misskey.io/notes/abc']]))).toBeUndefined();
	});

	it('Mostr の Misskey の投稿', () => {
		const o = bridgeOrigin(
			ev([
				['proxy', 'https://misskey.io/notes/atzwnuyogvsk0735', 'activitypub'],
				['client', 'Mostr', '31990:6be38f8c63df7dbf84db7ec4a6e6fbbd8d19dca3b980efad18585c46f04b26f9:mostr', 'wss://relay.ditto.pub']
			])
		);
		expect(o).toEqual({
			platform: 'misskey',
			label: 'Misskey',
			host: 'misskey.io',
			url: 'https://misskey.io/notes/atzwnuyogvsk0735'
		});
	});

	it('momostr の Mastodon の投稿は、web の URL（人が見るページ）を開く', () => {
		const o = bridgeOrigin(
			ev([
				['proxy', 'https://fosstodon.org/@j_angliss/117678030202805262', 'web'],
				['proxy', 'https://fosstodon.org/users/j_angliss/statuses/117678030202805262', 'activitypub'],
				['L', 'pink.momostr'],
				['-']
			])
		);
		expect(o).toEqual({
			platform: 'mastodon',
			label: 'Mastodon',
			host: 'fosstodon.org',
			url: 'https://fosstodon.org/@j_angliss/117678030202805262'
		});
	});

	it('Mastodon の新しい形の URL（/ap/users/数字/statuses/数字）', () => {
		const o = bridgeOrigin(
			ev([['proxy', 'https://privacysafe.social/ap/users/116287670209198259/statuses/117678034493186289', 'activitypub']])
		);
		expect(o?.platform).toBe('mastodon');
		expect(o?.host).toBe('privacysafe.social');
	});

	it('Pleroma 系（/objects/UUID）', () => {
		const o = bridgeOrigin(
			ev([['proxy', 'https://pleroma.soykaf.com/objects/9ea4a989-e2e2-40cc-883d-56fed7e5e1f1', 'activitypub']])
		);
		expect(o?.platform).toBe('pleroma');
		expect(o?.label).toBe('Pleroma');
	});

	it('形の分からない activitypub は Fediverse', () => {
		const o = bridgeOrigin(ev([['proxy', 'https://pixelfed.social/p/stuffifound/1031239814481678612', 'activitypub']]));
		expect(o).toEqual({
			platform: 'fediverse',
			label: 'Fediverse',
			host: 'pixelfed.social',
			url: 'https://pixelfed.social/p/stuffifound/1031239814481678612'
		});
	});

	it('Bluesky（Bridgy Fed → momostr）は bsky.app の URL を開く', () => {
		const o = bridgeOrigin(
			ev([
				['proxy', 'https://fed.brid.gy/r/https://bsky.app/profile/did:plc:qexgypv67x75g7bjrelr5gof/post/3n35l77zz4s2q', 'web'],
				[
					'proxy',
					'https://bsky.brid.gy/convert/ap/at://did:plc:qexgypv67x75g7bjrelr5gof/app.bsky.feed.post/3n35l77zz4s2q',
					'activitypub'
				],
				['L', 'pink.momostr']
			])
		);
		expect(o).toEqual({
			platform: 'bluesky',
			label: 'Bluesky',
			url: 'https://bsky.app/profile/did:plc:qexgypv67x75g7bjrelr5gof/post/3n35l77zz4s2q'
		});
	});

	it('Bluesky（activitypub の at:// だけ）', () => {
		const o = bridgeOrigin(
			ev([
				[
					'proxy',
					'https://bsky.brid.gy/convert/ap/at://did:plc:w524f2zdqikl6g7gw2n46hea/app.bsky.feed.post/3n35jqdwfva2n',
					'activitypub'
				]
			])
		);
		expect(o?.url).toBe('https://bsky.app/profile/did:plc:w524f2zdqikl6g7gw2n46hea/post/3n35jqdwfva2n');
	});

	it('Bluesky（NIP-48 の atproto）', () => {
		const o = bridgeOrigin(
			ev([['proxy', 'at://did:plc:zhbjlbmir5dganqhueg7y4i3/app.bsky.feed.post/3jt5hlibeol2i', 'atproto']])
		);
		expect(o).toEqual({
			platform: 'bluesky',
			label: 'Bluesky',
			url: 'https://bsky.app/profile/did:plc:zhbjlbmir5dganqhueg7y4i3/post/3jt5hlibeol2i'
		});
	});

	it('RSS は記事の URL（guid）を開く', () => {
		const o = bridgeOrigin(
			ev([
				[
					'proxy',
					'https://soapbox.pub/rss/feed.xml#https%3A%2F%2Fsoapbox.pub%2Fblog%2Fmostr-fediverse-nostr-bridge',
					'rss'
				]
			])
		);
		expect(o).toEqual({
			platform: 'rss',
			label: 'RSS',
			host: 'soapbox.pub',
			url: 'https://soapbox.pub/blog/mostr-fediverse-nostr-bridge'
		});
	});

	it('web だけのものは Web', () => {
		const o = bridgeOrigin(ev([['proxy', 'https://twitter.com/jack/status/20', 'web']]));
		expect(o).toEqual({ platform: 'web', label: 'Web', host: 'twitter.com', url: 'https://twitter.com/jack/status/20' });
	});

	it('http(s) 以外の URL は開かない・出さない', () => {
		expect(bridgeOrigin(ev([['proxy', 'javascript:alert(1)', 'activitypub']]))).toBeUndefined();
		const o = bridgeOrigin(ev([['proxy', 'https://feed.test/rss#javascript%3Aalert(1)', 'rss']]));
		expect(o?.url).toBe('https://feed.test/rss');
	});
});
