import { untrack } from 'svelte';
import type { LazyFilter } from './client';
import { chunkAuthors, Feed } from './feed.svelte';
import { followSetMembers } from './followSets.svelte';
import { classify, matchesFilter, NOTIFICATION_KINDS, type NotificationFilter } from './notifications';
import { session } from './session.svelte';
import { dTag } from './tags';
import type { NostrEvent } from './types';
import { POLL_KIND, POLL_RESPONSE_KIND } from './poll';
import { myPolls, onMyPollsChange } from './polls.svelte';
import { settings } from '../stores/settings.svelte';
import { acceptPeekEvent, PEEK_KINDS, PEEK_RELAYS } from './peek';

/** タイムラインに出す種類：投稿・リポスト・NIP-22 コメント・長文記事（NIP-23）・投票（NIP-88） */
export const FEED_KINDS = [1, 6, 16, 1111, 30023, POLL_KIND];

/**
 * ホームに出す種類：タイムラインの種類に加えて、チャンネル（NIP-28）の作成 kind:40 と書き込み kind:42。
 * 情報の更新 kind:41 は、直すたびに出てしまうので入れない（2026-12-26 にユーザーと決めた）
 */
export const HOME_KINDS = [...FEED_KINDS, 40, 42];

/** プロフィール画面の「前後のタイムライン」に出す種類：投稿・リポスト・NIP-22 コメント・長文記事・投票（ホームと同じ） */
export const PROFILE_KINDS = [1, 6, 16, 1111, 30023, POLL_KIND];

/** プロフィール画面の「投稿」タブに出す種類：前後のタイムラインの種類に加えて、チャンネル（NIP-28）への書き込み kind:42 */
export const PROFILE_POST_KINDS = [...PROFILE_KINDS, 42];

// ---- 各タイムラインの条件（タブと「前後のタイムライン」で同じものを使う） ----

/** ホーム：フォローしている人＋自分 */
export function homeFilters(): LazyFilter[] | null {
	const me = session.pubkey;
	if (!me) return null;
	return userHomeFilters(me, session.follows, settings.channelInHome ? HOME_KINDS : FEED_KINDS);
}

/**
 * ある人のホーム（その人が npub でログインしたときに見るタイムライン）：その人がフォローしている人＋本人。
 * 種類はホームと同じ
 */
export function userHomeFilters(pubkey: string, follows: string[], kinds = HOME_KINDS): LazyFilter[] {
	const authors = [...new Set([...follows, pubkey])];
	return chunkAuthors(authors, { kinds });
}

/** グローバル：種類だけ（リレーで絞る） */
export function globalFilters(): LazyFilter[] {
	return [{ kinds: FEED_KINDS }];
}

/** リスト：フォローセット（kind:30000）の人たち */
export function listFilters(d: string): LazyFilter[] | null {
	const set = session.followSets.find((e) => dTag(e) === d);
	if (!set) return null;
	// 公開の人と、復号できた非公開の人
	const authors = followSetMembers(set);
	if (authors.length === 0) return null;
	return chunkAuthors(authors, { kinds: FEED_KINDS });
}

/** プロフィール：その人の投稿（「前後のタイムライン」。チャンネルの書き込みは出さない） */
export function profileFilters(pubkey: string): LazyFilter[] {
	return [{ kinds: PROFILE_KINDS, authors: [pubkey] }];
}

/** プロフィールの「投稿」タブ：その人の投稿と、チャンネルへの書き込み */
export function profilePostFilters(pubkey: string): LazyFilter[] {
	return [{ kinds: PROFILE_POST_KINDS, authors: [pubkey] }];
}

/**
 * プロフィールの「メディア」タブ：その人の投稿（kind:1）と NIP-22 コメント（kind:1111）のうち、本文に画像・動画があるもの。
 * リポストは除く。リレーでは本文で絞れないので、手元で hasMedia で絞る（Feed の accept）
 */
export function profileMediaFilters(pubkey: string): LazyFilter[] {
	return [{ kinds: [1, 1111], authors: [pubkey] }];
}

/** プロフィールの「リアクション」タブ：その人が付けたリアクション（NIP-25 kind:7） */
export function profileReactionFilters(pubkey: string): LazyFilter[] {
	return [{ kinds: [7], authors: [pubkey] }];
}

/** チャンネル（NIP-28）：そのチャンネルへの書き込み（kind:42） */
export function channelFilters(id: string): LazyFilter[] {
	return [{ kinds: [42], '#e': [id] }];
}

/** NIP-28：kind:42 のうち、このチャンネル（kind:40）を root にしているもの */
export function isChannelPost(event: NostrEvent, id: string): boolean {
	return event.tags.some((t) => t[0] === 'e' && t[1] === id && (t[3] === 'root' || !t[3]));
}

/** ホーム（フォローTL）：フォローしている人＋自分。フォローしている人のチャンネルの作成・書き込みも出す */
export const homeFeed = new Feed(homeFilters);

// 設定で「ホームTLにチャンネルの作成・書き込みを流す」を変えたら、ホームを読み直す
let channelInHome = settings.channelInHome;
$effect.root(() => {
	$effect(() => {
		const v = settings.channelInHome;
		if (v === channelInHome) return;
		channelInHome = v;
		untrack(() => {
			if (homeFeed.started) void homeFeed.restart();
		});
	});
});

/** 通知：自分宛ての p タグが付いたもの（リアクション・リプライ・メンション・リポスト・引用・ザップ） */
export const notificationFeed = new Feed(
	() => {
		const me = session.pubkey;
		if (!me) return null;
		// NIP-22 コメントは、スレッドの元の作者（P）が自分のものも
		// 投票（NIP-88）の回答は p タグが無いので、自分の投票の ID で取る
		return [
			{ kinds: NOTIFICATION_KINDS, '#p': [me] },
			{ kinds: [1111], '#P': [me] },
			...(myPolls.ids.length > 0 ? [{ kinds: [POLL_RESPONSE_KIND], '#e': myPolls.ids }] : [])
		];
	},
	{
		accept: (e) => !!session.pubkey && classify(e, session.pubkey) !== undefined,
		pageSize: 60
	}
);

// 自分の投票の一覧が届いたら（ログインの後・投票を作った後）、通知を読み直して回答も取る
onMyPollsChange(() => {
	if (notificationFeed.started) notificationFeed.restartAtTop();
});

/**
 * 通知タブで絞り込んだときに使う種類。絞り込み「リプライ」「引用」はどちらも投稿・チャンネル・コメント
 * （どちらになるかは中身で決まる）
 */
const NOTIFICATION_FILTER_KINDS: Record<Exclude<NotificationFilter, 'all'>, number[]> = {
	reaction: [7],
	reply: [1, 42, 1111],
	repost: [6, 16],
	quote: [1, 42, 1111],
	zap: [9735]
};

/**
 * 通知タブで絞り込んだときのタイムライン。絞り込んだ kind だけをリレーにリクエストする。
 * 全部の通知を読んで手元でふるい分けると、ほとんどがリアクションで、遡っても絞り込んだものが数件しか出ず、
 * 件数の上限で外れて最新に読み直しになっていた（2026-12-21）
 */
function notificationFilterFeed(filter: Exclude<NotificationFilter, 'all'>): Feed {
	const kinds = NOTIFICATION_FILTER_KINDS[filter];
	return new Feed(
		() => {
			const me = session.pubkey;
			if (!me) return null;
			return [
				{ kinds, '#p': [me] },
				...(kinds.includes(1111) ? [{ kinds: [1111], '#P': [me] }] : [])
			];
		},
		{
			accept: (e) => {
				const me = session.pubkey;
				const type = me ? classify(e, me)?.type : undefined;
				return !!type && matchesFilter(type, filter);
			},
			pageSize: 60
		}
	);
}

export const notificationFilterFeeds: Record<Exclude<NotificationFilter, 'all'>, Feed> = {
	reaction: notificationFilterFeed('reaction'),
	reply: notificationFilterFeed('reply'),
	repost: notificationFilterFeed('repost'),
	quote: notificationFilterFeed('quote'),
	zap: notificationFilterFeed('zap')
};

/** グローバル：選んだリレー（選んでいなければ読み込みリレー全部）に流れてくる全部 */
export const globalFeed = new Feed(globalFilters, {
	relays: () => (settings.globalRelays.length > 0 ? [...settings.globalRelays] : undefined)
});

/**
 * ご新規さんが覗ける TL（「いまの日本語 Nostr」。peek.ts）。ログインしていなくても読める。
 * プロフィールが要る絞り込み（日本語のユーザー・bot）は出すときに見る（PeekTimeline.svelte）
 */
export const peekFeed = new Feed(() => [{ kinds: PEEK_KINDS }], {
	relays: () => [...PEEK_RELAYS],
	accept: acceptPeekEvent
});

/** リスト：選んでいるフォローセット（kind:30000） */
let listD = '';
export const listFeed = new Feed(() => listFilters(listD));

let listVersion = '';
/** version はリストの中身の版（イベントの id と、非公開の人を復号できたか）。変わったら読み直す */
export function selectList(d: string, version = '') {
	untrack(() => {
		if (d === listD && version === listVersion && listFeed.started) return;
		listD = d;
		listVersion = version;
		void listFeed.restart();
	});
}

/** 読み込み中のタイムラインを読み直す（リレーリストを変えたときなど） */
export function restartStartedFeeds() {
	for (const feed of [homeFeed, notificationFeed, ...Object.values(notificationFilterFeeds), globalFeed, listFeed, peekFeed]) {
		if (feed.started) void feed.restart();
	}
}

export function stopAllFeeds() {
	homeFeed.stop();
	notificationFeed.stop();
	for (const feed of Object.values(notificationFilterFeeds)) feed.stop();
	globalFeed.stop();
	listFeed.stop();
	peekFeed.stop();
}
