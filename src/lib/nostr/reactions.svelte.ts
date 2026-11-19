import { SvelteMap } from 'svelte/reactivity';
import { fetchEvents, relayHint, publish, subscribe, type Subscription } from './client';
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

async function flush() {
	const batch = queue;
	queue = [];
	updateLive();
	for (let i = 0; i < batch.length; i += 150) {
		const ids = batch.slice(i, i + 150);
		const events = await fetchEvents({ kinds: [7], '#e': ids, limit: 2000 }, { timeout: 8000 });
		for (const e of events) addReaction(e);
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
