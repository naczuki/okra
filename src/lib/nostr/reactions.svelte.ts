import { SvelteMap } from 'svelte/reactivity';
import { fetchEventsWithStats, relayHint, publish, subscribe, type Subscription } from './client';
import { emojiTags, reactionTarget } from './tags';
import type { CustomEmoji, NostrEvent } from './types';

/** 対象イベントID -> そのイベントへのリアクション（kind:7）一覧 */
export const reactions = new SvelteMap<string, NostrEvent[]>();

const seen = new Set<string>();
const tracked = new Set<string>();
const trackedOrder: string[] = [];
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let live: Subscription | undefined;

export function addReaction(event: NostrEvent) {
	if (event.kind !== 7 || seen.has(event.id)) return;
	const target = reactionTarget(event);
	if (!target) return;
	seen.add(event.id);
	const list = reactions.get(target) ?? [];
	reactions.set(target, [...list, event]);
}

/** 表示中のイベントのリアクションを数え始める（まとめて問い合わせる） */
export function trackReactions(id: string) {
	if (tracked.has(id)) return;
	tracked.add(id);
	trackedOrder.push(id);
	queue.push(id);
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
	for (let i = 0; i < batch.length; i += BATCH) {
		await fetchAllReactions(batch.slice(i, i + BATCH));
	}
}

/**
 * リアクションを取り切る。リレーが上限ぴったり返してきたら続きがあるとみなして遡る。
 * 遡るのは「上限まで返したリレーの最古時刻のうち最も新しいもの（watermark）」まで。
 * 一番古いところまで一気に飛ぶと、件数の多いリレーの途中が抜けるため（まとめたーで分かった問題）。
 */
async function fetchAllReactions(ids: string[]) {
	let until: number | undefined;
	for (let page = 0; page < MAX_PAGES; page++) {
		const { events, stats } = await fetchEventsWithStats(
			{ kinds: [7], '#e': ids, limit: PAGE_LIMIT, ...(until ? { until } : {}) },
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
	const ids = trackedOrder.slice(-300);
	const filter = { kinds: [7], '#e': ids, since: Math.floor(Date.now() / 1000) };
	if (!live) live = subscribe(filter, addReaction);
	else live.update(filter);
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

export type ReactionChoice = { content: string; emoji?: CustomEmoji };

/** NIP-25 のリアクションを送る。リアクション（kind:7）自体にも送れる */
export async function react(target: NostrEvent, choice: ReactionChoice): Promise<NostrEvent> {
	const hint = relayHint(target.id);
	const tags: string[][] = [
		['e', target.id, hint, target.pubkey],
		['p', target.pubkey, hint],
		['k', String(target.kind)]
	];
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
