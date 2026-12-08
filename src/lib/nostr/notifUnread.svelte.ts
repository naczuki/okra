// 通知タブの新着の点（2026-12-04 にユーザーと決めた）。
// ・通知タブを開いたら、そこまでを見たことにする（この端末だけに覚える。同期するとタブを開くたびに署名が要るため）
// ・ホームを一番上で開いて見ている間に届いた通知（ホームに混ぜる種類）は、その場で見たことにする
// ・アプリを閉じていた間・ほかのタブや下のほうを見ていた間に来た通知は、点を出す
// ・はじめて使うとき（記録が無いとき）は、そのときまでの通知を見たことにする
// 「通知を受け取る範囲」の外とミュートしたものは数えない
import { untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import { notificationFeed } from './feeds.svelte';
import { isMuted } from './mutes.svelte';
import { notificationInScope } from './notificationScope.svelte';
import type { NostrEvent } from './types';
import { loadJson, saveJson } from '../stores/storage';

const keyOf = (pubkey: string) => `okra.notifSeen.v1:${pubkey}`;
const nowSec = () => Math.floor(Date.now() / 1000);

const state = $state({
	pubkey: null as string | null,
	/** この時刻（含む）までの通知は見た */
	seenAt: 0,
	/** いま画面に出ているタブ（Main が知らせる） */
	tab: '',
	/** 重ねた画面（スレッドなど）を開いている */
	covered: false,
	/** アプリが前に出ている */
	pageVisible: true
});
/** ホームで見ている間に届いて、見たことにした通知 */
const seenIds = new SvelteSet<string>();

if (typeof document !== 'undefined') {
	state.pageVisible = document.visibilityState !== 'hidden';
	document.addEventListener('visibilitychange', () => {
		state.pageVisible = document.visibilityState !== 'hidden';
	});
}

/** ログインしているアカウント（していなければ null）。見た記録を読み込む */
export function useNotifAccount(pubkey: string | null) {
	if (state.pubkey === pubkey) return;
	state.pubkey = pubkey;
	seenIds.clear();
	if (!pubkey) return;
	const saved = loadJson<{ at: number | null }>(keyOf(pubkey), { at: null });
	if (typeof saved.at === 'number') {
		state.seenAt = saved.at;
	} else {
		state.seenAt = nowSec();
		saveJson(keyOf(pubkey), { at: state.seenAt });
	}
}

/** いま出ているタブと、重ねた画面を開いているか（Main から） */
export function setShownTab(tab: string, covered: boolean) {
	state.tab = tab;
	state.covered = covered;
}

/** そのタブを、いま実際に見ている（出ていて、重ねた画面に隠れておらず、アプリが前に出ている） */
export function watchingTab(tab: string): boolean {
	return state.tab === tab && !state.covered && state.pageVisible;
}

/** 通知の候補（表示している分と、一番上を見ていないので取っておいている新着） */
function candidates(): NostrEvent[] {
	const me = state.pubkey;
	if (!me) return [];
	return [...notificationFeed.items, ...notificationFeed.pendingNew].filter(
		(e) => notificationInScope(e, me) && !isMuted(e)
	);
}

/** 通知タブを見ている：今ある通知までを見たことにする */
export function markAllNotificationsSeen() {
	// $effect から呼ぶ（見るのは今の通知だけで、自分で書き換える記録には反応しない）
	const newest = candidates().reduce((m, e) => Math.max(m, e.created_at), 0);
	untrack(() => saveSeenAt(newest));
}

function saveSeenAt(newest: number) {
	const me = state.pubkey;
	if (!me) return;
	const at = Math.max(state.seenAt, nowSec(), newest);
	if (at === state.seenAt) return;
	state.seenAt = at;
	seenIds.clear();
	saveJson(keyOf(me), { at });
}

/** ホームで見ている間に届いた通知を、見たことにする */
export function markNotificationsSeen(events: NostrEvent[]) {
	untrack(() => {
		for (const e of events) if (e.created_at > state.seenAt && !seenIds.has(e.id)) seenIds.add(e.id);
	});
}

/** まだ見ていない通知があるか */
export function hasUnreadNotifications(): boolean {
	if (!state.pubkey) return false;
	return candidates().some((e) => isUnread(e, state.seenAt, seenIds));
}

/** 見ていない通知か（テスト用に切り出し） */
export function isUnread(event: NostrEvent, seenAt: number, seen: ReadonlySet<string>): boolean {
	return event.created_at > seenAt && !seen.has(event.id);
}
