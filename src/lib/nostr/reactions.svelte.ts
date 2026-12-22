import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import {
	relayHint,
	publish,
	fetchByRelay,
	readRelays,
	relayReachable,
	streamEvents,
	streamEventsWithStats,
	subscribe,
	withClientTag,
	type Subscription
} from './client';
import { isDeleted } from './deletions.svelte';
import { assertCanSign } from '../stores/readOnly';
import { relayKey } from './relays';
import { addressOf, isAddressable, reactionEmojiUrl, reactionTarget } from './tags';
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

/** 一覧（▽）を開いて全部取り終えたキー */
export const fullyLoaded = new SvelteSet<string>();

/**
 * 一覧（▽）の取得を打ち切るまでの時間。開いて待つものなので短めにする。
 * 届いた分はその場で出しているので、打ち切っても取れた分は見える。
 * 打ち切ったもの（返事の無いリレーがあったもの）は、次に開いたときに取り直して足す。
 * rx-nostr の eoseTimeout で、返事の無いリレーを待たずに終わったもの（timedOut は false、unanswered がある）も同じ
 */
export const SUMMARY_TIMEOUT = 4000;

/** 取れたイベントを、キーごとの一覧に足す（同じものは1つ、新しい順） */
export function mergeEvents(map: SvelteMap<string, NostrEvent[]>, key: string, events: NostrEvent[]) {
	if (events.length === 0) return;
	const byId = new Map<string, NostrEvent>();
	for (const e of [...(map.get(key) ?? []), ...events]) byId.set(e.id, e);
	map.set(key, [...byId.values()].sort((a, b) => b.created_at - a.created_at));
}

/** キー -> そのイベントのリポスト（kind:6 / 16） */
export const reposts = new SvelteMap<string, NostrEvent[]>();
const repostsRequested = new Set<string>();
/** リポストを取り終えたキー（取っている間は「読み込み中…」を出す） */
export const repostsLoaded = new SvelteSet<string>();

/** キー -> 自分のリポスト（kind:6 / 16）。タイムラインで「リポストした」と分かるようにする */
export const myReposts = new SvelteMap<string, NostrEvent[]>();
const myRepostIds = new Set<string>();

/** リポストが指しているもののキー（最初の e タグの ID と、記事などの a タグのアドレス） */
function repostKeys(event: NostrEvent): string[] {
	const keys = new Set<string>();
	const id = event.tags.find((t) => t[0] === 'e' && t[1])?.[1];
	if (id) keys.add(id);
	for (const t of event.tags) if (t[0] === 'a' && t[1]) keys.add(t[1]);
	return [...keys];
}

/** 自分のリポストを覚える（自分のものだけ渡す）。一覧（▽）を読み込み済みなら、そこにも足す */
export function addMyRepost(event: NostrEvent) {
	if ((event.kind !== 6 && event.kind !== 16) || myRepostIds.has(event.id)) return;
	myRepostIds.add(event.id);
	for (const key of repostKeys(event)) {
		myReposts.set(key, [...(myReposts.get(key) ?? []), event]);
		const list = reposts.get(key);
		if (list && !list.some((e) => e.id === event.id)) reposts.set(key, [event, ...list]);
	}
}

/** このキーのものを自分がリポストしているか（削除したリポストは数えない） */
export function repostedByMe(key: string): boolean {
	return (myReposts.get(key) ?? []).some((e) => !isDeleted(e));
}

/** このキーのものへの自分のリポストのうち、まだ削除していないもの（取り消すときに消す分） */
export function myLiveReposts(key: string): NostrEvent[] {
	return (myReposts.get(key) ?? []).filter((e) => !isDeleted(e));
}

/** ▽ を開いたときにリポストを取る（届いた分から出す） */
export async function loadReposts(event: NostrEvent) {
	const key = reactionKey(event);
	if (repostsRequested.has(key)) return;
	repostsRequested.add(key);
	repostsLoaded.delete(key);
	const filters: { kinds: number[]; '#e'?: string[]; '#a'?: string[] }[] = [
		{ kinds: [6, 16], '#e': [event.id] }
	];
	if (isAddressable(event)) filters.push({ kinds: [16], '#a': [key] });
	const { timedOut, unanswered } = await streamEventsWithStats(filters, (batch) => mergeEvents(reposts, key, batch), {
		timeout: SUMMARY_TIMEOUT
	});
	// 0件でも、取り終えたことが分かるように空の一覧を置く（自分のリポストを足す addMyRepost もこれを見る）
	if (!reposts.has(key)) reposts.set(key, []);
	repostsLoaded.add(key);
	if (timedOut || unanswered.length > 0) repostsRequested.delete(key);
}

/** キー -> そのイベントを引用している投稿（NIP-18 の q タグ） */
export const quotes = new SvelteMap<string, NostrEvent[]>();
const quotesRequested = new Set<string>();
/** 引用を取り終えたキー */
export const quotesLoaded = new SvelteSet<string>();

/** 引用として探す種類（通知の引用と同じ：投稿・チャンネルの書き込み・コメント） */
const QUOTE_KINDS = [1, 42, 1111];

/**
 * ▽ を開いたときに引用を取る。q タグで探すので、本文に nostr:nevent… を書いただけで
 * q タグの無い引用は、リレーに問い合わせる手段が無く出ない
 */
export async function loadQuotes(event: NostrEvent) {
	const key = reactionKey(event);
	if (quotesRequested.has(key)) return;
	quotesRequested.add(key);
	quotesLoaded.delete(key);
	// 記事などは、今の版の ID とアドレスの両方で引用されうる
	const refs = isAddressable(event) ? [event.id, key] : [event.id];
	// リレーが条件どおりに絞らなかったときに備えて、手元でも q タグを確かめる
	const isQuote = (e: NostrEvent) =>
		QUOTE_KINDS.includes(e.kind) && e.tags.some((t) => t[0] === 'q' && refs.includes(t[1]));
	const { timedOut, unanswered } = await streamEventsWithStats(
		{ kinds: QUOTE_KINDS, '#q': refs },
		(batch) => mergeEvents(quotes, key, batch.filter(isQuote)),
		{ timeout: SUMMARY_TIMEOUT }
	);
	if (!quotes.has(key)) quotes.set(key, []);
	quotesLoaded.add(key);
	if (timedOut || unanswered.length > 0) quotesRequested.delete(key);
}

// ---- 自分のリアクションとリポストだけ先に調べる（「付けた」「リポストした」と分かるようにするため。軽い） ----
const mineTracked = new Set<string>();
let mineQueue: string[] = [];
let mineTimer: ReturnType<typeof setTimeout> | undefined;
let minePubkey = '';

export function trackMine(key: string, me: string) {
	if (minePubkey !== me) {
		minePubkey = me;
		mineTracked.clear();
		myReposts.clear();
		myRepostIds.clear();
	}
	if (mineTracked.has(key)) return;
	mineTracked.add(key);
	mineQueue.push(key);
	clearTimeout(mineTimer);
	mineTimer = setTimeout(flushMine, 400);
}

async function flushMine() {
	const batch = mineQueue;
	mineQueue = [];
	const me = minePubkey;
	const ids = batch.filter((k) => !isAddressKey(k));
	const addresses = batch.filter(isAddressKey);
	for (let i = 0; i < Math.max(ids.length, addresses.length); i += 200) {
		const idPart = ids.slice(i, i + 200);
		const addressPart = addresses.slice(i, i + 200);
		const filters = [
			...(idPart.length ? [{ kinds: [7, 6, 16], authors: [me], '#e': idPart }] : []),
			...(addressPart.length ? [{ kinds: [7, 16], authors: [me], '#a': addressPart }] : [])
		];
		// 届いた分から色を付ける（全部のリレーの返事を待たない）
		await streamEvents(
			filters,
			(events) => {
				if (minePubkey !== me) return;
				for (const e of events) {
					if (e.pubkey !== me) continue;
					if (e.kind !== 7) addMyRepost(e);
				}
				addReactions(events.filter((e) => e.pubkey === me));
			},
			{ timeout: 6000 }
		);
		if (minePubkey !== me) return;
	}
}

const seen = new Set<string>();
const tracked = new Set<string>();
const trackedOrder: string[] = [];
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let live: Subscription | undefined;

export function addReaction(event: NostrEvent) {
	addReactions([event]);
}

/** まとめて足す。1件ずつ足すと、そのたびに一覧を作り直して画面も更新するので、リアクションの多い投稿で重い */
export function addReactions(events: readonly NostrEvent[]) {
	const added = new Map<string, NostrEvent[]>();
	for (const event of events) {
		if (event.kind !== 7 || seen.has(event.id)) continue;
		const keys = new Set<string>();
		const target = reactionTarget(event);
		if (target) keys.add(target);
		// NIP-25：アドレス指定のイベントへのリアクションは a タグも付く（最後の a が対象）
		const address = event.tags.filter((t) => t[0] === 'a' && t[1]).at(-1)?.[1];
		if (address) keys.add(address);
		if (keys.size === 0) continue;
		seen.add(event.id);
		for (const key of keys) {
			const list = added.get(key);
			if (list) list.push(event);
			else added.set(key, [event]);
		}
	}
	for (const [key, list] of added) reactions.set(key, [...(reactions.get(key) ?? []), ...list]);
}

/** 表示中のイベントのリアクションを数え始める（キーは reactionKey。まとめて問い合わせる） */
export function trackReactions(key: string) {
	if (tracked.has(key)) return;
	tracked.add(key);
	// 打ち切ったので取り直すときは、新着の購読の順番に二重に入れない
	if (!trackedOrder.includes(key)) trackedOrder.push(key);
	fullyLoaded.delete(key);
	queue.push(key);
	clearTimeout(timer);
	timer = setTimeout(flush, 50);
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
	/** 打ち切ったもの。次に ▽ を開いたときに取り直す */
	const retry = new Set<string>();
	for (let i = 0; i < ids.length; i += BATCH) {
		const part = ids.slice(i, i + BATCH);
		if (await fetchAllReactions({ '#e': part })) for (const k of part) retry.add(k);
	}
	for (let i = 0; i < addresses.length; i += BATCH) {
		const part = addresses.slice(i, i + BATCH);
		if (await fetchAllReactions({ '#a': part })) for (const k of part) retry.add(k);
	}
	for (const k of batch) {
		fullyLoaded.add(k);
		if (retry.has(k)) tracked.delete(k);
	}
}

/**
 * リアクションを取り切る。リレーごとに、続きがありそうなら（上限ぴったり返した・途中で打ち切った）
 * そのリレーが返した一番古い時刻から続きを聞く（リレーごとに続きの位置が違うので、まとめて1つの until にしない。
 * 一番古いところまで一気に飛ぶと、件数の多いリレーの途中が抜けるため。まとめたーで分かった問題）。
 *
 * 途中で打ち切ったリレーも続きを聞くのは、件数の多い投稿で、上限までの分を届け終わる前に時間切れになったリレーを
 * 「全部返した」と見誤らないようにするため（2026-11-22。打ち切りを4秒にしたら、リアクションが1000件以上ある投稿が
 * 300件台で止まるようになった。前はリレー全部の受信件数だけで続きを決めていた）。
 * 届いた分はページの終わりを待たずに足す。取り切れなかった（返事を終えないリレーがあった・ページの上限に達した）ら true
 */
async function fetchAllReactions(target: { '#e': string[] } | { '#a': string[] }): Promise<boolean> {
	let pending: { relay: string; until?: number }[] = readRelays()
		.filter(relayReachable)
		.map((relay) => ({ relay }));
	let incomplete = false;
	for (let page = 0; page < MAX_PAGES && pending.length > 0; page++) {
		const replies = await fetchByRelay(
			pending.map((p) => ({
				relay: p.relay,
				filters: [{ kinds: [7], ...target, limit: PAGE_LIMIT, ...(p.until !== undefined ? { until: p.until } : {}) }]
			})),
			{
				timeout: SUMMARY_TIMEOUT,
				onBatch: (batch) => {
					addReactions(batch.map((b) => b.event));
				}
			}
		);
		const next: typeof pending = [];
		for (const p of pending) {
			const reply = replies.get(relayKey(p.relay));
			const events = reply?.events ?? [];
			// 何も届かないまま時間切れになったリレーは、続きを聞いても待つだけなのであきらめる（次に開いたときに取り直す）
			if (events.length === 0) {
				if (!reply?.finished) incomplete = true;
				continue;
			}
			if (reply?.finished && events.length < PAGE_LIMIT) continue;
			const oldest = Math.min(...events.map((e) => e.created_at));
			const progressed = p.until === undefined || oldest < p.until;
			// 返事を終えないまま、前より古いものを返さなくなったリレー（EOSE を返さないリレーなど）は、そこでやめる
			if (!reply?.finished && !progressed && events.length < PAGE_LIMIT) {
				incomplete = true;
				continue;
			}
			// 同じ秒に上限以上あると進めなくなるので、そのときは1秒だけ戻す
			next.push({ relay: p.relay, until: p.until !== undefined && oldest >= p.until ? p.until - 1 : oldest });
		}
		pending = next;
	}
	return incomplete || pending.length > 0;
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

/**
 * 見た目が同じリアクションを同じものとして数えるためのキー。
 * - 「+」と空（いいね）と「⭐」は、どれも ⭐ で表示するので同じ。「-」と「👎」も同じ
 * - 異体字セレクタ（U+FE0F / U+FE0E）だけが違うもの（「❤」と「❤️」など）は同じ
 * - カスタム絵文字は画像の URL が同じなら同じ（名前が違っても同じ画像）
 */
export function reactionGroupKey(content: string, emojiUrl?: string): string {
	if (emojiUrl) return `emoji|${emojiUrl}`;
	const c = (content === '' ? '+' : content).replace(/[\uFE0E\uFE0F]/g, '');
	if (c === '+' || c === '\u2B50') return '+';
	if (c === '-' || c === '\u{1F44E}') return '-';
	return c;
}

export function groupReactions(list: NostrEvent[]): ReactionGroup[] {
	const groups = new Map<string, ReactionGroup>();
	for (const e of list) {
		const content = e.content === '' ? '+' : e.content;
		const emojiUrl = reactionEmojiUrl(e);
		const key = reactionGroupKey(content, emojiUrl);
		const g = groups.get(key);
		if (!g) {
			groups.set(key, { key, content: key === '+' ? '+' : content, emojiUrl, events: [e] });
			continue;
		}
		g.events.push(e);
		// 表示には絵文字として出る方（異体字セレクタ付き）を使う
		if (!emojiUrl && key !== '+' && !g.content.includes('\uFE0F') && content.includes('\uFE0F')) {
			g.content = content;
		}
	}
	return [...groups.values()].sort((a, b) => b.events.length - a.events.length);
}

/** 同じリアクションをもう付けているか（見た目が同じものは同じとみなす） */
export function sameReaction(event: NostrEvent, choice: ReactionChoice): boolean {
	const content = event.content === '' ? '+' : event.content;
	if (choice.emoji) {
		return reactionGroupKey(content, reactionEmojiUrl(event)) === reactionGroupKey('', choice.emoji.url);
	}
	return reactionGroupKey(content, reactionEmojiUrl(event)) === reactionGroupKey(choice.content);
}

/** NIP-25 のリアクションを送る。リアクション（kind:7）自体にも送れる */
export async function react(target: NostrEvent, choice: ReactionChoice): Promise<NostrEvent> {
	assertCanSign('reaction');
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
	const event = await publish({ kind: 7, content, tags: withClientTag(tags) });
	addReaction(event);
	return event;
}
