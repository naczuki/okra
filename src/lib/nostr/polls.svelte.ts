/**
 * 投票（NIP-88）の回答の取得・送信と、自分が作った投票の一覧（回答の通知に使う）
 */
import { SvelteMap } from 'svelte/reactivity';
import { fetchEvents, publish, relayHint, streamEvents, withClientTag } from './client';
import { buildPollResponse, parsePoll, POLL_KIND, POLL_RESPONSE_KIND } from './poll';
import type { NostrEvent } from './types';

interface PollVotes {
	/** 届いた回答（ID → 回答）。数えるのは tallyPoll で */
	responses: NostrEvent[];
	loading: boolean;
	loaded: boolean;
}

/** 投票の ID → 回答 */
export const pollVotes = new SvelteMap<string, PollVotes>();
const pending = new Map<string, Promise<void>>();

function addResponses(pollId: string, events: NostrEvent[]) {
	const cur = pollVotes.get(pollId) ?? { responses: [], loading: false, loaded: false };
	const ids = new Set(cur.responses.map((e) => e.id));
	const fresh = events.filter((e) => e.kind === POLL_RESPONSE_KIND && !ids.has(e.id));
	if (fresh.length === 0 && pollVotes.has(pollId)) return;
	pollVotes.set(pollId, { ...cur, responses: [...cur.responses, ...fresh] });
}

/**
 * 回答を取ってくる。投票の relay タグのリレーと、ふだんの読み込みリレーに聞く。
 * force なら取ってあっても聞き直す（「〇〇ユーザーが投票」を押したとき）
 */
export function loadPollVotes(poll: NostrEvent, force = false): Promise<void> {
	const id = poll.id;
	const running = pending.get(id);
	if (running) return running;
	const cur = pollVotes.get(id);
	if (cur?.loaded && !force) return Promise.resolve();
	const info = parsePoll(poll);
	pollVotes.set(id, { responses: cur?.responses ?? [], loading: true, loaded: cur?.loaded ?? false });
	const filter = {
		kinds: [POLL_RESPONSE_KIND],
		'#e': [id],
		...(info.endsAt !== undefined ? { until: info.endsAt } : {})
	};
	const p = streamEvents(filter, (batch) => addResponses(id, batch), {
		relays: info.relays,
		withDefault: true,
		timeout: 6000
	})
		.catch(() => [])
		.then(() => {
			const now = pollVotes.get(id);
			pollVotes.set(id, { responses: now?.responses ?? [], loading: false, loaded: true });
		})
		.finally(() => pending.delete(id));
	pending.set(id, p);
	return p;
}

/** 回答を送る。投票の relay タグのリレーと、自分の書き込みリレーへ（NIP-88 の Responses） */
export async function sendPollResponse(poll: NostrEvent, choices: string[]): Promise<NostrEvent> {
	const info = parsePoll(poll);
	const params = buildPollResponse(poll.id, choices, relayHint(poll.id));
	params.tags = withClientTag(params.tags);
	const event = await publish(params, { relays: info.relays });
	addResponses(poll.id, [event]);
	return event;
}

// ---- 自分が作った投票（回答の通知を取るため） ----

export const myPolls = $state({ ids: [] as string[] });
let myPollsOwner = '';
const listeners = new Set<() => void>();

/** 自分の投票の一覧が変わったら呼ぶ（通知のタイムラインを読み直す） */
export function onMyPollsChange(fn: () => void): () => void {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

function setMyPolls(ids: string[]) {
	const next = [...new Set(ids)];
	if (next.length === myPolls.ids.length && next.every((id, i) => id === myPolls.ids[i])) return;
	myPolls.ids = next;
	for (const fn of listeners) fn();
}

/** ログインしたら、自分の最近の投票を取ってくる */
export async function loadMyPolls(pubkey: string, relays: { relays?: string[]; withDefault?: boolean } = {}) {
	myPollsOwner = pubkey;
	const events = await fetchEvents(
		{ kinds: [POLL_KIND], authors: [pubkey], limit: 50 },
		{ ...relays, timeout: 5000 }
	).catch(() => []);
	if (myPollsOwner !== pubkey) return;
	const ids = events
		.filter((e) => e.pubkey === pubkey && e.kind === POLL_KIND)
		.sort((a, b) => b.created_at - a.created_at)
		.map((e) => e.id);
	setMyPolls([...myPolls.ids, ...ids]);
}

/** 投票を作ったとき */
export function addMyPoll(event: NostrEvent) {
	setMyPolls([event.id, ...myPolls.ids]);
}

export function clearMyPolls() {
	myPollsOwner = '';
	setMyPolls([]);
}
