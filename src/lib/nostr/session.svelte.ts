import {
	fetchEvents,
	fetchLatest,
	publish,
	replaceableCreatedAt,
	setRelays,
	setSignerAccount,
	streamEvents,
	writeRelays
} from './client';
import { parseRelayList, relayListTags } from './relays';
import { rememberRelayList } from './relayListCache';
import { putProfileEvent, requestProfile } from './cache.svelte';
import { addressOf, dTag, emojiTags, isSafeUrl, SHORTCODE_RE, tagValues } from './tags';
import type { CustomEmoji, NostrEvent, ReactionChoice, RelayConfig } from './types';
import { settings } from '../stores/settings.svelte';
import { clearDeletions, isDeleted, registerDeletion, watchOwnDeletions } from './deletions.svelte';
import { clearMutes, forgetPrivateMutes, loadMuteList, restoreMutes } from './mutes.svelte';
import { forgetAllPrivateTags } from './privateCache';
import { clearKindMutes, KIND_MUTE_GROUPS, KIND_MUTE_SET_KIND, kindMuteState, loadKindMutes } from './kindMutes.svelte';
import { clearMyPins, setMyPinList } from './pins.svelte';
import { clearMyPolls, loadMyPolls } from './polls.svelte';
import { PIN_LIST_KIND } from './pinlist';
import { clearBookmarks, setMyBookmarkList } from './bookmarks.svelte';
import { BOOKMARK_LIST_KIND } from './bookmarklist';
import { MUTE_LIST_KIND } from './mutelist';
import { FOLLOW_LIST_KIND, followsOf } from './followlist';
import { clearFollowSetSecrets, decryptFollowSets, isFollowSet } from './followSets.svelte';
import { SAVED_SEARCHES_D, savedSearches } from './savedSearches.svelte';
import { t } from '../i18n';

/** NIP-78 アプリ専用データの d タグ（チャンネルのピン留め） */
export const PINNED_CHANNELS_D = 'okra/pinned-channels';
/** NIP-78 アプリ専用データの d タグ（リストのピン留め。中身は自分のリスト（kind:30000）の d の並び） */
export const PINNED_LISTS_D = 'okra/pinned-lists';
/** NIP-78 アプリ専用データの d タグ（端末間で同期する設定。今はデフォルトのリアクション） */
export const APP_SETTINGS_D = 'okra/settings';

/** デフォルトのリアクションの初期値（NIP-25 の「+」） */
export const DEFAULT_REACTION: ReactionChoice = { content: '+' };

export interface AppSettings {
	defaultReaction: ReactionChoice;
}

export interface PinnedChannel {
	id: string;
	relays: string[];
}

export const session = $state({
	pubkey: null as string | null,
	loading: false,
	ready: false,
	relays: [] as RelayConfig[],
	relaysFromList: false,
	follows: [] as string[],
	/** kind:10030 自分の絵文字リスト */
	emojiList: undefined as NostrEvent | undefined,
	/** kind:10030 から参照されている kind:30030 */
	referencedEmojiSets: [] as NostrEvent[],
	/** 自分が作った kind:30030 */
	myEmojiSets: [] as NostrEvent[],
	/** kind:10005 公開チャットリスト */
	publicChats: [] as string[],
	/** kind:30078 に保存したピン留めチャンネル */
	pinnedChannels: [] as PinnedChannel[],
	/** kind:30078 に保存したピン留めリスト（自分のリスト kind:30000 の d） */
	pinnedLists: [] as string[],
	/** kind:30000 フォローセット */
	followSets: [] as NostrEvent[],
	/** kind:30078 に保存した、端末間で同期する設定 */
	appSettings: { defaultReaction: DEFAULT_REACTION } as AppSettings,
	/** フォローが変わったら増える（ホームTLを読み直す合図） */
	followsVersion: 0
});

// ---- 前回の内容を端末に覚えておき、次に開いたときはすぐ表示する ----

interface SessionCache {
	relays: RelayConfig[];
	relaysFromList: boolean;
	relayListAt: number;
	follows: string[];
	contactsAt: number;
	profile?: NostrEvent;
	emojiList?: NostrEvent;
	referencedEmojiSets: NostrEvent[];
	myEmojiSets: NostrEvent[];
	publicChats: string[];
	pinnedChannels: PinnedChannel[];
	pinnedLists?: string[];
	followSets: NostrEvent[];
	appSettings: AppSettings;
}

const cacheKey = (pubkey: string) => `okra.session.v1:${pubkey}`;
/** 取得したリストの時刻（古いもので上書きしないため） */
let relayListAt = 0;
let contactsAt = 0;
let ownProfile: NostrEvent | undefined;
/** 取得した自分のフォロー一覧（kind:3）そのもの。フォローを保存するときに使う（端末には覚えない） */
let ownContacts: NostrEvent | undefined;

function loadCache(pubkey: string): SessionCache | undefined {
	try {
		const raw = localStorage.getItem(cacheKey(pubkey));
		return raw ? (JSON.parse(raw) as SessionCache) : undefined;
	} catch {
		return undefined;
	}
}

function saveCache(pubkey: string) {
	if (session.pubkey !== pubkey) return;
	const data: SessionCache = {
		relays: $state.snapshot(session.relays),
		relaysFromList: session.relaysFromList,
		relayListAt,
		follows: $state.snapshot(session.follows),
		contactsAt,
		profile: ownProfile,
		emojiList: $state.snapshot(session.emojiList),
		referencedEmojiSets: $state.snapshot(session.referencedEmojiSets),
		myEmojiSets: $state.snapshot(session.myEmojiSets),
		publicChats: $state.snapshot(session.publicChats),
		pinnedChannels: $state.snapshot(session.pinnedChannels),
		pinnedLists: $state.snapshot(session.pinnedLists),
		followSets: $state.snapshot(session.followSets),
		appSettings: $state.snapshot(session.appSettings)
	};
	try {
		localStorage.setItem(cacheKey(pubkey), JSON.stringify(data));
	} catch {
		// 入りきらないときは覚えない
	}
}

function applyCache(c: SessionCache) {
	session.relays = c.relays;
	session.relaysFromList = c.relaysFromList;
	relayListAt = c.relayListAt ?? 0;
	session.follows = c.follows;
	contactsAt = c.contactsAt ?? 0;
	ownProfile = c.profile;
	if (c.profile) putProfileEvent(c.profile);
	session.emojiList = c.emojiList;
	session.referencedEmojiSets = c.referencedEmojiSets ?? [];
	session.myEmojiSets = c.myEmojiSets ?? [];
	session.publicChats = c.publicChats ?? [];
	session.pinnedChannels = c.pinnedChannels ?? [];
	session.pinnedLists = c.pinnedLists ?? [];
	// 前の版で覚えた分には、今はリストとして出さないもの（d が "mute" など）が入っていることがある
	session.followSets = (c.followSets ?? []).filter(isFollowSet);
	session.appSettings = c.appSettings ?? { defaultReaction: DEFAULT_REACTION };
	setRelays(session.relays);
}

/** リアクションで選べるカスタム絵文字（重複は除く） */
export function customEmojis(): CustomEmoji[] {
	const out: CustomEmoji[] = [];
	const seen = new Set<string>();
	const push = (e: CustomEmoji) => {
		const key = `${e.shortcode}|${e.url}`;
		if (seen.has(key)) return;
		seen.add(key);
		out.push(e);
	};
	if (session.emojiList) emojiTags(session.emojiList).forEach(push);
	for (const set of session.referencedEmojiSets) {
		const address = addressOf(set);
		emojiTags(set).forEach((e) => push({ ...e, address }));
	}
	return out;
}

function latestBy(events: NostrEvent[], kind: number): NostrEvent | undefined {
	return events.filter((e) => e.kind === kind).sort((a, b) => b.created_at - a.created_at)[0];
}

function latestPerD(events: NostrEvent[], kind: number): NostrEvent[] {
	const map = new Map<string, NostrEvent>();
	for (const e of events.filter((e) => e.kind === kind)) {
		const key = `${e.pubkey}:${dTag(e)}`;
		const cur = map.get(key);
		if (!cur || cur.created_at < e.created_at) map.set(key, e);
	}
	return [...map.values()];
}

/** ピン留めしたリストの d の並び（同じものは最初の1つ） */
export function parsePinnedLists(event: NostrEvent | undefined): string[] {
	if (!event) return [];
	try {
		const json = JSON.parse(event.content) as { lists?: unknown };
		if (!Array.isArray(json.lists)) return [];
		return [...new Set(json.lists.filter((d): d is string => typeof d === 'string' && d !== ''))];
	} catch {
		return [];
	}
}

export function parsePinned(event: NostrEvent | undefined): PinnedChannel[] {
	if (!event) return [];
	try {
		const json = JSON.parse(event.content) as { channels?: unknown };
		if (!Array.isArray(json.channels)) return [];
		return json.channels
			.filter((c): c is { id: string; relays?: unknown } => typeof c?.id === 'string' && /^[0-9a-f]{64}$/.test(c.id))
			.map((c) => ({
				id: c.id,
				relays: Array.isArray(c.relays) ? c.relays.filter((r): r is string => typeof r === 'string') : []
			}));
	} catch {
		return [];
	}
}

export function parseAppSettings(event: NostrEvent | undefined): AppSettings {
	const out: AppSettings = { defaultReaction: DEFAULT_REACTION };
	if (!event) return out;
	try {
		const json = JSON.parse(event.content) as { defaultReaction?: unknown };
		const r = json.defaultReaction as { content?: unknown; emoji?: Record<string, unknown> } | undefined;
		if (r && typeof r.content === 'string' && r.content.length > 0 && r.content.length <= 64) {
			const e = r.emoji;
			if (
				e &&
				typeof e.shortcode === 'string' &&
				SHORTCODE_RE.test(e.shortcode) &&
				typeof e.url === 'string' &&
				isSafeUrl(e.url)
			) {
				out.defaultReaction = {
					content: `:${e.shortcode}:`,
					emoji: {
						shortcode: e.shortcode,
						url: e.url,
						address: typeof e.address === 'string' ? e.address : undefined
					}
				};
			} else if (!/^:[a-zA-Z0-9_-]+:$/.test(r.content)) {
				out.defaultReaction = { content: r.content };
			}
		}
	} catch {
		// 読めなければ初期値
	}
	return out;
}

function latestWithD(events: NostrEvent[], kind: number, d: string): NostrEvent | undefined {
	return events
		.filter((e) => e.kind === kind && dTag(e) === d)
		.sort((a, b) => b.created_at - a.created_at)[0];
}

/** 自分のデータ（置き換え可能イベント）を探すリレー：インデックス＋自分の書き込みリレー＋既定の読み込みリレー */
export function ownDataRelays() {
	return { relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true };
}

export async function startSession(pubkey: string) {
	// ログアウトをはさまずに別のアカウントに切り替わったときも、前のアカウントのフォローなどを残さない
	// （前回の内容が端末に無いアカウントだと、前のアカウントのものがそのまま残って、そのアカウントの分として端末に覚えてしまう）
	if (session.pubkey && session.pubkey !== pubkey) endSession();
	session.pubkey = pubkey;
	setSignerAccount(pubkey);
	session.loading = true;
	session.ready = false;
	relayListAt = 0;
	contactsAt = 0;
	ownProfile = undefined;
	ownContacts = undefined;
	watchOwnDeletions(pubkey);
	// ミュート（NIP-51 kind:10000）は前回の内容ですぐに隠す（最新版はあとで読む）
	restoreMutes(pubkey);
	clearKindMutes();
	kindMuteState.pubkey = pubkey;
	// 保存した検索のタブも、前回の内容ですぐに出す（最新版はあとで読む）
	savedSearches.use(pubkey);

	// 前回の内容があれば、それですぐにタイムラインを出す（裏で最新にする）
	const cached = loadCache(pubkey);
	if (cached) {
		applyCache(cached);
		// 前回のリストの非公開の人も、復号でき次第使う
		decryptFollowSets(pubkey, session.followSets);
		session.ready = true;
	}

	const bootstrap = [...new Set([...settings.indexRelays, ...settings.fallbackRelays])];
	if (!cached) {
		// リレーリストが届く前でも、プロフィールなどを探せるように仮の既定リレーを置く
		setRelays(settings.fallbackRelays.map((url) => ({ url, read: true, write: true })));
	}

	// 1. リレーリスト（NIP-65）とフォロー（kind:3）。全部のリレーの返事は待たず、
	//    両方そろった時点でタイムラインを出し始める（あとから新しいものが届いたら反映する）
	let gotRelays = false;
	let gotContacts = false;
	const applyRelayList = (events: NostrEvent[]) => {
		const relayList = latestBy(events, 10002);
		if (!relayList) return;
		gotRelays = true;
		applyRelayListEvent(relayList);
	};
	const useFallbackRelays = () => {
		if (session.relays.length > 0) return;
		session.relaysFromList = false;
		session.relays = settings.fallbackRelays.map((url) => ({ url, read: true, write: true }));
		setRelays(session.relays);
	};
	await streamEvents(
		{ kinds: [0, 3, 10002], authors: [pubkey] },
		(batch) => {
			if (session.pubkey !== pubkey) return;
			applyRelayList(batch);
			applyBasics(batch);
			if (batch.some((e) => e.kind === 3)) gotContacts = true;
			if (!session.ready && gotRelays && gotContacts) session.ready = true;
		},
		{ relays: bootstrap, withDefault: !!cached, timeout: 4000 }
	);
	if (session.pubkey !== pubkey) return;
	useFallbackRelays();
	session.ready = true;

	// 自分が作った投票（NIP-88）。回答の通知を取るのに使う（待たない）
	void loadMyPolls(pubkey, { ...ownDataRelays() });

	// 2. 絵文字・チャンネル・ミュート・ピン留め・設定・リスト・自分の削除要求（タイムラインとは並行）
	const events = await fetchEvents(
		[
			{ kinds: [FOLLOW_LIST_KIND, MUTE_LIST_KIND, PIN_LIST_KIND, BOOKMARK_LIST_KIND, 10030, 10005], authors: [pubkey] },
			{ kinds: [30078], authors: [pubkey], '#d': [PINNED_CHANNELS_D, PINNED_LISTS_D, APP_SETTINGS_D, SAVED_SEARCHES_D] },
			{ kinds: [30000, 30030], authors: [pubkey] },
			{
				kinds: [KIND_MUTE_SET_KIND],
				authors: [pubkey],
				'#d': [...KIND_MUTE_GROUPS.repost, ...KIND_MUTE_GROUPS.reaction]
			},
			{ kinds: [5], authors: [pubkey], limit: 300 }
		],
		{ ...ownDataRelays(), timeout: 5000 }
	);
	if (session.pubkey !== pubkey) return;

	applyBasics(events);
	for (const e of events) if (e.kind === 5) registerDeletion(e);
	// 非公開の項目の復号は待たずに先へ進む（復号できたら反映される）
	void loadMuteList(pubkey, latestBy(events, MUTE_LIST_KIND));
	// リポスト・リアクションだけのミュート（kind:30007）。非公開の項目の復号は待たない
	void loadKindMutes(pubkey, latestPerD(events, KIND_MUTE_SET_KIND));
	setMyPinList(pubkey, latestBy(events, PIN_LIST_KIND));
	// 非公開の項目の復号は待たない（ミュートと同じ）
	void setMyBookmarkList(pubkey, latestBy(events, BOOKMARK_LIST_KIND));
	const emojiList = latestBy(events, 10030);
	if (emojiList) session.emojiList = emojiList;
	const chats = latestBy(events, 10005);
	if (chats) session.publicChats = tagValues(chats, 'e');
	const pinned = latestWithD(events, 30078, PINNED_CHANNELS_D);
	if (pinned) session.pinnedChannels = parsePinned(pinned);
	const pinnedLists = latestWithD(events, 30078, PINNED_LISTS_D);
	if (pinnedLists) session.pinnedLists = parsePinnedLists(pinnedLists);
	const appSettings = latestWithD(events, 30078, APP_SETTINGS_D);
	if (appSettings) session.appSettings = parseAppSettings(appSettings);
	// 保存した検索（自分宛てに暗号化してある）。復号は待たない
	void savedSearches.load(pubkey, latestWithD(events, 30078, SAVED_SEARCHES_D));
	// 非公開の人だけのリスト（公開の p タグが無く、content に暗号文があるもの）も入れる。
	// 使われなくなった d（"mute"）や、平文の時刻だけのもの（notifications/lastOpened など）は入れない
	// 削除したリスト（kind:5 の a タグ）も入れない
	const followSets = latestPerD(events, 30000).filter((e) => isFollowSet(e) && !isDeleted(e));
	if (followSets.length > 0 || !cached) session.followSets = followSets;
	// 非公開の項目の復号は待たない（ミュートと同じ）
	decryptFollowSets(pubkey, session.followSets);
	const myEmojiSets = latestPerD(events, 30030);
	if (myEmojiSets.length > 0 || !cached) session.myEmojiSets = myEmojiSets;
	session.loading = false;
	saveCache(pubkey);

	// 3. 絵文字リストが参照している絵文字セット
	await loadReferencedEmojiSets();
	saveCache(pubkey);
}

/** 自分のリレーリスト（kind:10002）。手元より新しいときだけ反映する */
function applyRelayListEvent(relayList: NostrEvent): boolean {
	// 自分のプロフィールを開いたときにも、届くのを待たずに使えるように（前回と同じ版でも覚える）
	rememberRelayList(relayList);
	if (relayList.created_at <= relayListAt) return false;
	relayListAt = relayList.created_at;
	const relays = parseRelayList(relayList);
	if (relays.length > 0) {
		session.relaysFromList = true;
		session.relays = relays;
		setRelays(relays);
	}
	return true;
}

/** 自分のプロフィールとフォロー。新しいものだけ反映し、フォローが変わったら合図を出す */
function applyBasics(events: NostrEvent[]) {
	const profile = latestBy(events, 0);
	if (profile && (!ownProfile || ownProfile.created_at < profile.created_at)) {
		ownProfile = profile;
		putProfileEvent(profile);
	}
	if (session.pubkey) requestProfile(session.pubkey);
	const contacts = latestBy(events, FOLLOW_LIST_KIND);
	if (contacts) applyContacts(contacts);
}

/** 自分のフォロー一覧（kind:3）。手元より新しいときだけ反映し、フォローが変わったら合図を出す */
function applyContacts(contacts: NostrEvent): boolean {
	if (contacts.pubkey !== session.pubkey) return false;
	if (!ownContacts || ownContacts.created_at < contacts.created_at) ownContacts = contacts;
	if (contacts.created_at <= contactsAt) return false;
	contactsAt = contacts.created_at;
	const next = followsOf(contacts);
	const changed =
		next.length !== session.follows.length || next.some((p, i) => p !== session.follows[i]);
	session.follows = next;
	if (changed) session.followsVersion++;
	return true;
}

/**
 * 自分のフォロー一覧について手元で分かっていること。event は取得した一覧そのもの（無ければ undefined）、
 * at は知っている中で一番新しい一覧の時刻（端末に覚えていた分を含む）
 */
export function ownContactsInfo(): { event: NostrEvent | undefined; at: number } {
	return { event: ownContacts, at: contactsAt };
}

/** 保存した・取り直した自分のフォロー一覧を反映して、端末にも覚える */
export function applyOwnContacts(contacts: NostrEvent) {
	const pubkey = session.pubkey;
	if (!pubkey || contacts.pubkey !== pubkey) return;
	applyContacts(contacts);
	saveCache(pubkey);
}

export async function loadReferencedEmojiSets() {
	const list = session.emojiList;
	if (!list) {
		session.referencedEmojiSets = [];
		return;
	}
	const addresses = tagValues(list, 'a')
		.map((a) => a.split(':'))
		.filter((p) => p[0] === '30030' && p.length >= 3);
	if (addresses.length === 0) {
		session.referencedEmojiSets = [];
		return;
	}
	const filters = addresses.map(([, author, ...rest]) => ({
		kinds: [30030],
		authors: [author],
		'#d': [rest.join(':')]
	}));
	const sets: NostrEvent[] = [];
	for (let i = 0; i < filters.length; i += 50) {
		sets.push(...(await fetchEvents(filters.slice(i, i + 50), { timeout: 8000 })));
	}
	session.referencedEmojiSets = latestPerD(sets, 30030);
}

export function endSession() {
	// 復号した平文（保存した検索・非公開のミュート・ブックマーク・リポスト／リアクションだけのミュート・リスト）は、
	// 起動のたびに復号を依頼しないよう端末に覚えているので、ログアウト（アカウントの切り替えも）したら消す。
	// 次にそのアカウントでログインしたときに一度だけ復号を依頼する
	savedSearches.forgetSynced();
	forgetPrivateMutes();
	// 開いた直後（まだログインを確かめる前）にも呼ばれるので、ログインしていたときだけ消す
	if (session.pubkey) forgetAllPrivateTags();
	savedSearches.use(null);
	clearDeletions();
	clearMutes();
	clearKindMutes();
	clearMyPins();
	clearMyPolls();
	clearBookmarks();
	ownContacts = undefined;
	session.pubkey = null;
	setSignerAccount(null);
	session.relays = [];
	session.relaysFromList = false;
	session.ready = false;
	session.loading = false;
	session.follows = [];
	session.emojiList = undefined;
	session.referencedEmojiSets = [];
	session.myEmojiSets = [];
	session.publicChats = [];
	session.pinnedChannels = [];
	session.pinnedLists = [];
	session.followSets = [];
	clearFollowSetSecrets();
	session.appSettings = { defaultReaction: DEFAULT_REACTION };
	// ログインしていなくても、URL で開いた投稿・プロフィールなどを読めるように、読み込み用の既定リレーを置く
	setRelays(settings.fallbackRelays.map((url) => ({ url, read: true, write: false })));
}

// ---- チャンネルのピン留め（NIP-78 kind:30078） ----

/** 最新版を取り直してから変更を当てて保存する（別端末での変更を消さないため） */
export async function updatePinnedChannels(
	change: (current: PinnedChannel[]) => PinnedChannel[]
): Promise<void> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	const latest = await fetchLatest(
		{ kinds: [30078], authors: [pubkey], '#d': [PINNED_CHANNELS_D] },
		{ ...ownDataRelays(), timeout: 6000 }
	);
	if (!latest && session.pinnedChannels.length > 0) {
		throw new Error(t.errors.savedPinsFailed);
	}
	const next = change(parsePinned(latest));
	await publish({
		kind: 30078,
		content: JSON.stringify({ version: 1, channels: next }),
		tags: [['d', PINNED_CHANNELS_D]],
		created_at: replaceableCreatedAt(latest)
	});
	session.pinnedChannels = next;
	saveCache(pubkey);
}

// ---- リストのピン留め（NIP-78 kind:30078） ----

/** リストのピン留めを足す／外す。最新版を取り直してから変更を当てて保存する（別端末での変更を消さないため） */
export async function setListPinned(d: string, pin: boolean): Promise<void> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	const latest = await fetchLatest(
		{ kinds: [30078], authors: [pubkey], '#d': [PINNED_LISTS_D] },
		{ ...ownDataRelays(), timeout: 6000 }
	);
	if (!latest && session.pinnedLists.length > 0) {
		throw new Error(t.errors.savedListPinsFailed);
	}
	const cur = parsePinnedLists(latest);
	const next = pin ? (cur.includes(d) ? cur : [...cur, d]) : cur.filter((x) => x !== d);
	await publish({
		kind: 30078,
		content: JSON.stringify({ version: 1, lists: next }),
		tags: [['d', PINNED_LISTS_D]],
		created_at: replaceableCreatedAt(latest)
	});
	if (session.pubkey !== pubkey) return;
	session.pinnedLists = next;
	saveCache(pubkey);
}

// ---- 参加中のチャンネル（NIP-51 kind:10005 公開チャットリスト） ----

/**
 * 公開チャットリスト（kind:10005）にチャンネルを足す／外す。
 * 丸ごと置き換わる形式なので、必ず最新版を取得してから変える。
 * content（非公開項目の暗号文）とほかのタグはそのまま残す。
 */
export async function updatePublicChats(change: {
	add?: { id: string; relay?: string };
	remove?: string;
}): Promise<void> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	const latest = await fetchLatest(
		{ kinds: [10005], authors: [pubkey] },
		{ ...ownDataRelays(), timeout: 6000 }
	);
	if (!latest && session.publicChats.length > 0) {
		// 取得に失敗した可能性があるので、上書きして消してしまわないよう止める
		throw new Error(t.errors.savedChannelsFailed);
	}
	let tags = latest ? latest.tags.map((t) => [...t]) : [];
	const remove = change.remove;
	if (remove) tags = tags.filter((t) => !(t[0] === 'e' && t[1] === remove));
	const add = change.add;
	if (add && !tags.some((t) => t[0] === 'e' && t[1] === add.id)) {
		tags.push(add.relay ? ['e', add.id, add.relay] : ['e', add.id]);
	}
	const event = await publish({
		kind: 10005,
		content: latest?.content ?? '',
		tags,
		created_at: replaceableCreatedAt(latest)
	});
	session.publicChats = tagValues(event, 'e');
	saveCache(pubkey);
}

// ---- リレーリスト（NIP-65 kind:10002） ----

/**
 * リレーリストを保存する。最新版を取得してから、r タグだけを差し替える（ほかのタグと content は残す）。
 * 読み込んだあとにほかの端末で変わっていたら、上書きせずに読み込み直して止める。
 */
export async function updateRelayList(next: RelayConfig[]): Promise<void> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	if (!next.some((r) => r.read) || !next.some((r) => r.write)) {
		throw new Error(t.errors.needReadWriteRelays);
	}
	const latest = await fetchLatest(
		{ kinds: [10002], authors: [pubkey] },
		{ ...ownDataRelays(), timeout: 6000 }
	);
	if (!latest && session.relaysFromList) {
		throw new Error(t.errors.savedRelaysFailed);
	}
	if (latest && applyRelayListEvent(latest)) {
		saveCache(pubkey);
		throw new Error(
			t.errors.relaysUpdatedElsewhere
		);
	}
	const others = latest ? latest.tags.filter((t) => t[0] !== 'r').map((t) => [...t]) : [];
	const newWrite = next.filter((r) => r.write).map((r) => r.url);
	// 今の書き込みリレー（publish の既定）に加えて、新しい書き込みリレーと、
	// リレーリストを探しに来るインデックスリレーにも送る（NIP-65：なるべく広く配る）
	const event = await publish(
		{
			kind: 10002,
			content: latest?.content ?? '',
			tags: [...relayListTags(next), ...others],
			created_at: replaceableCreatedAt(latest)
		},
		{ relays: [...new Set([...newWrite, ...settings.indexRelays])] }
	);
	relayListAt = event.created_at;
	session.relaysFromList = true;
	session.relays = parseRelayList(event);
	setRelays(session.relays);
	saveCache(pubkey);
}

// ---- 端末間で同期する設定（NIP-78 kind:30078） ----

/** 最新版を取り直してから変更を当てて保存する（暗号化はしない） */
export async function updateAppSettings(change: (current: AppSettings) => AppSettings): Promise<void> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	const latest = await fetchLatest(
		{ kinds: [30078], authors: [pubkey], '#d': [APP_SETTINGS_D] },
		{ ...ownDataRelays(), timeout: 6000 }
	);
	const next = change(parseAppSettings(latest));
	// 知らない項目も残すため、元の JSON に上書きする
	let base: Record<string, unknown> = {};
	try {
		base = latest ? (JSON.parse(latest.content) as Record<string, unknown>) : {};
	} catch {
		base = {};
	}
	await publish({
		kind: 30078,
		content: JSON.stringify({ ...base, version: 1, defaultReaction: next.defaultReaction }),
		tags: [['d', APP_SETTINGS_D]],
		created_at: replaceableCreatedAt(latest)
	});
	session.appSettings = next;
	saveCache(pubkey);
}

// ---- 絵文字の追加（kind:10030 / kind:30030） ----

export type EmojiDestination = { kind: 10030 } | { kind: 30030; d: string };

/**
 * 追加する emoji タグ。自分の絵文字リスト（kind:10030）に入れるときは、元の絵文字セットのアドレス（NIP-30 の4つ目）も残す。
 * 絵文字セット（kind:30030）に入れるときは、その絵文字はそのセットのものになるので付けない
 */
export function emojiTagFor(dest: EmojiDestination, emoji: CustomEmoji): string[] {
	const tag = ['emoji', emoji.shortcode, emoji.url];
	if (dest.kind === 10030 && emoji.address?.startsWith('30030:')) tag.push(emoji.address);
	return tag;
}

/** 自分の絵文字リスト（kind:10030）が、この絵文字セット（kind:30030 のアドレス）を入れているか */
export function hasEmojiSetRef(address: string): boolean {
	return !!session.emojiList?.tags.some((t) => t[0] === 'a' && t[1] === address);
}

/** 追加先（絵文字リスト・自分の絵文字セット）に、同じショートコードの絵文字があるか */
export function emojiInDestination(dest: EmojiDestination, shortcode: string): boolean {
	const event =
		dest.kind === 10030 ? session.emojiList : session.myEmojiSets.find((e) => dTag(e) === dest.d);
	return !!event?.tags.some((t) => t[0] === 'emoji' && t[1] === shortcode);
}

/**
 * ほかの人の絵文字セット（kind:30030）を、セットごと自分の絵文字リスト（kind:10030）に入れる（NIP-51 の a タグ）。
 * 中身は写さないので、作った人がセットを更新すると自分の側にも反映される。
 * 絵文字リストは丸ごと置き換わる形式なので、必ず最新版を取ってから足す（content と既存のタグはそのまま残す）
 */
export async function addEmojiSetRef(address: string, relayHint = ''): Promise<NostrEvent> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	if (!address.startsWith('30030:')) throw new Error(t.errors.notEmojiSet);
	const latest = await fetchLatest({ kinds: [10030], authors: [pubkey] }, { ...ownDataRelays(), timeout: 8000 });
	if (!latest && session.emojiList) {
		// 取得に失敗した可能性があるので、上書きして消してしまわないよう止める
		throw new Error(t.errors.latestEmojiListFailed);
	}
	const tags = latest ? latest.tags.map((t) => [...t]) : [];
	if (tags.some((t) => t[0] === 'a' && t[1] === address)) {
		throw new Error(t.errors.emojiSetAlreadyAdded);
	}
	tags.push(relayHint ? ['a', address, relayHint] : ['a', address]);
	const event = await publish({
		kind: 10030,
		content: latest?.content ?? '',
		tags,
		created_at: replaceableCreatedAt(latest)
	});
	session.emojiList = event;
	saveCache(pubkey);
	// 足したセットの絵文字をピッカーで使えるように読み込む
	void loadReferencedEmojiSets().then(() => saveCache(pubkey));
	return event;
}

/**
 * 自分の絵文字リスト（kind:10030）から、絵文字セット（a タグ、kind:30030 のアドレス）か
 * 1つずつ足した絵文字（emoji タグ、ショートコード）を外す。
 * 丸ごと置き換わる形式なので、必ず最新版を取ってから外す（content と、ほかのタグはそのまま残す）
 */
export async function removeFromEmojiList(
	item: { type: 'a'; address: string } | { type: 'emoji'; shortcode: string }
): Promise<NostrEvent | undefined> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	const latest = await fetchLatest({ kinds: [10030], authors: [pubkey] }, { ...ownDataRelays(), timeout: 8000 });
	if (!latest) {
		// 取得に失敗した可能性があるので、上書きして消してしまわないよう止める
		throw new Error(t.errors.latestEmojiListFailed);
	}
	const hit = (tag: string[]) =>
		item.type === 'a' ? tag[0] === 'a' && tag[1] === item.address : tag[0] === 'emoji' && tag[1] === item.shortcode;
	const tags = latest.tags.filter((tag) => !hit(tag)).map((tag) => [...tag]);
	if (tags.length === latest.tags.length) {
		// ほかの端末などで、もう外してある
		session.emojiList = latest;
	} else {
		session.emojiList = await publish({
			kind: 10030,
			content: latest.content,
			tags,
			created_at: replaceableCreatedAt(latest)
		});
	}
	if (item.type === 'a') {
		session.referencedEmojiSets = session.referencedEmojiSets.filter((e) => addressOf(e) !== item.address);
	}
	saveCache(pubkey);
	return session.emojiList;
}

/**
 * 絵文字を絵文字リスト／絵文字セットに追記する。
 * どちらも丸ごと置き換わる形式なので、必ず最新版を取得してから追記する。
 * content（非公開項目の暗号文）と既存のタグはそのまま残す。
 */
export async function addEmojiTo(dest: EmojiDestination, emoji: CustomEmoji): Promise<NostrEvent> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error(t.errors.notLoggedIn);
	const filter =
		dest.kind === 10030
			? { kinds: [10030], authors: [pubkey] }
			: { kinds: [30030], authors: [pubkey], '#d': [dest.d] };
	const latest = await fetchLatest(filter, { ...ownDataRelays(), timeout: 8000 });

	const known =
		dest.kind === 10030 ? !!session.emojiList : session.myEmojiSets.some((e) => dTag(e) === dest.d);
	if (!latest && known) {
		// 取得に失敗した可能性があるので、上書きして消してしまわないよう止める
		throw new Error(t.errors.latestEmojiTargetFailed);
	}

	const tags = latest ? latest.tags.map((t) => [...t]) : dest.kind === 30030 ? [['d', dest.d]] : [];
	if (tags.some((t) => t[0] === 'emoji' && t[1] === emoji.shortcode)) {
		throw new Error(t.errors.emojiAlreadyRegistered(emoji.shortcode));
	}
	tags.push(emojiTagFor(dest, emoji));

	const event = await publish({
		kind: dest.kind,
		content: latest?.content ?? '',
		tags,
		created_at: replaceableCreatedAt(latest)
	});
	if (dest.kind === 10030) {
		session.emojiList = event;
	} else {
		session.myEmojiSets = [...session.myEmojiSets.filter((e) => dTag(e) !== dest.d), event];
		session.referencedEmojiSets = session.referencedEmojiSets.map((e) =>
			e.pubkey === pubkey && dTag(e) === dest.d ? event : e
		);
	}
	saveCache(pubkey);
	return event;
}
