import { isBotValue } from './peek';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import {
	fetchEvents,
	onRelayConnected,
	readRelays,
	streamEvents,
	streamEventsWithStats,
	subscribe,
	writeRelays,
	type Subscription
} from './client';
import type { Birthday, NostrEvent, Profile } from './types';
import { settings } from '../stores/settings.svelte';
import { auth } from '../stores/auth.svelte';
import { addressOf, isAddressableKind, emojiSetsOf, emojiTags, isSafeUrl, pictureSrc } from './tags';
import { shortNpub } from './links';
import { capHints, parseRelayList, relayKey } from './relays';
import { trimOldest } from './bounded';

// ---- 手元に置く件数の上限 ----
// 長く開いたままでも際限なく増えないように、超えたら古く入れたものから消す（2026-11-21）。
// 取ったもの（profiles・eventCache・addressCache）を消したときは「問い合わせ済み」の印も外す。
// 表示している部品の $effect は requestProfile などの中で手元にあるかを読んでいるので、消えるともう一度動いて取り直す
const PROFILE_MAX = 5000;
const EVENT_MAX = 5000;
const ADDRESS_MAX = 2000;
/** 覚えておく人ごとのリレーリスト（kind:10002）の数 */
const RELAY_LIST_MAX = 1000;
/** 問い合わせ済みの印の上限（外れたものはもう一度問い合わせられる） */
const REQUESTED_MAX = 10_000;
/** 見つからなかったものの記録の上限 */
const MISSING_MAX = 2000;

// ---- プロフィール（kind:0） ----

export const profiles = new SvelteMap<string, Profile>();
/** 問い合わせたが見つからなかったプロフィール */
export const missingProfiles = new SvelteSet<string>();
const requestedProfiles = new Set<string>();
let profileQueue: string[] = [];
let profileTimer: ReturnType<typeof setTimeout> | undefined;
/** 問い合わせた順（新着の購読は直近の人だけにする） */
let profileOrder: string[] = [];
/** 既定の読み込みリレーでの新着の購読 */
let liveProfiles: Subscription | undefined;
/** インデックスリレーでの新着の購読（relays は作ったときのインデックスリレー） */
let liveIndexProfiles: { sub: Subscription; relays: string } | undefined;
/** 新着を購読する人数の上限と、1つのフィルタに入れる人数 */
const PROFILE_LIVE_MAX = 500;
const PROFILE_LIVE_CHUNK = 250;
/**
 * 返事の無いリレーがあって見つからなかった人を取り直すまでの間（1回目、2回目…）。
 * 前は一度取れないと、その人の名前もアイコンもリロードするまで出なかった。回線が不安定なときに一度取れなかっただけでも
 * そうなるので（2026-11-29）、間をおいて取り直す。使い切ったら、通信が戻ったとき・画面に戻ったときに取り直す。
 * 全部のリレーが「無い」と答えた人は取り直さない
 */
export const PROFILE_RETRY_DELAYS = [10_000, 30_000, 2 * 60_000, 10 * 60_000];
/** 画面に戻ったときに取り直すのは、前に取り直してからこれだけ経ってから（続けざまにアプリを切り替えたとき用） */
const PROFILE_RESUME_MIN_GAP = 60_000;
const profileRetries = new Map<string, { tries: number; timer?: ReturnType<typeof setTimeout> }>();
let lastProfileResume = 0;
let listeningProfileRetries = false;

/** kind:0 の website。https:// などが無いもの（example.com）は https:// を補う。http(s) 以外は使わない */
export function websiteUrl(value: string | undefined): string | undefined {
	const v = value?.trim();
	if (!v) return undefined;
	const url = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
	return isSafeUrl(url) ? url : undefined;
}

/** NIP-24 の birthday を読む（範囲外の数・数でないものは捨てる。何も残らなければ undefined） */
export function birthdayOf(value: unknown): Birthday | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const v = value as Record<string, unknown>;
	const int = (x: unknown, min: number, max: number) =>
		typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max ? x : undefined;
	const out: Birthday = {};
	const year = int(v.year, 1, 9999);
	const month = int(v.month, 1, 12);
	const day = int(v.day, 1, 31);
	if (year !== undefined) out.year = year;
	if (month !== undefined) out.month = month;
	if (day !== undefined) out.day = day;
	return Object.keys(out).length > 0 ? out : undefined;
}

export function parseProfile(event: NostrEvent): Profile | undefined {
	try {
		const json = JSON.parse(event.content) as Record<string, unknown>;
		const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
		return {
			pubkey: event.pubkey,
			name: str(json.name),
			display_name: str(json.display_name) ?? str(json.displayName),
			picture: pictureSrc(str(json.picture)),
			banner: isSafeUrl(str(json.banner)) ? str(json.banner) : undefined,
			about: str(json.about),
			website: websiteUrl(str(json.website)),
			nip05: str(json.nip05),
			lud16: str(json.lud16),
			lud06: str(json.lud06),
			birthday: birthdayOf(json.birthday),
			bot: isBotValue(json.bot) || undefined,
			emojis: Object.fromEntries(emojiTags(event).map((e) => [e.shortcode, e.url])),
			emojiSets: emojiSetsOf(event),
			created_at: event.created_at
		};
	} catch {
		return undefined;
	}
}

/** 使っているプロフィールの元のイベント（kind:0）。プロフィール画面の「JSON・受け取ったリレー」に使う */
const profileEvents = new Map<string, NostrEvent>();

export function profileEvent(pubkey: string): NostrEvent | undefined {
	return profileEvents.get(pubkey);
}

export function putProfileEvent(event: NostrEvent) {
	const current = profiles.get(event.pubkey);
	if (current && current.created_at >= event.created_at) return;
	const profile = parseProfile(event);
	if (profile) {
		profileEvents.set(event.pubkey, event);
		profiles.set(event.pubkey, profile);
		missingProfiles.delete(event.pubkey);
		forgetProfileRetry(event.pubkey);
		trimOldest(profiles, PROFILE_MAX, (pk) => {
			profileEvents.delete(pk);
			requestedProfiles.delete(pk);
		});
	}
}

function markProfileRequested(pubkey: string) {
	requestedProfiles.add(pubkey);
	trimOldest(requestedProfiles, REQUESTED_MAX);
}

/** プロフィールを取りに行く（まとめて問い合わせる） */
export function requestProfile(pubkey: string) {
	// 件数の上限で手元から消えたとき、呼んだ $effect がもう一度動いて取り直せるよう、手元にあるかを読んでおく
	void profiles.has(pubkey);
	if (requestedProfiles.has(pubkey)) return;
	markProfileRequested(pubkey);
	rememberProfile(pubkey);
	queueProfile(pubkey);
}

/** まとめて問い合わせる列に入れる（少し待って、そのあいだに入った人と一緒に問い合わせる） */
function queueProfile(pubkey: string) {
	profileQueue.push(pubkey);
	clearTimeout(profileTimer);
	profileTimer = setTimeout(flushProfiles, 150);
}

async function flushProfiles() {
	updateLiveProfiles();
	while (profileQueue.length > 0) {
		const batch = profileQueue.splice(0, 200);
		// 届いた分から出す（全部のリレーの返事を待たない。あとから新しい版が届いたら置き換わる）
		const { timedOut, unanswered } = await streamEventsWithStats({ kinds: [0], authors: batch }, putProfileEvents, {
			relays: settings.indexRelays,
			withDefault: true,
			timeout: 8000
		});
		// 返事の無いリレーがあったら、そこに有ったかもしれない
		const incomplete = timedOut || unanswered.length > 0;
		await findProfilesFurther(batch.filter((pk) => !profiles.has(pk)));
		for (const pk of batch) {
			if (profiles.has(pk)) continue;
			addMissingProfile(pk);
			if (incomplete) retryProfileLater(pk);
			else forgetProfileRetry(pk);
		}
	}
}

/**
 * インデックスリレーと既定の読み込みリレーに無かった人を、その人の書き込みリレー（NIP-65）と、広く探すリレー（wideRelays）で探す。
 * 前はそこで探すのをやめていたので、プロフィールをそれ以外のリレーにしか置いていない人は、
 * タイムラインに投稿が出ていても名前もアイコンも出ず、プロフィール画面を何度読み込んでも取れなかった。
 * 名前で検索すると出たのは、検索リレーに有ったため（2026-11-30）。
 * 書き込みリレーは kind:10002 から知るので、kind:10002 もインデックスリレー・読み込みリレーに無い人は、
 * kind:0 もリレーリストも取れなかった。そこで検索リレーとリレーリストが無いときに使うリレーにも聞く（wideRelays。2026-12-01）
 */
async function findProfilesFurther(pubkeys: string[]) {
	if (pubkeys.length === 0) return;
	const asked = new Set([...settings.indexRelays, ...readRelays()].map(relayKey));
	const wide = wideRelays().filter((r) => !asked.has(relayKey(r)));
	for (const r of wide) asked.add(relayKey(r));
	const ask = (relays: string[], authors: string[]) =>
		streamEvents({ kinds: [0], authors }, putProfileEvents, { relays, timeout: 8000 });
	// 広く探すリレーには、書き込みリレーを調べるのと同時に聞く
	const wideDone = wide.length > 0 ? ask(wide, pubkeys) : undefined;
	const writeRelaysOf = await authorWriteRelays(pubkeys);
	// 同じリレーに聞く人はまとめて1回で聞く（広く探すリレーで先に見つかった人は聞かない）
	const byRelay = new Map<string, string[]>();
	for (const pk of pubkeys) {
		if (profiles.has(pk)) continue;
		for (const r of unaskedRelays(writeRelaysOf.get(pk), asked).slice(0, 3)) {
			byRelay.set(r, [...(byRelay.get(r) ?? []), pk]);
		}
	}
	await Promise.all([wideDone, ...[...byRelay].map(([relay, authors]) => ask([relay], authors))]);
}

/** 返事の無いリレーがあって見つからなかった人を、間をおいて取り直す（PROFILE_RETRY_DELAYS） */
function retryProfileLater(pubkey: string) {
	listenProfileRetries();
	const r = profileRetries.get(pubkey) ?? { tries: 0 };
	profileRetries.set(pubkey, r);
	trimOldest(profileRetries, MISSING_MAX);
	clearTimeout(r.timer);
	r.timer = undefined;
	if (r.tries >= PROFILE_RETRY_DELAYS.length) return;
	r.timer = setTimeout(() => {
		// 上限で忘れた・その間に見つかった人は取り直さない
		if (profileRetries.get(pubkey) !== r) return;
		r.timer = undefined;
		r.tries++;
		queueProfile(pubkey);
	}, PROFILE_RETRY_DELAYS[r.tries]);
}

function forgetProfileRetry(pubkey: string) {
	const r = profileRetries.get(pubkey);
	if (!r) return;
	clearTimeout(r.timer);
	profileRetries.delete(pubkey);
}

/**
 * 取り直しを待っている人を、待たずに今取り直す。
 * 通信が戻ったとき（online）は回数を数え直す。画面に戻ったときは、待っている最中の人（タイマーのある人）はそのままにして、
 * 回数を使い切った人だけ取り直す
 */
function retryProfilesNow(reset: boolean) {
	for (const [pk, r] of profileRetries) {
		if (!reset && r.timer) continue;
		clearTimeout(r.timer);
		r.timer = undefined;
		if (reset) r.tries = 0;
		queueProfile(pk);
	}
}

function listenProfileRetries() {
	if (listeningProfileRetries || typeof window === 'undefined') return;
	listeningProfileRetries = true;
	window.addEventListener('online', () => retryProfilesNow(true));
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'visible') return;
		const now = Date.now();
		if (now - lastProfileResume < PROFILE_RESUME_MIN_GAP) return;
		lastProfileResume = now;
		retryProfilesNow(false);
	});
}

function putProfileEvents(events: NostrEvent[]) {
	for (const e of events) putProfileEvent(e);
}

function addMissingProfile(pubkey: string) {
	missingProfiles.add(pubkey);
	trimOldest(missingProfiles, MISSING_MAX, (pk) => requestedProfiles.delete(pk));
}

/**
 * この人のプロフィールを今すぐ取り直す（画面の再読み込み用）。
 * requestProfile と違い、前に問い合わせた人・見つからなかった人でももう一度探しに行く。
 * インデックスリレー・既定の読み込みリレー・広く探すリレー（wideRelays）で探す。
 * relays を渡すと、そこも探す（その人の書き込みリレー・投稿を受け取ったリレーなど）
 */
export async function refreshProfile(pubkey: string, relays: string[] = []): Promise<void> {
	await refreshProfiles([pubkey], relays);
}

/** refreshProfile の何人分もまとめた版（1つの問い合わせで聞く） */
async function refreshProfiles(pubkeys: string[], relays: string[] = []): Promise<void> {
	if (pubkeys.length === 0) return;
	for (const pk of pubkeys) {
		markProfileRequested(pk);
		rememberProfile(pk);
	}
	updateLiveProfiles();
	const targets = [...new Set([...settings.indexRelays, ...relays, ...wideRelays()])];
	for (let i = 0; i < pubkeys.length; i += 100) {
		await streamEvents({ kinds: [0], authors: pubkeys.slice(i, i + 100) }, putProfileEvents, {
			relays: targets,
			withDefault: true,
			timeout: 8000
		});
	}
	for (const pk of pubkeys) if (!profiles.has(pk)) addMissingProfile(pk);
}

/** 同じ人を続けて取り直さない間（スレッドを開き直すたび・同じ人のアイコンがいくつ並んでいても1回） */
const PROFILE_REFRESH_GAP = 60_000;
const profileRefreshedAt = new Map<string, number>();
const profileRefreshQueue = new Set<string>();
let profileRefreshTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * 持っていても、少し待ってからまとめて取り直す（スレッド画面のアイコン・名前）。
 * アイコンや名前を変えた直後でも、投稿を開けば新しいものが出るように（2026-12-03）。
 * 直前（PROFILE_REFRESH_GAP 以内）に取り直した人は聞かない
 */
export function refreshProfileSoon(pubkey: string): void {
	const at = profileRefreshedAt.get(pubkey);
	if (at !== undefined && Date.now() - at < PROFILE_REFRESH_GAP) return;
	profileRefreshedAt.delete(pubkey);
	profileRefreshedAt.set(pubkey, Date.now());
	trimOldest(profileRefreshedAt, PROFILE_MAX);
	profileRefreshQueue.add(pubkey);
	profileRefreshTimer ??= setTimeout(() => {
		profileRefreshTimer = undefined;
		const list = [...profileRefreshQueue];
		profileRefreshQueue.clear();
		void refreshProfiles(list);
	}, 300);
}

function rememberProfile(pubkey: string) {
	profileOrder = [...profileOrder.filter((p) => p !== pubkey), pubkey].slice(-PROFILE_LIVE_MAX * 2);
}

/**
 * 直近に問い合わせた人（最大500人）のプロフィールの更新を購読する（ステータスと同じやり方）。
 * 既定の読み込みリレーの分はリレーを指定せずに購読する（リレーリストが変わっても付いていく）。
 * インデックスリレーの分は別に購読する（リレーを指定した購読は作ったときのリレーのままなので、設定で変わったら作り直す）。
 * 届いたものは手元より新しいときだけ置き換えるので、タイムラインなどの表示もその場で変わる
 */
function updateLiveProfiles() {
	const authors = profileOrder.slice(-PROFILE_LIVE_MAX);
	if (authors.length === 0) return;
	const since = Math.floor(Date.now() / 1000);
	const filters = [];
	for (let i = 0; i < authors.length; i += PROFILE_LIVE_CHUNK) {
		filters.push({ kinds: [0], authors: authors.slice(i, i + PROFILE_LIVE_CHUNK), since });
	}
	if (!liveProfiles) liveProfiles = subscribe(filters, putProfileEvent);
	else liveProfiles.update(filters);

	const index = [...settings.indexRelays];
	const key = index.join(' ');
	if (liveIndexProfiles && liveIndexProfiles.relays !== key) {
		liveIndexProfiles.sub.close();
		liveIndexProfiles = undefined;
	}
	if (index.length === 0) return;
	if (!liveIndexProfiles) {
		liveIndexProfiles = { sub: subscribe(filters, putProfileEvent, { relays: index }), relays: key };
	} else {
		liveIndexProfiles.sub.update(filters);
	}
}

/** プロフィールの名前（display_name、無ければ name）。どちらも無ければ undefined */
export function profileName(pubkey: string): string | undefined {
	const p = profiles.get(pubkey);
	return p?.display_name || p?.name || undefined;
}

/**
 * 画面に出す名前。名前の無い人（プロフィールが見つからない人を含む）は npub を短くした形（npub10elfcs4）。
 * 16 進の先頭だと、プロフィール画面などに出す npub と見比べても同じ人か分からないため
 */
export function displayName(pubkey: string): string {
	return profileName(pubkey) ?? shortNpub(pubkey);
}

// ---- イベント（ID指定） ----

export const eventCache = new SvelteMap<string, NostrEvent>();
/** どこを探しても見つからなかったイベント */
export const missingEvents = new SvelteSet<string>();
const requestedEvents = new Set<string>();
let eventQueue: { id: string; relays: string[]; author?: string }[] = [];
let eventTimer: ReturnType<typeof setTimeout> | undefined;

export function putEvent(event: NostrEvent) {
	if (!eventCache.has(event.id)) {
		eventCache.set(event.id, event);
		trimOldest(eventCache, EVENT_MAX, (id) => requestedEvents.delete(id));
	}
	missingEvents.delete(event.id);
	const r = eventRetries.get(event.id);
	if (r) {
		clearTimeout(r.timer);
		eventRetries.delete(event.id);
	}
}

function putEvents(events: NostrEvent[]) {
	for (const e of events) putEvent(e);
}

/**
 * 見つからなかったイベントを探し直すまでの間（1回目、2回目…）。
 * 前は一度取り損ねると、読み込みリレーに有っても「見つかりませんでした」のままリロードするまで探し直さなかった。
 * 聞いた瞬間にリレーが再接続待ちだった・返事が遅かったときのほか、リポストが先に届いて元の投稿があとからリレーに
 * 届いたときもそうなるので（2026-12-26）、全部のリレーが「無い」と答えたものも、間をおいて探し直す（プロフィールとは違う）
 */
export const EVENT_RETRY_DELAYS = [10_000, 60_000, 5 * 60_000];
/** 返事の無かったリレーが再びつながったときに探し直す回数の上限（つながってはすぐ切れるリレーで、聞き直し続けないように） */
const EVENT_RECONNECT_MAX = 5;

interface EventRetry {
	relays: string[];
	author?: string;
	/** EVENT_RETRY_DELAYS を何回使ったか */
	tries: number;
	timer?: ReturnType<typeof setTimeout>;
	/** 最後に聞いたときに返事の無かったリレー（relayKey） */
	unanswered: Set<string>;
	/** リレーが再びつながって探し直した回数 */
	reconnects: number;
}
const eventRetries = new Map<string, EventRetry>();
/** リレーに最後につながった順番（relayKey -> connectSeq）。探している途中でつながったかを見る */
const connectedAt = new Map<string, number>();
let connectSeq = 0;
let listeningEventRetries = false;

/** 見つからなかったものを、手元に無ければもう一度まとめて探す */
function queueEventRetry(id: string, r: EventRetry) {
	clearTimeout(r.timer);
	r.timer = undefined;
	if (eventCache.has(id)) {
		eventRetries.delete(id);
		return;
	}
	queueEvent({ id, relays: r.relays, author: r.author });
}

/** 返事の無かったリレーが再びつながったので探し直す（上限まで） */
function retryOnReconnect(id: string, r: EventRetry): boolean {
	if (r.reconnects >= EVENT_RECONNECT_MAX) return false;
	r.reconnects++;
	r.unanswered = new Set();
	queueEventRetry(id, r);
	return true;
}

function listenEventRetries() {
	if (listeningEventRetries) return;
	listeningEventRetries = true;
	onRelayConnected((url) => {
		const key = relayKey(url);
		connectedAt.set(key, ++connectSeq);
		trimOldest(connectedAt, 500);
		for (const [id, r] of eventRetries) if (r.unanswered.has(key)) retryOnReconnect(id, r);
	});
}

/** 見つからなかったものを、間をおいて・返事の無かったリレーが再びつながったときに探し直す。since は探し始めたときの connectSeq */
function retryEventLater(q: { id: string; relays: string[]; author?: string }, unanswered: Set<string>, since: number) {
	const r: EventRetry = eventRetries.get(q.id) ?? { relays: q.relays, author: q.author, tries: 0, unanswered, reconnects: 0 };
	r.unanswered = unanswered;
	eventRetries.set(q.id, r);
	trimOldest(eventRetries, MISSING_MAX);
	clearTimeout(r.timer);
	r.timer = undefined;
	// 探している間に、返事の無かったリレーがもうつながっていた
	if ([...unanswered].some((key) => (connectedAt.get(key) ?? 0) > since) && retryOnReconnect(q.id, r)) return;
	if (r.tries < EVENT_RETRY_DELAYS.length) {
		r.timer = setTimeout(() => {
			// 上限で忘れたものは探し直さない
			if (eventRetries.get(q.id) === r) queueEventRetry(q.id, r);
		}, EVENT_RETRY_DELAYS[r.tries++]);
	} else if (unanswered.size === 0) eventRetries.delete(q.id);
}

/**
 * 手元でイベントを持っているところ（読み込み中のタイムラインなど）。ID で引いて、持っていれば返す。
 * タイムラインに出ている投稿（ホームの自分の投稿など）は、通知・引用・リポストで出すときもリレーに聞き直さない
 */
type EventSource = (id: string) => NostrEvent | undefined;
const eventSources = new Set<EventSource>();

/** 手元でイベントを持っているところを登録する。外す関数を返す */
export function addEventSource(find: EventSource): () => void {
	eventSources.add(find);
	return () => {
		eventSources.delete(find);
	};
}

function findLocalEvent(id: string): NostrEvent | undefined {
	for (const find of eventSources) {
		const event = find(id);
		if (event?.id === id) return event;
	}
	return undefined;
}

/**
 * ID 指定でイベントを取りに行く（まとめて問い合わせる）。
 * タイムラインなどが持っていればそれを使う。無ければ既定リレー＋リレーヒントに聞き、
 * 自分の投稿は自分の書き込みリレーにも最初から一緒に聞く。
 * 見つからなければ、作者が分かっているものは作者の書き込みリレー（NIP-65）にも探しに行く。（まとめたーの探し方と同じ）
 * それでも無ければ、間をおいて探し直す（retryEventLater）
 */
export function requestEvent(id: string, relays: string[] = [], author?: string) {
	if (eventCache.has(id) || requestedEvents.has(id)) return;
	const local = findLocalEvent(id);
	if (local) {
		putEvent(local);
		return;
	}
	requestedEvents.add(id);
	trimOldest(requestedEvents, REQUESTED_MAX);
	queueEvent({ id, relays, author });
}

/** まとめて問い合わせる列に入れる（少し待って、そのあいだに入ったものと一緒に問い合わせる） */
function queueEvent(item: { id: string; relays: string[]; author?: string }) {
	eventQueue.push(item);
	clearTimeout(eventTimer);
	eventTimer = setTimeout(flushEvents, 100);
}

const wsOnly = (rs: string[]) => rs.filter((r) => r.startsWith('wss://'));

/** ID 指定の取得で、探している ID が全部届いたか（届いたらほかのリレーを待たずに終える） */
const hasAll = (ids: string[]) => (received: ReadonlyMap<string, NostrEvent>) =>
	ids.every((id) => received.has(id));

/** 作者が自分（me）のものがあれば、自分の書き込みリレー（自分の投稿は必ずここにある） */
function ownWriteRelaysFor(me: string | null, authors: (string | undefined)[]): string[] {
	return me && authors.includes(me) ? writeRelays() : [];
}

/** 作者の書き込みリレーのうち、まだ聞いていないもの（最大5つ） */
function unaskedRelays(relays: string[] | undefined, asked: Set<string>): string[] {
	return (relays ?? []).filter((r) => !asked.has(relayKey(r))).slice(0, 5);
}

function flushEvents() {
	const queue = eventQueue;
	eventQueue = [];
	return loadEvents(queue);
}

/**
 * まだ持っていないもの（見つからなかったもの・読み込み中のもの）を、もう一度リレーに聞く（画面の再読み込み）。
 * 中身は変わらないので、持っているものは聞き直さない。聞き終わったら返る
 */
export async function retryEvents(items: { id: string; relays?: string[]; author?: string }[]): Promise<void> {
	const queue = items
		.filter((q) => !eventCache.has(q.id))
		.map((q) => ({ id: q.id, relays: q.relays ?? [], author: q.author }));
	if (queue.length === 0) return;
	for (const q of queue) requestedEvents.add(q.id);
	trimOldest(requestedEvents, REQUESTED_MAX);
	await loadEvents(queue);
}

async function loadEvents(queue: { id: string; relays: string[]; author?: string }[]) {
	listenEventRetries();
	const since = connectSeq;
	/** 返事の無かったリレー（ID -> relayKey） */
	const unanswered = new Map(queue.map((q) => [q.id, new Set<string>()]));
	const ask = async (ids: string[], opts: { relays: string[]; withDefault?: boolean }) => {
		const res = await streamEventsWithStats({ ids }, putEvents, { ...opts, timeout: 8000, done: hasAll(ids) });
		for (const id of ids) for (const r of res.unanswered) unanswered.get(id)?.add(relayKey(r));
	};
	const me = auth.pubkey;
	const ownWrite = ownWriteRelaysFor(me, queue.map((q) => q.author));
	const hints = [...new Set([...wsOnly(ownWrite), ...capHints(queue.map((q) => wsOnly(q.relays)))])];
	// 届いた分から入れる（引用などの表示は eventCache を見ているので、入ったところで出る）
	for (let i = 0; i < queue.length; i += 100) {
		const ids = queue.slice(i, i + 100).map((q) => q.id);
		await ask(ids, { relays: hints, withDefault: true });
	}

	// 見つからなかったもの：作者の書き込みリレーを探す（同時に。もう聞いたリレーには聞き直さない）
	const asked = new Set([...hints, ...readRelays()].map(relayKey));
	const notFound = queue.filter((q) => !eventCache.has(q.id));
	const authors = [
		...new Set(
			notFound
				.map((q) => q.author)
				.filter((a): a is string => !!a && !(ownWrite.length > 0 && a === me))
		)
	];
	const writeRelaysOf = await authorWriteRelays(authors);
	await Promise.all(
		authors.map((author) => {
			const relays = unaskedRelays(writeRelaysOf.get(author), asked);
			if (relays.length === 0) return;
			const ids = notFound.filter((q) => q.author === author).map((q) => q.id);
			return ask(ids, { relays });
		})
	);
	for (const q of notFound) {
		if (eventCache.has(q.id)) continue;
		missingEvents.add(q.id);
		trimOldest(missingEvents, MISSING_MAX, (id) => requestedEvents.delete(id));
		retryEventLater(q, unanswered.get(q.id) ?? new Set(), since);
	}
}

// ---- 人ごとのリレーリスト（NIP-65 kind:10002） ----

/** 人ごとのリレーリストの最新版。一度調べた人は覚えておく（見つからなかった人は次にまた調べる） */
const relayLists = new Map<string, NostrEvent>();

/**
 * インデックスリレー・読み込みリレーに無かったプロフィール（kind:0）・リレーリスト（kind:10002）を広く探すリレー：
 * 検索リレーと、リレーリストが無いときに使うリレー（設定）。relay.damus.io は不安定なので入れない。
 * プロフィールやリレーリストをインデックスリレーに送らないクライアントもあるので、そこに無い人もいる
 */
export function wideRelays(): string[] {
	const all = [...settings.searchRelays, ...settings.fallbackRelays];
	return [...new Map(all.map((r) => [relayKey(r), r])).values()];
}

/** 広く探しても kind:10002 が無かった人と、その時刻（しばらくは広く探し直さない） */
const noRelayList = new Map<string, number>();
/** 広く探しても無かった人を、もう一度広く探すまでの間 */
const NO_RELAY_LIST_TTL = 10 * 60_000;

function putRelayLists(lists: NostrEvent[], wanted: string[]) {
	for (const list of lists) {
		if (list.kind !== 10002 || !wanted.includes(list.pubkey)) continue;
		const cur = relayLists.get(list.pubkey);
		if (!cur || cur.created_at < list.created_at) relayLists.set(list.pubkey, list);
		noRelayList.delete(list.pubkey);
	}
	trimOldest(relayLists, RELAY_LIST_MAX);
}

/**
 * 人ごとの kind:10002 を探す。インデックスリレーと既定の読み込みリレーで探し、wide なら、そこに無かった人を
 * 広く探すリレー（wideRelays）でも探す。
 * 前はインデックスリレーと読み込みリレーだけだったので、kind:10002 をそこに置いていない人は書き込みリレーが分からず、
 * プロフィール（kind:0）も投稿も、その人の書き込みリレーに探しに行けなかった（2026-12-01）
 */
async function relayListsOf(pubkeys: string[], timeout: number, wide = false): Promise<Map<string, NostrEvent>> {
	const unknown = pubkeys.filter((pk) => !relayLists.has(pk));
	if (unknown.length > 0) {
		const lists = await fetchEvents(
			{ kinds: [10002], authors: unknown },
			{ relays: settings.indexRelays, withDefault: true, timeout }
		);
		putRelayLists(lists, unknown);
	}
	const now = Date.now();
	const rest = wide
		? unknown.filter((pk) => !relayLists.has(pk) && now - (noRelayList.get(pk) ?? -Infinity) >= NO_RELAY_LIST_TTL)
		: [];
	if (rest.length > 0) {
		const asked = new Set([...settings.indexRelays, ...readRelays()].map(relayKey));
		const relays = wideRelays().filter((r) => !asked.has(relayKey(r)));
		if (relays.length > 0) {
			putRelayLists(await fetchEvents({ kinds: [10002], authors: rest }, { relays, timeout }), rest);
		}
		for (const pk of rest) if (!relayLists.has(pk)) noRelayList.set(pk, now);
		trimOldest(noRelayList, MISSING_MAX);
	}
	const out = new Map<string, NostrEvent>();
	for (const pk of pubkeys) {
		const list = relayLists.get(pk);
		if (list) out.set(pk, list);
	}
	return out;
}

/**
 * 人ごとの書き込みリレー（NIP-65 kind:10002 の write。wss:// のもの、書かれている順）。
 * インデックスリレー・読み込みリレーに kind:10002 が無い人は、広く探すリレーでも探す。
 * 一度調べた人は覚えておくので、同じ人について何度も問い合わせない
 */
export async function authorWriteRelays(authors: string[], timeout = 6000): Promise<Map<string, string[]>> {
	const out = new Map<string, string[]>();
	if (authors.length === 0) return out;
	for (const [pk, list] of await relayListsOf(authors, timeout, true)) {
		out.set(pk, wsOnly(parseRelayList(list).filter((r) => r.write).map((r) => r.url)));
	}
	return out;
}

/**
 * 宛先の人たちの読み込みリレー（NIP-65 kind:10002 の read、1人3つまで）。
 * リプライなどを、相手が読んでいるリレーにも届けるために送り先に足す（eHagaki もそうしていた）。
 * 投稿を待たせすぎないよう、問い合わせは短く切り、一度調べた人は覚えておく
 */
export async function inboxRelays(pubkeys: string[], timeout = 3000): Promise<string[]> {
	const authors = [...new Set(pubkeys)].slice(0, 10);
	if (authors.length === 0) return [];
	const lists = await relayListsOf(authors, timeout);
	return [
		...new Set(
			[...lists.values()].flatMap((list) =>
				wsOnly(parseRelayList(list).filter((r) => r.read).map((r) => r.url)).slice(0, 3)
			)
		)
	];
}

// ---- アドレス指定のイベント（記事など。kind:pubkey:d で最新版） ----

export const addressCache = new SvelteMap<string, NostrEvent>();
export const missingAddresses = new SvelteSet<string>();
const requestedAddresses = new Set<string>();
let addressQueue: { kind: number; pubkey: string; identifier: string; relays: string[] }[] = [];
let addressTimer: ReturnType<typeof setTimeout> | undefined;

export function addressKey(kind: number, pubkey: string, identifier: string): string {
	return `${kind}:${pubkey}:${identifier}`;
}

/** 新しい版のときだけ入れ替える */
export function putAddressable(event: NostrEvent) {
	const key = addressOf(event);
	const current = addressCache.get(key);
	if (!current || current.created_at < event.created_at) {
		addressCache.set(key, event);
		trimOldest(addressCache, ADDRESS_MAX, (k) => requestedAddresses.delete(k));
	}
	missingAddresses.delete(key);
	putEvent(event);
}

export function requestAddress(kind: number, pubkey: string, identifier: string, relays: string[] = []) {
	const key = addressKey(kind, pubkey, identifier);
	if (addressCache.has(key) || requestedAddresses.has(key)) return;
	requestedAddresses.add(key);
	trimOldest(requestedAddresses, REQUESTED_MAX);
	addressQueue.push({ kind, pubkey, identifier, relays });
	clearTimeout(addressTimer);
	addressTimer = setTimeout(flushAddresses, 100);
}

function putAddressables(events: NostrEvent[]) {
	for (const e of events) putAddressable(e);
}

function flushAddresses() {
	const queue = addressQueue;
	addressQueue = [];
	return loadAddresses(queue);
}

/**
 * 持っていても、もう一度リレーに聞く（画面の再読み込み。記事などは書き直されて新しい版が出ることがある）。
 * 新しい版が届いたら置き換わる。聞き終わったら返る
 */
export async function refreshAddress(
	kind: number,
	pubkey: string,
	identifier: string,
	relays: string[] = []
): Promise<void> {
	requestedAddresses.add(addressKey(kind, pubkey, identifier));
	trimOldest(requestedAddresses, REQUESTED_MAX);
	await loadAddresses([{ kind, pubkey, identifier, relays }]);
}

async function loadAddresses(queue: typeof addressQueue) {
	const me = auth.pubkey;
	const ownWrite = ownWriteRelaysFor(me, queue.map((q) => q.pubkey));
	const hints = [...new Set([...wsOnly(ownWrite), ...capHints(queue.map((q) => wsOnly(q.relays)))])];
	// 普通の置き換え型（kind:0・3・10000〜19999）は d タグを持たないので、kind と作った人だけで探す
	// （NIP-19 では d を空にした naddr、NIP-01 では `0:pubkey:` の a タグで指される）
	const filterOf = (q: (typeof queue)[number]) =>
		isAddressableKind(q.kind)
			? { kinds: [q.kind], authors: [q.pubkey], '#d': [q.identifier] }
			: { kinds: [q.kind], authors: [q.pubkey] };
	// 届いた分から入れる（あとから新しい版が届いたら置き換わる）
	for (let i = 0; i < queue.length; i += 30) {
		await streamEvents(queue.slice(i, i + 30).map(filterOf), putAddressables, {
			relays: hints,
			withDefault: true,
			timeout: 8000
		});
	}
	// 見つからなかったものは作者の書き込みリレーを探す（同時に。もう聞いたリレーには聞き直さない）
	const asked = new Set([...hints, ...readRelays()].map(relayKey));
	const notFound = queue.filter((q) => !addressCache.has(addressKey(q.kind, q.pubkey, q.identifier)));
	const authors = [...new Set(notFound.map((q) => q.pubkey))].filter(
		(a) => !(ownWrite.length > 0 && a === me)
	);
	const writeRelaysOf = await authorWriteRelays(authors);
	await Promise.all(
		authors.map((author) => {
			const relays = unaskedRelays(writeRelaysOf.get(author), asked);
			if (relays.length === 0) return;
			return streamEvents(notFound.filter((q) => q.pubkey === author).map(filterOf), putAddressables, {
				relays,
				timeout: 8000
			});
		})
	);
	for (const q of notFound) {
		const key = addressKey(q.kind, q.pubkey, q.identifier);
		if (addressCache.has(key)) continue;
		missingAddresses.add(key);
		trimOldest(missingAddresses, MISSING_MAX, (k) => requestedAddresses.delete(k));
	}
}
