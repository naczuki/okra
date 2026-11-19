import { SvelteMap } from 'svelte/reactivity';
import { fetchEventsWithStats, relayHint, publish, subscribe, type Subscription } from './client';
import { addressOf, emojiTags, isAddressable, reactionTarget } from './tags';
import type { NostrEvent, ReactionChoice } from './types';

export type { ReactionChoice };

/**
 * 対象 -> そのイベントへのリアクション（kind:7）一覧。
 * キーは普通のイベントならイベント ID、記事などアドレス指定のイベントなら
 * アドレス（kind:pubkey:d）。アドレスで数えると、記事を書き直しても前の版へのリアクションも数えられる。
 */
export const reactions = new SvelteMap<string, NostrEvent[]>();

/** このイベントのリアクションを数えるときのキー */
export function reactionKey(event: NostrEvent): string {
	return isAddressable(event) ? addressOf(event) : event.id;
}

const isAddressKey = (key: string) => key.includes(':');

const seen = new Set<string>();
const tracked = new Set<string>();
const trackedOrder: string[] = [];
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let live: Subscription | undefined;

export function addReaction(event: NostrEvent) {
	if (event.kind !== 7 || seen.has(event.id)) return;
	const keys = new Set<string>();
	const target = reactionTarget(event);
	if (target) keys.add(target);
	// NIP-25：アドレス指定のイベントへのリアクションは a タグも付く（最後の a が対象）
	const address = event.tags.filter((t) => t[0] === 'a' && t[1]).at(-1)?.[1];
	if (address) keys.add(address);
	if (keys.size === 0) return;
	seen.add(event.id);
	for (const key of keys) {
		reactions.set(key, [...(reactions.get(key) ?? []), event]);
	}
}

/** 表示中のイベントのリアクションを数え始める（キーは reactionKey。まとめて問い合わせる） */
export function trackReactions(key: string) {
	if (tracked.has(key)) return;
	tracked.add(key);
	trackedOrder.push(key);
	queue.push(key);
	clearTimeout(timer);
	timer = setTimeout(flush, 300);
}

/** 1回の問い合わせで受け取る件数。多くのリレーの上限より小さくして「全部返したか」を見分ける */
const PAGE_LIMIT = 300;
const BATCH = 50;
const MAX_PAGES = 10;

async function flush() {
	const batch = queue;
	queue = [];
	updateLive();
	const ids = batch.filter((k) => !isAddressKey(k));
	const addresses = batch.filter(isAddressKey);
	for (let i = 0; i < ids.length; i += BATCH) {
		await fetchAllReactions({ '#e': ids.slice(i, i + BATCH) });
	}
	for (let i = 0; i < addresses.length; i += BATCH) {
		await fetchAllReactions({ '#a': addresses.slice(i, i + BATCH) });
	}
}

/**
 * リアクションを取り切る。リレーが上限ぴったり返してきたら続きがあるとみなして遡る。
 * 遡るのは「上限まで返したリレーの最古時刻のうち最も新しいもの（watermark）」まで。
 * 一番古いところまで一気に飛ぶと、件数の多いリレーの途中が抜けるため（まとめたーで分かった問題）。
 */
async function fetchAllReactions(target: { '#e': string[] } | { '#a': string[] }) {
	let until: number | undefined;
	for (let page = 0; page < MAX_PAGES; page++) {
		const { events, stats } = await fetchEventsWithStats(
			{ kinds: [7], ...target, limit: PAGE_LIMIT, ...(until ? { until } : {}) },
			{ timeout: 8000 }
		);
		for (const e of events) addReaction(e);
		const full = [...stats.values()].filter((st) => st.count >= PAGE_LIMIT);
		if (full.length === 0) return;
		const watermark = Math.max(...full.map((st) => st.oldest));
		// 同じ秒に上限以上あると進めなくなるので、そのときは1秒だけ戻す
		until = until !== undefined && watermark >= until ? until - 1 : watermark;
	}
}

function updateLive() {
	// 新着リアクションは直近に表示したものだけ購読する
	const recent = trackedOrder.slice(-300);
	const since = Math.floor(Date.now() / 1000);
	const ids = recent.filter((k) => !isAddressKey(k));
	const addresses = recent.filter(isAddressKey);
	const filters = [
		...(ids.length ? [{ kinds: [7], '#e': ids, since }] : []),
		...(addresses.length ? [{ kinds: [7], '#a': addresses, since }] : [])
	];
	if (filters.length === 0) return;
	if (!live) live = subscribe(filters, addReaction);
	else live.update(filters);
}

export interface ReactionGroup {
	key: string;
	content: string;
	emojiUrl?: string;
	events: NostrEvent[];
}

export function groupReactions(list: NostrEvent[]): ReactionGroup[] {
	const groups = new Map<string, ReactionGroup>();
	for (const e of list) {
		const content = e.content === '' ? '+' : e.content;
		const m = /^:([a-zA-Z0-9_-]+):$/.exec(content);
		const emoji = m ? emojiTags(e).find((t) => t.shortcode === m[1]) : undefined;
		const key = emoji ? `${content}|${emoji.url}` : content;
		const g = groups.get(key) ?? { key, content, emojiUrl: emoji?.url, events: [] };
		g.events.push(e);
		groups.set(key, g);
	}
	return [...groups.values()].sort((a, b) => b.events.length - a.events.length);
}

/** 同じリアクションをもう付けているか */
export function sameReaction(event: NostrEvent, choice: ReactionChoice): boolean {
	const content = event.content === '' ? '+' : event.content;
	if (choice.emoji) {
		return (
			content === `:${choice.emoji.shortcode}:` &&
			emojiTags(event).some((e) => e.shortcode === choice.emoji!.shortcode && e.url === choice.emoji!.url)
		);
	}
	return content === choice.content;
}

/** NIP-25 のリアクションを送る。リアクション（kind:7）自体にも送れる */
export async function react(target: NostrEvent, choice: ReactionChoice): Promise<NostrEvent> {
	const hint = relayHint(target.id);
	const tags: string[][] = [['e', target.id, hint, target.pubkey]];
	// NIP-25：アドレス指定のイベント（記事など）には a タグも付ける
	if (isAddressable(target)) tags.push(['a', addressOf(target), hint, target.pubkey]);
	tags.push(['p', target.pubkey, hint], ['k', String(target.kind)]);
	let content = choice.content;
	if (choice.emoji) {
		content = `:${choice.emoji.shortcode}:`;
		const tag = ['emoji', choice.emoji.shortcode, choice.emoji.url];
		if (choice.emoji.address) tag.push(choice.emoji.address);
		tags.push(tag);
	}
	const event = await publish({ kind: 7, content, tags });
	addReaction(event);
	return event;
}
