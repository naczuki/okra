import { untrack } from 'svelte';
import { chunkAuthors, Feed } from './feed.svelte';
import { classify, NOTIFICATION_KINDS } from './notifications';
import { session } from './session.svelte';
import { dTag, tagValues } from './tags';

/** ホーム（フォローTL）：フォローしている人＋自分 */
export const homeFeed = new Feed(() => {
	const me = session.pubkey;
	if (!me) return null;
	const authors = [...new Set([...session.follows, me])];
	return chunkAuthors(authors, { kinds: [1, 6, 16] });
});

/** 通知：自分宛ての p タグが付いたもの（リアクション・リプライ・メンション・リポスト・引用・ザップ） */
export const notificationFeed = new Feed(
	() => {
		const me = session.pubkey;
		if (!me) return null;
		return [{ kinds: NOTIFICATION_KINDS, '#p': [me] }];
	},
	{
		accept: (e) => !!session.pubkey && classify(e, session.pubkey) !== undefined,
		pageSize: 60
	}
);

/** グローバル：読み込みリレーに流れてくる全部 */
export const globalFeed = new Feed(() => [{ kinds: [1, 6, 16] }], { maxItems: 800 });

/** リスト：選んでいるフォローセット（kind:30000） */
let listD = '';
export const listFeed = new Feed(() => {
	const set = session.followSets.find((e) => dTag(e) === listD);
	if (!set) return null;
	const authors = [...new Set(tagValues(set, 'p'))];
	if (authors.length === 0) return null;
	return chunkAuthors(authors, { kinds: [1, 6, 16] });
});

export function selectList(d: string) {
	untrack(() => {
		if (d === listD && listFeed.started) return;
		listD = d;
		void listFeed.restart();
	});
}

export function stopAllFeeds() {
	homeFeed.stop();
	notificationFeed.stop();
	globalFeed.stop();
	listFeed.stop();
}
