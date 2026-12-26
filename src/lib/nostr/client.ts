import {
	createRxBackwardReq,
	createRxForwardReq,
	createRxNostr,
	nip07Signer,
	type EventPacket,
	type LazyFilter
} from 'rx-nostr';
import { verifier } from '@rx-nostr/crypto';
import type { EventParams, NostrEvent, RelayConfig } from './types';
import { isPublicRelayUrl, relayKey } from './relays';
import { trimOldest } from './bounded';
import { cachedVerifier } from './verifyCache';
import { firstThenNewer, type EarlyLatest } from './latest';
import { askSigner } from './signerQueue';
import { assertCanSign } from '../stores/readOnly';
import { settings } from '../stores/settings.svelte';
import { createLiveWebSocket } from './liveSocket';
import { t } from '../i18n';

export type { LazyFilter };

/**
 * 1つの REQ に入れる検索（NIP-50 の search 付き）フィルタの上限。
 * nostr.wine は7つ以上だと「only six search filters are permitted in a single request」で何も返さず、
 * search.nos.today は 20 で「too many filters」で閉じる（2026-12-04 に試した）。OR・kind ごとに分けると超えるので、REQ を分ける
 */
export const MAX_SEARCH_FILTERS_PER_REQ = 6;

/** フィルタを、検索フィルタが上限を超えないよう REQ ごとの組に分ける（検索でないフィルタは1つ目の組にまとめる） */
export function splitSearchFilters(filters: LazyFilter | LazyFilter[]): LazyFilter[][] {
	const list = Array.isArray(filters) ? filters : [filters];
	const search = list.filter((f) => typeof f.search === 'string');
	if (search.length <= MAX_SEARCH_FILTERS_PER_REQ) return [list];
	const groups: LazyFilter[][] = [];
	const plain = list.filter((f) => typeof f.search !== 'string');
	for (let i = 0; i < search.length; i += MAX_SEARCH_FILTERS_PER_REQ) {
		groups.push(search.slice(i, i + MAX_SEARCH_FILTERS_PER_REQ));
	}
	if (plain.length) groups[0] = [...plain, ...groups[0]];
	return groups;
}

const HEX64 = /^[0-9a-f]{64}$/;
/** 値が 16進64桁でなければならない条件（NIP-01 の ID・公開鍵と、NIP-22 の E・P） */
const HEX_FIELDS = ['ids', 'authors', '#e', '#p', '#E', '#P'] as const;

/**
 * 条件から、ID・公開鍵として正しくない値を除く。値が1つも残らない条件は、その条件ごと除く。
 * ID・公開鍵には、ほかの人の投稿のタグに書かれた値がそのまま入る。strfry など多くのリレーは、
 * 1つでも正しくない値があると REQ 全体を断るので、まとめて聞いたほかの人の名前・投稿まで取れなくなっていた
 * （2026-12-22、宛先が壊れた返信が1件あるだけで、ホームの名前がほとんど出なかった）
 */
export function validFilters(filters: LazyFilter | LazyFilter[]): LazyFilter[] {
	const out: LazyFilter[] = [];
	for (const f of Array.isArray(filters) ? filters : [filters]) {
		let next = f;
		let none = false;
		for (const key of HEX_FIELDS) {
			const values = f[key];
			if (!values?.length) continue;
			const ok = values.filter((v) => HEX64.test(v));
			if (ok.length === values.length) continue;
			if (ok.length === 0) none = true;
			next = { ...next, [key]: ok };
		}
		if (!none) out.push(next);
	}
	return out;
}

export const rxNostr = createRxNostr({
	// 同じイベントを何度も確かめない（読み込みリレーの数だけ届くため。verifyCache.ts）
	verifier: cachedVerifier(verifier as (event: NostrEvent) => Promise<boolean>) as typeof verifier,
	connectionStrategy: 'lazy-keep',
	// 応答の遅いリレーを待ちすぎない（まとめたーと同じ 4 秒）
	eoseTimeout: 4_000,
	okTimeout: 15_000,
	// 黙って死んだ接続（close が来ないまま、送っても届かない）に気づいてつなぎ直す（liveSocket.ts）。
	// PWA を裏に回したあとなどにこうなると、rx-nostr は「つながっている」のままつなぎ直さず、問い合わせは
	// 返事が無いまま時間切れになり、引っ張って更新しても直らず、アプリを落として開き直すまで読めなかった
	// （2026-12-05 にユーザーから、割とよく起きると聞いた。他人のリレーリストが「見つかりません」になった）。
	// 検索など返事に時間のかかる問い合わせもあるので、すぐには切らず、確かめる問い合わせにも返事が無いときだけ切る
	...(typeof WebSocket === 'undefined'
		? {}
		: { websocketCtor: createLiveWebSocket(WebSocket, undefined, { probeBeforeKill: true, settleIdleClose: true }) })
});

/**
 * 使い終わったリレーを切る。rx-nostr は、既定でないリレー（引用のヒント・ほかの人の書き込みリレーなど）を、使い終わって
 * 10秒たつと切るが、その時につながっていなければ何もしない。つながるのに10秒より長くかかった・使い終わったあとに
 * 落ちて10秒より後につなぎ直せた接続は、もう使わないのにそのまま残り続けていた（2026-12-22）。
 * そこで、つながるたびに「使っていなければ10秒後に切る」をかけ直す（使っているもの・既定のリレーは切られない。
 * rx-nostr の中の resetConnection。無くなっていたら何もしない）
 */
rxNostr.createConnectionStateObservable().subscribe(({ from, state }) => {
	if (state === 'connected') connectionOf(from)?.resetConnection?.();
});

/**
 * イベントID -> 受け取ったリレー（届いた順。同じリレーは1回）。リレーヒントと「受け取ったリレー」の表示に使う。
 * 自分が送ったものは、受け付けたリレーも入れる
 */
const seenOn = new Map<string, string[]>();
/** seenOn に覚えておくイベントの数（届いたイベント全部が入るので、超えたら古く入れたものから忘れる） */
const SEEN_MAX = 20_000;

/** 検索リレーは ID 指定の取得に応じないことがあるので、リレーヒントには使わない */
function isSearchRelay(url: string): boolean {
	const key = relayKey(url);
	return settings.searchRelays.some((r) => relayKey(r) === key);
}

/** リレーヒント：受け取ったリレーのうち最初の、検索リレーでないもの */
export function relayHint(id: string): string {
	return seenOn.get(id)?.find((url) => !isSearchRelay(url)) ?? '';
}

/** このイベントを受け取ったリレー（届いた順）。自分が送ったものは受け付けたリレーも */
export function seenRelays(id: string): string[] {
	return [...(seenOn.get(id) ?? [])];
}

function addSeen(id: string, url: string) {
	if (!url) return;
	const list = seenOn.get(id);
	if (!list) {
		seenOn.set(id, [url]);
		trimOldest(seenOn, SEEN_MAX);
	} else if (!list.some((u) => relayKey(u) === relayKey(url))) list.push(url);
}

function remember(packet: EventPacket) {
	addSeen(packet.event.id, packet.from);
}

export function setRelays(relays: RelayConfig[]) {
	rxNostr.setDefaultRelays(relays);
}

export function readRelays(): string[] {
	return Object.values(rxNostr.getDefaultRelays())
		.filter((r) => r.read)
		.map((r) => r.url);
}

export function writeRelays(): string[] {
	return Object.values(rxNostr.getDefaultRelays())
		.filter((r) => r.write)
		.map((r) => r.url);
}

/** 自分で設定したリレー（既定のリレー〈自分のリレーリスト。ログインしていなければ予備のリレー〉と、設定の検索・インデックス・予備・グローバルのリレー） */
function isOwnRelay(url: string): boolean {
	const key = relayKey(url);
	const own = [
		...Object.values(rxNostr.getDefaultRelays()).map((r) => r.url),
		...settings.searchRelays,
		...settings.indexRelays,
		...settings.fallbackRelays,
		...settings.globalRelays,
		...settings.globalExtraRelays
	];
	return own.some((r) => relayKey(r) === key);
}

/**
 * このリレーにつないでよいか。自分で設定したリレーはそのまま。ほかの人が書いたもの（リレーヒント・ほかの人の
 * リレーリストなど）は wss:// の公開ホストだけ（ws:// や localhost・内部のアドレスにはつながない。relays.ts の isPublicRelayUrl）
 */
export function canConnectRelay(url: string): boolean {
	return isPublicRelayUrl(url) || isOwnRelay(url);
}

/** つないでよいリレーだけ残す（canConnectRelay） */
export function usableRelays(urls: readonly string[]): string[] {
	return urls.filter(canConnectRelay);
}

/**
 * 問い合わせの relays を、つないでよいものだけにする。
 * 全部外れて既定のリレーも使わないなら null（問い合わせる先が無い。既定のリレーに聞きに行かない）
 */
function safeQuery<T extends QueryOptions>(opts: T): T | null {
	if (!opts.relays || opts.relays.length === 0) return opts;
	const relays = usableRelays(opts.relays);
	if (relays.length === opts.relays.length) return opts;
	if (relays.length === 0 && !opts.withDefault) return null;
	return { ...opts, relays };
}

interface QueryOptions {
	/** 指定するとそのリレーだけに問い合わせる */
	relays?: string[];
	/** relays に加えて既定の読み込みリレーも使う */
	withDefault?: boolean;
	timeout?: number;
}

interface FetchOptions extends QueryOptions {
	/**
	 * 新しいイベントが届くたびに、それまでに届いたもの（ID -> イベント）を渡して呼ぶ。
	 * true を返したら、ほかのリレーの返事を待たずに終える。
	 * ID 指定の取得で、探していたものが全部届いたときに使う（ID が同じなら中身も同じなので、ほかを待つ意味が無い）
	 */
	done?: (received: ReadonlyMap<string, NostrEvent>) => boolean;
	/** 中止したら、リレーへの購読を閉じて（送りきれていない条件も送らずに）、それまでに届いたものを返して終える */
	signal?: AbortSignal;
}

function useOptions(opts: QueryOptions) {
	if (!opts.relays || opts.relays.length === 0) return undefined;
	return { on: { relays: opts.relays, defaultReadRelays: !!opts.withDefault } };
}

/** リレーごとの受信件数と最古の created_at */
export type RelayStats = Map<string, { count: number; oldest: number }>;

/** 過去のイベントを取得する（全リレーのEOSEかタイムアウトで終わる） */
export function fetchEvents(
	filters: LazyFilter | LazyFilter[],
	opts: FetchOptions = {}
): Promise<NostrEvent[]> {
	return fetchEventsWithStats(filters, opts).then((r) => r.events);
}

/**
 * fetchEvents と同じだが、届いたものを少しずつ onBatch に渡す（全リレーの返事を待たずに表示するため）
 */
export function streamEvents(
	filters: LazyFilter | LazyFilter[],
	onBatch: (events: NostrEvent[]) => void,
	opts: FetchOptions = {}
): Promise<NostrEvent[]> {
	return streamEventsWithStats(filters, onBatch, opts).then((r) => r.events);
}

/** streamEvents と同じ。加えてリレーごとの件数・最古時刻と、時間切れで終えたかを返す */
export function streamEventsWithStats(
	filters: LazyFilter | LazyFilter[],
	onBatch: (events: NostrEvent[]) => void,
	opts: FetchOptions = {}
): Promise<FetchResult> {
	let buffer: NostrEvent[] = [];
	let timer: ReturnType<typeof setTimeout> | undefined;
	const flush = () => {
		timer = undefined;
		if (buffer.length === 0) return;
		const batch = buffer;
		buffer = [];
		onBatch(batch);
	};
	return fetchEventsWithStats(filters, {
		...opts,
		onEvent: (e) => {
			buffer.push(e);
			timer ??= setTimeout(flush, 120);
		}
	}).then((r) => {
		clearTimeout(timer);
		flush();
		return r;
	});
}

export interface FetchResult {
	events: NostrEvent[];
	stats: RelayStats;
	/** 全部のリレーの返事（EOSE）がそろう前に、timeout で打ち切った */
	timedOut: boolean;
	/**
	 * 問い合わせたのに返事（EOSE・CLOSED）が来なかったリレー。
	 * rx-nostr の eoseTimeout は、ほかの購読のイベントが途切れたときに、返事の無いリレーを待たずに問い合わせを終える
	 * （回線が不安定なときなど）。そのときも timedOut は false になるので、「無かった」のか「返事が無かった」のかはこちらで見る
	 */
	unanswered: string[];
}

let fetchSeq = 0;

/** 問い合わせる先のリレー（useOptions と同じ決め方。relays が無ければ既定の読み込みリレー） */
function askedRelays(opts: QueryOptions): string[] {
	const own = opts.relays ?? [];
	const all = [...own, ...(own.length === 0 || opts.withDefault ? readRelays() : [])];
	return [...new Map(all.map((r) => [relayKey(r), r])).values()];
}

/** fetchEvents と同じ。加えてリレーごとの件数・最古時刻を返す（ページングの判断用） */
export function fetchEventsWithStats(
	filters: LazyFilter | LazyFilter[],
	options: FetchOptions & { onEvent?: (event: NostrEvent) => void } = {}
): Promise<FetchResult> {
	const opts = safeQuery(options);
	const valid = validFilters(filters);
	if (!opts || valid.length === 0) {
		return Promise.resolve({ events: [], stats: new Map(), timedOut: false, unanswered: [] });
	}
	return new Promise((resolve) => {
		const id = `okra-fetch-${++fetchSeq}`;
		const req = createRxBackwardReq(id);
		const events = new Map<string, NostrEvent>();
		const stats: RelayStats = new Map();
		const answered = new Set<string>();
		const asked = askedRelays(opts);
		wakeRelays(asked);
		// 全部のリレーが返事を終えたか、つながらない（落ちている・断られた）なら、timeout を待たずに終える。
		// 落ちたリレーは EOSE を返さないので、これが無いと保存などのたびに数秒待たされる（2026-12-04）
		let ready = false;
		const settled = () => ready && asked.every((r) => answered.has(relayKey(r)) || !relayReachable(r));
		const stopListening = onRelayFinished(id, (from) => {
			answered.add(relayKey(from));
			if (settled()) finish();
		});
		const states = rxNostr.createConnectionStateObservable().subscribe(() => {
			if (settled()) finish();
		});
		let finished = false;
		const onAbort = () => finish();
		const finish = (timedOut = false) => {
			if (finished) return;
			finished = true;
			clearTimeout(timer);
			stopListening();
			states.unsubscribe();
			opts.signal?.removeEventListener('abort', onAbort);
			sub?.unsubscribe();
			const unanswered = asked.filter((r) => !answered.has(relayKey(r)));
			resolve({ events: [...events.values()], stats, timedOut, unanswered });
		};
		// rx-nostr の eoseTimeout は、ほかの購読も含めてイベントが途切れたときにしか効かない
		// （全部の購読で共有している流れに掛かっているため）。EOSE を返さないリレーがあると、ここまで待つ
		const timer = setTimeout(() => finish(true), opts.timeout ?? 12_000);
		const sub = rxNostr.use(req, useOptions(opts)).subscribe({
			next: (packet) => {
				remember(packet);
				const st = stats.get(packet.from) ?? { count: 0, oldest: Infinity };
				st.count++;
				st.oldest = Math.min(st.oldest, packet.event.created_at);
				stats.set(packet.from, st);
				if (!events.has(packet.event.id)) {
					events.set(packet.event.id, packet.event as NostrEvent);
					opts.onEvent?.(packet.event as NostrEvent);
					if (opts.done?.(events)) finish();
				}
			},
			// fetchByRelay と同じく、EOSE が全メッセージの流れに届くのを待ってから終える（unanswered を正しくする）
			complete: () => setTimeout(() => finish(), 0),
			error: () => finish()
		});
		if (opts.signal?.aborted) return finish();
		opts.signal?.addEventListener('abort', onAbort);
		// 検索フィルタが多いときは REQ を分ける（backward の req は emit ごとに別の REQ になる）
		for (const group of splitSearchFilters(valid)) req.emit(group);
		req.over();
		ready = true;
		if (settled()) finish();
	});
}

/** 1つのリレーへの問い合わせ（リレーごとに条件が違う） */
export interface RelayQuery {
	relay: string;
	filters: LazyFilter[];
}

/** 1つのリレーからの返事 */
export interface RelayReply {
	/** EOSE（か CLOSED）が届いた。届かずに時間切れになったものは途中で切れている */
	finished: boolean;
	events: NostrEvent[];
}

let relayQuerySeq = 0;

// どのリレーが返事を終えたか（EOSE・CLOSED）は use() の流れに出てこないので、全部のメッセージから見る。
// fetchByRelay のたびに全メッセージを購読すると同時に呼ばれた分だけ処理が増えるので、購読は1本にして
// 購読ID（"okra-page-N:..." の N まで）ごとの受け取り先へ振り分ける
const finishListeners = new Map<string, (from: string) => void>();
let messageSub: { unsubscribe(): void } | undefined;

function onRelayFinished(id: string, listener: (from: string) => void): () => void {
	messageSub ??= rxNostr.createAllMessageObservable().subscribe((packet) => {
		if (packet.type !== 'EOSE' && packet.type !== 'CLOSED') return;
		finishListeners.get(packet.subId.split(':', 1)[0])?.(packet.from);
	});
	finishListeners.set(id, listener);
	return () => {
		finishListeners.delete(id);
	};
}

/**
 * リレーごとに別の条件で過去のイベントを取る（タイムラインを古い方へ読み進めるとき、
 * リレーごとに続きの位置が違うため）。結果は relayKey ごとの返事。
 * onBatch を渡すと、届いたものを少しずつ（どのリレーから届いたかと一緒に）渡す
 */
export function fetchByRelay(
	queries: RelayQuery[],
	opts: {
		timeout?: number;
		onBatch?: (batch: { relay: string; event: NostrEvent }[]) => void;
	} = {}
): Promise<Map<string, RelayReply>> {
	const replies = new Map<string, RelayReply>();
	// ほかの人が書いた、つながないリレーには問い合わせない（canConnectRelay）
	queries = queries
		.filter((q) => canConnectRelay(q.relay))
		.map((q) => ({ ...q, filters: validFilters(q.filters) }))
		.filter((q) => {
			if (q.filters.length > 0) return true;
			// 聞けることが何も無い（正しい ID・公開鍵が1つも無い）：何も無かったのと同じ
			replies.set(relayKey(q.relay), { finished: true, events: [] });
			return false;
		});
	if (queries.length === 0) return Promise.resolve(replies);
	return new Promise((resolve) => {
		const id = `okra-page-${++relayQuerySeq}`;
		const replyOf = (from: string) => {
			const key = relayKey(from);
			let r = replies.get(key);
			if (!r) {
				r = { finished: false, events: [] };
				replies.set(key, r);
			}
			return r;
		};
		let buffer: { relay: string; event: NostrEvent }[] = [];
		let flushTimer: ReturnType<typeof setTimeout> | undefined;
		const flush = () => {
			flushTimer = undefined;
			if (buffer.length === 0) return;
			const batch = buffer;
			buffer = [];
			opts.onBatch?.(batch);
		};
		// 全部のリレーが返事を終えたか、つながらない（落ちている）なら、timeout を待たずに終える
		let ready = false;
		const settled = () =>
			ready && queries.every((q) => replies.get(relayKey(q.relay))?.finished || !relayReachable(q.relay));
		const stopListening = onRelayFinished(id, (from) => {
			replyOf(from).finished = true;
			if (settled()) finish();
		});
		const states = rxNostr.createConnectionStateObservable().subscribe(() => {
			if (settled()) finish();
		});
		let finished = false;
		const finish = () => {
			if (finished) return;
			finished = true;
			clearTimeout(timer);
			clearTimeout(flushTimer);
			flush();
			stopListening();
			states.unsubscribe();
			sub?.unsubscribe();
			resolve(replies);
		};
		const timer = setTimeout(finish, opts.timeout ?? 12_000);
		wakeRelays(queries.map((q) => q.relay));
		const req = createRxBackwardReq(id);
		let sub: { unsubscribe(): void } | undefined;
		sub = rxNostr.use(req).subscribe({
			next: (packet) => {
				remember(packet);
				const event = packet.event as NostrEvent;
				replyOf(packet.from).events.push(event);
				if (opts.onBatch) {
					buffer.push({ relay: packet.from, event });
					flushTimer ??= setTimeout(flush, 120);
				}
			},
			// rx-nostr は EOSE を受けると、全メッセージの流れ（onRelayFinished）に出すより先に、この購読を終えることがある。
			// すぐ終えると「返事を終えた」の印が付かず、リレーが途中で切れた扱いになる。2回続くとそのリレーには
			// もう聞かなくなり、下まで来ても続きを読まずに「もっと見る」で止まっていた（12-07 のぞく TL で毎回）。
			// なので、同じ流れの EOSE が届くのを待ってから終える
			complete: () => setTimeout(finish, 0),
			error: finish
		});
		for (const q of queries) {
			for (const group of splitSearchFilters(q.filters)) req.emit(group, { relays: [q.relay] });
		}
		req.over();
		ready = true;
		if (settled()) finish();
	});
}

/**
 * 問い合わせる前に、つなぎ直しをあきらめて止まっている（error）リレーをつなぎ直す。
 * rx-nostr は切れたリレーに5回までつなぎ直し、だめだと error のまま止まる。そのリレーに送る REQ は
 * ためられるだけで送られず、問い合わせはすぐ「返事なし」で終わる。既定の読み込みリレーは reviveRelays で
 * つなぎ直しているが、インデックスリレー（purplepag.es など）・検索リレー・人の書き込みリレーは
 * reconnect() が使えず、ページを開き直すまでずっと止まっていた。PWA を裏に回してスリープすると起きやすく、
 * リレーリスト（kind:10002）が取れずにプロフィールの投稿が出なかった（2026-12-05）。
 * 既定の読み込みリレーでないものは reconnect() が使えないので、rx-nostr の中の接続を直接つなぎ直す
 * （rx-nostr 3.7 の connections と connectManually。無くなっていたら何もしない）
 */
const WAKE_MIN_GAP = 10_000;
const woken = new Map<string, number>();

export function wakeRelays(urls: Iterable<string>) {
	const now = Date.now();
	for (const url of urls) {
		if (rxNostr.getRelayStatus(url)?.connection !== 'error') continue;
		const key = relayKey(url);
		if (now - (woken.get(key) ?? -Infinity) < WAKE_MIN_GAP) continue;
		woken.set(key, now);
		trimOldest(woken, 500);
		try {
			const def = Object.values(rxNostr.getDefaultRelays()).find((r) => relayKey(r.url) === key);
			if (def?.read) rxNostr.reconnect(def.url);
			else connectionOf(url)?.connectManually?.();
		} catch {
			// つなぎ直せなくても問い合わせは続ける（そのリレーは返事なしで終わる）
		}
	}
}

interface InnerConnection {
	connectManually?: () => void;
	resetConnection?: () => void;
}

/** rx-nostr の中の、リレーごとの接続（公開されていないので、無ければ undefined） */
function connectionOf(url: string): InnerConnection | undefined {
	const connections = (rxNostr as unknown as { connections?: { get(url: string): unknown } }).connections;
	const conn = connections?.get?.(url);
	return conn && typeof conn === 'object' ? (conn as InnerConnection) : undefined;
}

/** 問い合わせてすぐ返事が来うる状態か（つなぎ直しを待っている・あきらめたリレーは false） */
export function relayReachable(url: string): boolean {
	const state = rxNostr.getRelayStatus(url)?.connection;
	return (
		state === undefined ||
		state === 'initialized' ||
		state === 'connecting' ||
		state === 'connected' ||
		state === 'dormant'
	);
}

// ---- つながらなくなったリレーをつなぎ直す ----
// rx-nostr は切れたリレーに自動で5回まで（約30秒）つなぎ直すが、それでもだめだと「error」のまま止まり、
// reconnect() を呼ぶまで新着も過去分も届かない（地下鉄・スリープ・リレーの再起動などで起きる）。
// そこで、画面に戻ったとき・通信が戻ったときと、定期的に（間隔をだんだん延ばして）つなぎ直す。
// つながると rx-nostr が新着の購読を送り直すので、切れている間の投稿も届く。

/** 定期的につなぎ直すときの最初の間隔と最大の間隔 */
const REVIVE_FIRST = 30_000;
const REVIVE_MAX = 10 * 60_000;
/** 画面に戻ったとき・通信が戻ったときでも、続けざまにはつなぎ直さない */
const REVIVE_MIN_GAP = 10_000;

const revival = new Map<string, { tries: number; next: number; last: number }>();

function reviveRelays(urgent: boolean) {
	const now = Date.now();
	for (const { url, read } of Object.values(rxNostr.getDefaultRelays())) {
		// reconnect() は既定の読み込みリレーにだけ使える。閉じるときに「もうつながないで」（4000）と言われたもの（rejected）はそのまま
		if (!read || rxNostr.getRelayStatus(url)?.connection !== 'error') continue;
		const key = relayKey(url);
		const st = revival.get(key) ?? { tries: 0, next: 0, last: 0 };
		if (now - st.last < REVIVE_MIN_GAP) continue;
		if (!urgent && now < st.next) continue;
		st.last = now;
		st.next = now + Math.min(REVIVE_FIRST * 2 ** st.tries, REVIVE_MAX);
		st.tries++;
		revival.set(key, st);
		try {
			rxNostr.reconnect(url);
		} catch {
			// 既定の読み込みリレーでなくなった
		}
	}
}

/** リレーにつながるたびに（つなぎ直したときも）呼ぶ */
export function onRelayConnected(listener: (url: string) => void): void {
	rxNostr.createConnectionStateObservable().subscribe(({ from, state }) => {
		if (state === 'connected') listener(from);
	});
}

/** つながらなくなったリレーの見張りを始める。止める関数を返す */
export function watchRelayConnections(): () => void {
	const states = rxNostr.createConnectionStateObservable().subscribe(({ from, state }) => {
		if (state === 'connected') revival.delete(relayKey(from));
	});
	const onVisible = () => {
		if (document.visibilityState === 'visible') reviveRelays(true);
	};
	const onOnline = () => reviveRelays(true);
	document.addEventListener('visibilitychange', onVisible);
	window.addEventListener('online', onOnline);
	const timer = setInterval(() => {
		if (document.visibilityState === 'visible') reviveRelays(false);
	}, 10_000);
	return () => {
		states.unsubscribe();
		document.removeEventListener('visibilitychange', onVisible);
		window.removeEventListener('online', onOnline);
		clearInterval(timer);
	};
}

/** 置き換え可能イベントの最新版を1件取得する */
export async function fetchLatest(
	filter: LazyFilter,
	opts: QueryOptions = {}
): Promise<NostrEvent | undefined> {
	const events = await fetchEvents(filter, opts);
	return events.sort((a, b) => b.created_at - a.created_at)[0];
}

/**
 * fetchLatest と同じものを探すが、最初の1件が届いたら first を返す（ほかのリレーの返事を待たない）。
 * 問い合わせはそのまま続け、それより新しい版が届くたびに onNewer に渡す（古いリレーの版が先に届いたときのため）。
 * 1件も届かなければ、今までどおり全部のリレーの返事か timeout まで待つ
 */
export function fetchLatestEarly(
	filter: LazyFilter,
	opts: QueryOptions & { onNewer?: (event: NostrEvent) => void } = {}
): EarlyLatest {
	const { onNewer, ...query } = opts;
	return firstThenNewer((onEvent) => fetchEventsWithStats(filter, { ...query, onEvent }), onNewer);
}

export interface Subscription {
	/** フィルタを差し替える */
	update(filters: LazyFilter | LazyFilter[]): void;
	close(): void;
}

/**
 * つなぎ直したときに頼み直す since を、最後に受け取った投稿の時刻からこれだけ前にする（時計のずれ・届く順の前後の分）
 */
export const RESUME_MARGIN_SEC = 5 * 60;

/**
 * 新着の購読の since を、つなぎ直したときに「最後に受け取ったところから」になるようにする。
 * rx-nostr はつなぎ直すと同じ REQ を送り直すので、since が数のままだと、購読を始めた時刻からの分を
 * リレーの上限（500件ほど）まで毎回受け取り直していた（スマホで画面に戻るたび。2026-12-04）。
 * since を関数にすると、rx-nostr は送る直前にそのつど求め直す。始めた時刻より前にはしない。
 * 未来の時刻の投稿で先へ進みすぎないよう、今より先にはしない
 */
export function resumableSince(
	filters: LazyFilter[],
	newest: () => number,
	now: () => number = () => Math.floor(Date.now() / 1000)
): LazyFilter[] {
	return filters.map((f) => {
		const start = f.since;
		if (typeof start !== 'number') return f;
		return { ...f, since: () => Math.max(start, Math.min(newest(), now()) - RESUME_MARGIN_SEC) };
	});
}

/** つないでいるリレーが切れたあと、つなぎ直しの REQ を送り終えるまで待つ時間 */
const RESUME_SETTLE_MS = 10_000;

/**
 * 新着の購読の「どこから頼み直すか」を覚える。
 * 受け取ったいちばん新しい時刻（newest）は購読ぜんたいで1つなので、それだけだと、
 * 先につなぎ直したリレーが新着を届けたあとに遅れてつなぎ直したリレーは、切れていたあいだの分を頼まない
 * （そのリレーにしか無い通知を取りこぼす。スマホで画面に戻ったときなど。2026-12-07）。
 * そこで、リレーが切れたときの newest を覚えておき、つなぎ直しが済むまではいちばん古いものから頼む
 */
export class ResumePoint {
	newest = 0;
	/** relayKey -> 切れたときの newest */
	#dropped = new Map<string, number>();

	saw(createdAt: number) {
		if (createdAt > this.newest) this.newest = createdAt;
	}

	/** リレーが切れた（すでに覚えていれば、最初に切れたときのまま） */
	drop(key: string) {
		if (!this.#dropped.has(key)) this.#dropped.set(key, this.newest);
	}

	/** つなぎ直しが済んだ・あきらめた */
	settle(key: string) {
		this.#dropped.delete(key);
	}

	/** 頼み直す基準の時刻 */
	base(): number {
		let base = this.newest;
		for (const v of this.#dropped.values()) if (v < base) base = v;
		return base;
	}
}

/** 新着を購読し続ける */
export function subscribe(
	filters: LazyFilter | LazyFilter[] | null,
	onEvent: (event: NostrEvent) => void,
	options: QueryOptions = {}
): Subscription {
	const opts = safeQuery(options);
	// 問い合わせる先が無い（ほかの人が書いた、つながないリレーだけだった）
	if (!opts) return { update() {}, close() {} };
	const seen = new Set<string>();
	/** この購読で受け取ったいちばん新しい created_at と、切れたリレーの分（つなぎ直すときの since に使う） */
	const resume = new ResumePoint();
	const asked = new Set(askedRelays(opts).map(relayKey));
	const settleTimers = new Map<string, ReturnType<typeof setTimeout>>();
	const states = rxNostr.createConnectionStateObservable().subscribe(({ from, state }) => {
		const key = relayKey(from);
		if (!asked.has(key)) return;
		clearTimeout(settleTimers.get(key));
		settleTimers.delete(key);
		if (state === 'waiting-for-retrying' || state === 'retrying') resume.drop(key);
		else if (state === 'connected') {
			// つながった直後に REQ を送り直すので、それが済むまでは切れたときの分を残す
			settleTimers.set(
				key,
				setTimeout(() => {
					settleTimers.delete(key);
					resume.settle(key);
				}, RESUME_SETTLE_MS)
			);
		} else if (state !== 'connecting') resume.settle(key);
	});
	// forward の req は emit で REQ を置き換えるので、検索フィルタが多いときは req を組の数だけ持つ
	let subs: { req: ReturnType<typeof createRxForwardReq>; sub: { unsubscribe(): void } }[] = [];
	const open = () => {
		wakeRelays(askedRelays(opts));
		const req = createRxForwardReq();
		const sub = rxNostr.use(req, useOptions(opts)).subscribe({
			next: (packet) => {
				remember(packet);
				resume.saw(packet.event.created_at);
				if (seen.has(packet.event.id)) return;
				seen.add(packet.event.id);
				onEvent(packet.event as NostrEvent);
			}
		});
		return { req, sub };
	};
	const emit = (f: LazyFilter | LazyFilter[]) => {
		const valid = validFilters(f);
		const groups = valid.length > 0 ? splitSearchFilters(valid) : [];
		while (subs.length > groups.length) subs.pop()!.sub.unsubscribe();
		while (subs.length < groups.length) subs.push(open());
		groups.forEach((g, i) => subs[i].req.emit(resumableSince(g, () => resume.base())));
	};
	subs.push(open());
	if (filters) emit(filters);
	return {
		update: emit,
		close: () => {
			for (const s of subs) s.sub.unsubscribe();
			subs = [];
			states.unsubscribe();
			for (const t of settleTimers.values()) clearTimeout(t);
			settleTimers.clear();
		}
	};
}

const signer = nip07Signer();

/** localStorage の debug:dryrun が '1' なら署名だけして送らない（まとめたーと同じ仕組み） */
function isDryRun(): boolean {
	try {
		return localStorage.getItem('debug:dryrun') === '1';
	} catch {
		return false;
	}
}

/**
 * 置き換え可能イベントの created_at。リレーには created_at が新しい方が残るので、
 * 取得した最新版（や時計が進んでいる別端末の保存）と同じ秒・それ以前にならないようにする。
 */
export function replaceableCreatedAt(latest?: { created_at: number }): number {
	return Math.max(Math.floor(Date.now() / 1000), (latest?.created_at ?? 0) + 1);
}

/** okra が付ける client タグ（NIP-89）の名前。ハンドラーのイベント（kind:31990）は出していないので名前だけ */
export const CLIENT_NAME = 'okra';

/** 設定で「クライアント名を付ける」がオンなら、client タグを足したタグを返す（リポスト・リアクションに使う） */
export function withClientTag(tags: string[][]): string[][] {
	if (!settings.clientTag || tags.some((t) => t[0] === 'client')) return tags;
	return [...tags, ['client', CLIENT_NAME]];
}

/**
 * 今のアカウント（okra がフォロー一覧などを読んで、送るものを組み立てている相手）。署名した鍵がこれと違ったら送らない。
 * 2026-12-04、本体のアカウントのつもりで読んだフォロー一覧に1人足したものが、テストアカウントの鍵で署名されて
 * テストアカウントのフォロー一覧を上書きしていた（nostr-login 側のアカウントと okra のアカウントがずれていた）
 */
let signerAccount: string | null = null;

/** 今のアカウントを決める（ログイン・ログアウトのたびに session から呼ぶ） */
export function setSignerAccount(pubkey: string | null) {
	signerAccount = pubkey;
}

/** 署名したイベントが今のアカウントのものか確かめる。違えば送らないよう止める */
export function checkSignedBy(event: { pubkey?: string }, account: string | null): void {
	if (!account) throw new Error(t.errors.notLoggedIn);
	if (event.pubkey !== account) throw new Error(t.errors.signerMismatch);
}

/**
 * window.nostr（nostr-login）で署名だけする（ザップリクエストなど、リレーに送らないもの）。
 * 暗号化・復号やほかの署名と同時には依頼しない（signerQueue.ts）
 */
export async function signEvent(params: EventParams): Promise<NostrEvent> {
	const event = {
		kind: params.kind,
		content: params.content,
		tags: params.tags as never,
		created_at: params.created_at ?? Math.floor(Date.now() / 1000)
	};
	// 見るだけでログインしているときは署名できない。案内を出して止める（readOnly.ts）
	assertCanSign();
	const account = signerAccount;
	const signed = (await askSigner(() => signer.signEvent(event))) as NostrEvent;
	// 署名を待つ間にアカウントが変わったときも止める
	checkSignedBy(signed, account === signerAccount ? account : null);
	return signed;
}

/**
 * window.nostr（nostr-login）で署名して送る。1つでもOKが返れば成功。
 * relays を渡すと既定の書き込みリレーに加えてそこにも送る。only なら relays だけに送る
 */
export async function publish(
	params: EventParams,
	options: { relays?: string[]; only?: boolean } = {}
): Promise<NostrEvent> {
	// 送り先にほかの人のリレー（返信先の人の受信リレーなど）があれば、つないでよいものだけにする
	const opts = options.relays ? { ...options, relays: usableRelays(options.relays) } : options;
	if (opts.only && !opts.relays?.length) throw new Error(t.errors.noRelaysToSend);
	const event = await signEvent(params);

	if (isDryRun()) {
		console.warn('[publish] dry-run：送信しませんでした', event);
		return event;
	}

	await new Promise<void>((resolve, reject) => {
		let ok = false;
		const sendOpts = opts.relays?.length
			? { on: { relays: opts.relays, defaultWriteRelays: !opts.only } }
			: undefined;
		// タイムアウトは受け付けられるまでの待ちだけに使う（成功・失敗のどちらでも片付ける）
		let sub: { unsubscribe(): void } | undefined;
		const timer = setTimeout(() => {
			sub?.unsubscribe();
			reject(new Error(t.errors.sendTimeout));
		}, 20_000);
		// 署名済みイベントはrx-nostr側で再署名されない
		sub = rxNostr.send(event as never, sendOpts).subscribe({
			next: (packet) => {
				if (packet.ok) addSeen(event.id, packet.from);
				if (packet.ok && !ok) {
					ok = true;
					clearTimeout(timer);
					resolve();
				}
			},
			complete: () => {
				clearTimeout(timer);
				if (!ok) reject(new Error(t.errors.sendRejected));
			},
			error: (e) => {
				clearTimeout(timer);
				if (!ok) reject(e instanceof Error ? e : new Error(String(e)));
			}
		});
	});
	// 受け付けたリレーが分からないとき（届く前に返したなど）も、リレーヒントに書き込みリレーを使う
	if (!seenOn.has(event.id)) addSeen(event.id, (opts.only ? opts.relays?.[0] : writeRelays()[0]) ?? '');
	return event;
}

/**
 * 署名済みのイベントを、そのままリレーへ送る（ブロードキャスト。broadcast.ts）。
 * リレーから返事が来るたびに onOk を呼び、全部の返事がそろうか timeout で終わる。
 * 受け付けたリレーは「受け取ったリレー」にも足す
 */
export function resendEvent(
	event: NostrEvent,
	relays: string[],
	onOk: (packet: { from: string; ok: boolean; notice?: string }) => void,
	timeout = 20_000
): Promise<void> {
	relays = usableRelays(relays);
	if (relays.length === 0) return Promise.reject(new Error(t.errors.noRelaysToSend));
	if (isDryRun()) {
		console.warn('[resend] dry-run：送信しませんでした', event);
		return Promise.resolve();
	}
	return new Promise<void>((resolve) => {
		let sub: { unsubscribe(): void } | undefined;
		const finish = () => {
			clearTimeout(timer);
			sub?.unsubscribe();
			resolve();
		};
		const timer = setTimeout(finish, timeout);
		sub = rxNostr.send(event as never, { on: { relays, defaultWriteRelays: false } }).subscribe({
			next: (packet) => {
				if (packet.ok) addSeen(event.id, packet.from);
				onOk({ from: packet.from, ok: packet.ok, notice: packet.notice });
			},
			complete: finish,
			error: finish
		});
	});
}
