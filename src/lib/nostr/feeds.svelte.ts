import { untrack } from 'svelte';
import { chunkAuthors, Feed } from './feed.svelte';
import { classify, NOTIFICATION_KINDS } from './notifications';
import { session } from './session.svelte';
import { dTag, tagValues } from './tags';
import { settings } from '../stores/settings.svelte';

/** タイムラインに出す種類：投稿・リポスト・NIP-22 コメント・長文記事（NIP-23） */
export const FEED_KINDS = [1, 6, 16, 1111, 30023];

/** ホームに出す種類：タイムラインの種類に加えて、チャンネル（NIP-28）への書き込み kind:42 */
export const HOME_KINDS = [...FEED_KINDS, 42];

/** ホーム（フォローTL）：フォローしている人＋自分。フォローしている人のチャンネルの書き込みも出す */
export const homeFeed = new Feed(() => {
	const me = session.pubkey;
	if (!me) return null;
	const authors = [...new Set([...session.follows, me])];
	return chunkAuthors(authors, { kinds: HOME_KINDS });
});

/** 通知：自分宛ての p タグが付いたもの（リアクション・リプライ・メンション・リポスト・引用・ザップ） */
export const notificationFeed = new Feed(
	() => {
		const me = session.pubkey;
		if (!me) return null;
		// NIP-22 コメントは、スレッドの元の作者（P）が自分のものも
		return [
			{ kinds: NOTIFICATION_KINDS, '#p': [me] },
			{ kinds: [1111], '#P': [me] }
		];
	},
	{
		accept: (e) => !!session.pubkey && classify(e, session.pubkey) !== undefined,
		pageSize: 60
	}
);

/** グローバル：選んだリレー（選んでいなければ読み込みリレー全部）に流れてくる全部 */
export const globalFeed = new Feed(() => [{ kinds: FEED_KINDS }], {
	relays: () => (settings.globalRelays.length > 0 ? [...settings.globalRelays] : undefined)
});

/** リスト：選んでいるフォローセット（kind:30000） */
let listD = '';
export const listFeed = new Feed(() => {
	const set = session.followSets.find((e) => dTag(e) === listD);
	if (!set) return null;
	const authors = [...new Set(tagValues(set, 'p'))];
	if (authors.length === 0) return null;
	return chunkAuthors(authors, { kinds: FEED_KINDS });
});

export function selectList(d: string) {
	untrack(() => {
		if (d === listD && listFeed.started) return;
		listD = d;
		void listFeed.restart();
	});
}

/** 読み込み中のタイムラインを読み直す（リレーリストを変えたときなど） */
export function restartStartedFeeds() {
	for (const feed of [homeFeed, notificationFeed, globalFeed, listFeed]) {
		if (feed.started) void feed.restart();
	}
}

export function stopAllFeeds() {
	homeFeed.stop();
	notificationFeed.stop();
	globalFeed.stop();
	listFeed.stop();
}
