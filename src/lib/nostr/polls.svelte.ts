/**
 * 投票（NIP-88）の回答の取得・送信と、自分が作った投票の一覧（回答の通知に使う）
 */
import { SvelteMap } from 'svelte/reactivity';
import { fetchEvents, publish, relayHint, streamEvents, subscribe, withClientTag, type Subscription } from './client';
import { buildPollResponse, parsePoll, pollEnded, POLL_KIND, POLL_MAX_RELAYS, POLL_RESPONSE_KIND } from './poll';
import { capHints } from './relays';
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
 * force なら取ってあっても聞き直す（「〇〇ユーザーが投票」を押したとき）。
 * 締め切っていない投票は、そのあとの新しい回答も受け取り続ける
 */
export function loadPollVotes(poll: NostrEvent, force = false): Promise<void> {
	const id = poll.id;
	const running = pending.get(id);
	if (running) return running;
	const cur = pollVotes.get(id);
	const info = parsePoll(poll);
	// 新しい回答を受け取り続けているなら、取ってある分で足りる（外れていたあいだの分は取り直す）
	const watching = watched.has(id);
	watchPoll(id, info.relays, info.endsAt);
	if (cur?.loaded && !force && (watching || pollEnded(info, Date.now() / 1000))) return Promise.resolve();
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

// ---- 締め切っていない投票の新しい回答を受け取り続ける ----
// 最初に取ったあとに入った票は、取り直すまで数に入らなかった（自分の投票を出した直後は 0 のまま。2026-12-19）

// 待つのは、画面に出ている投票だけ。前は一度出した投票を締め切りまで（締め切りが無ければずっと）待っていて、
// 投票に書かれたリレーにつないだままになっていた（2026-12-22）

/** 画面から外れたあとも、これだけは待つ（少しスクロールして戻るたびに聞き直さないように） */
export const POLL_LINGER_MS = 30_000;
/** 投票の ID → 画面に出ている数（同じ投票が、タイムラインと重ねた画面の両方に出ることがある） */
const onScreen = new Map<string, number>();
const lingering = new Map<string, ReturnType<typeof setTimeout>>();

/** 投票が画面に出た：回答を取り、新しい回答を待つ。画面から外れたら、返した関数を呼ぶ */
export function showPoll(poll: NostrEvent): () => void {
	const id = poll.id;
	clearTimeout(lingering.get(id));
	lingering.delete(id);
	onScreen.set(id, (onScreen.get(id) ?? 0) + 1);
	void loadPollVotes(poll);
	let shown = true;
	return () => {
		if (!shown) return;
		shown = false;
		const rest = (onScreen.get(id) ?? 1) - 1;
		if (rest > 0) {
			onScreen.set(id, rest);
			return;
		}
		onScreen.delete(id);
		lingering.set(
			id,
			setTimeout(() => {
				lingering.delete(id);
				if (watched.delete(id)) updateLive();
			}, POLL_LINGER_MS)
		);
	};
}

/** 新しい回答を待つ投票の数の上限（最近表示したものから） */
const LIVE_LIMIT = 50;
/** 投票の ID → 回答を聞くリレー・締め切り（表示した順） */
const watched = new Map<string, { relays: string[]; endsAt?: number }>();
let live: Subscription | undefined;
let liveRelays = '';

function watchPoll(id: string, relays: string[], endsAt?: number) {
	if (endsAt !== undefined && endsAt <= Date.now() / 1000) return;
	watched.delete(id);
	watched.set(id, { relays, endsAt });
	while (watched.size > LIVE_LIMIT) watched.delete(watched.keys().next().value!);
	updateLive();
}

function updateLive() {
	const now = Math.floor(Date.now() / 1000);
	for (const [id, w] of watched) if (w.endsAt !== undefined && w.endsAt <= now) watched.delete(id);
	const ids = [...watched.keys()];
	// 最近表示した投票のリレーを先に（全部で HINTS_PER_BATCH まで）
	const relays = capHints([...watched.values()].reverse().map((w) => w.relays), POLL_MAX_RELAYS).sort();
	const key = relays.join(' ');
	if (live && key !== liveRelays) {
		live.close();
		live = undefined;
	}
	if (ids.length === 0) {
		live?.close();
		live = undefined;
		return;
	}
	const filter = { kinds: [POLL_RESPONSE_KIND], '#e': ids, since: now };
	const onEvent = (e: NostrEvent) => {
		const target = e.tags.find((t) => t[0] === 'e' && watched.has(t[1]))?.[1];
		if (target) addResponses(target, [e]);
	};
	if (live) live.update(filter);
	else {
		live = subscribe(filter, onEvent, { relays, withDefault: true });
		liveRelays = key;
	}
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
