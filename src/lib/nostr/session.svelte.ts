import { fetchEvents, fetchLatest, publish, replaceableCreatedAt, setRelays, writeRelays } from './client';
import { putProfileEvent, requestProfile } from './cache.svelte';
import { addressOf, dTag, emojiTags, isSafeUrl, SHORTCODE_RE, tagValues } from './tags';
import type { CustomEmoji, NostrEvent, ReactionChoice, RelayConfig } from './types';
import { settings } from '../stores/settings.svelte';

/** NIP-78 アプリ専用データの d タグ（チャンネルのピン留め） */
export const PINNED_CHANNELS_D = 'nosmado/pinned-channels';
/** NIP-78 アプリ専用データの d タグ（端末間で同期する設定。今はデフォルトのリアクション） */
export const APP_SETTINGS_D = 'nosmado/settings';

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
	/** kind:30000 フォローセット */
	followSets: [] as NostrEvent[],
	/** kind:30078 に保存した、端末間で同期する設定 */
	appSettings: { defaultReaction: DEFAULT_REACTION } as AppSettings
});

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

function parseRelayList(event: NostrEvent | undefined): RelayConfig[] {
	if (!event) return [];
	const map = new Map<string, RelayConfig>();
	for (const t of event.tags) {
		if (t[0] !== 'r' || !t[1]?.startsWith('ws')) continue;
		const mode = t[2];
		map.set(t[1], { url: t[1], read: !mode || mode === 'read', write: !mode || mode === 'write' });
	}
	return [...map.values()];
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
function ownDataRelays() {
	return { relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true };
}

export async function startSession(pubkey: string) {
	session.pubkey = pubkey;
	session.loading = true;
	session.ready = false;

	const bootstrap = [...new Set([...settings.indexRelays, ...settings.fallbackRelays])];

	// 1. リレーリスト（NIP-65）
	const relayList = await fetchLatest(
		{ kinds: [10002], authors: [pubkey] },
		{ relays: bootstrap, timeout: 6000 }
	);
	if (session.pubkey !== pubkey) return;
	const relays = parseRelayList(relayList);
	session.relaysFromList = relays.length > 0;
	session.relays =
		relays.length > 0
			? relays
			: settings.fallbackRelays.map((url) => ({ url, read: true, write: true }));
	setRelays(session.relays);

	// 2. フォロー・絵文字・チャンネル・ピン留め・リストをまとめて取得
	const events = await fetchEvents(
		[
			{ kinds: [0, 3, 10030, 10005], authors: [pubkey] },
			{ kinds: [30078], authors: [pubkey], '#d': [PINNED_CHANNELS_D, APP_SETTINGS_D] },
			{ kinds: [30000, 30030], authors: [pubkey] }
		],
		{ ...ownDataRelays(), timeout: 8000 }
	);
	if (session.pubkey !== pubkey) return;

	const profile = latestBy(events, 0);
	if (profile) putProfileEvent(profile);
	requestProfile(pubkey);

	const contacts = latestBy(events, 3);
	session.follows = contacts ? [...new Set(tagValues(contacts, 'p'))] : [];
	session.emojiList = latestBy(events, 10030);
	const chats = latestBy(events, 10005);
	session.publicChats = chats ? tagValues(chats, 'e') : [];
	session.pinnedChannels = parsePinned(latestWithD(events, 30078, PINNED_CHANNELS_D));
	session.appSettings = parseAppSettings(latestWithD(events, 30078, APP_SETTINGS_D));
	session.followSets = latestPerD(events, 30000).filter((e) => e.tags.some((t) => t[0] === 'p'));
	session.myEmojiSets = latestPerD(events, 30030);

	session.loading = false;
	session.ready = true;

	// 3. 絵文字リストが参照している絵文字セット
	await loadReferencedEmojiSets();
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
	session.pubkey = null;
	session.ready = false;
	session.loading = false;
	session.follows = [];
	session.emojiList = undefined;
	session.referencedEmojiSets = [];
	session.myEmojiSets = [];
	session.publicChats = [];
	session.pinnedChannels = [];
	session.followSets = [];
	session.appSettings = { defaultReaction: DEFAULT_REACTION };
}

// ---- チャンネルのピン留め（NIP-78 kind:30078） ----

/** 最新版を取り直してから変更を当てて保存する（別端末での変更を消さないため） */
export async function updatePinnedChannels(
	change: (current: PinnedChannel[]) => PinnedChannel[]
): Promise<void> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error('ログインしていません');
	const latest = await fetchLatest(
		{ kinds: [30078], authors: [pubkey], '#d': [PINNED_CHANNELS_D] },
		{ ...ownDataRelays(), timeout: 6000 }
	);
	if (!latest && session.pinnedChannels.length > 0) {
		throw new Error('保存済みのピン留めを取得できませんでした。時間をおいて試してください');
	}
	const next = change(parsePinned(latest));
	await publish({
		kind: 30078,
		content: JSON.stringify({ version: 1, channels: next }),
		tags: [['d', PINNED_CHANNELS_D]],
		created_at: replaceableCreatedAt(latest)
	});
	session.pinnedChannels = next;
}

// ---- 端末間で同期する設定（NIP-78 kind:30078） ----

/** 最新版を取り直してから変更を当てて保存する（暗号化はしない） */
export async function updateAppSettings(change: (current: AppSettings) => AppSettings): Promise<void> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error('ログインしていません');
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
}

// ---- 絵文字の追加（kind:10030 / kind:30030） ----

export type EmojiDestination = { kind: 10030 } | { kind: 30030; d: string };

/**
 * 絵文字を絵文字リスト／絵文字セットに追記する。
 * どちらも丸ごと置き換わる形式なので、必ず最新版を取得してから追記する。
 * content（非公開項目の暗号文）と既存のタグはそのまま残す。
 */
export async function addEmojiTo(dest: EmojiDestination, emoji: CustomEmoji): Promise<NostrEvent> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error('ログインしていません');
	const filter =
		dest.kind === 10030
			? { kinds: [10030], authors: [pubkey] }
			: { kinds: [30030], authors: [pubkey], '#d': [dest.d] };
	const latest = await fetchLatest(filter, { ...ownDataRelays(), timeout: 8000 });

	const known =
		dest.kind === 10030 ? !!session.emojiList : session.myEmojiSets.some((e) => dTag(e) === dest.d);
	if (!latest && known) {
		// 取得に失敗した可能性があるので、上書きして消してしまわないよう止める
		throw new Error('追加先の最新版を取得できませんでした。時間をおいて試してください');
	}

	const tags = latest ? latest.tags.map((t) => [...t]) : dest.kind === 30030 ? [['d', dest.d]] : [];
	if (tags.some((t) => t[0] === 'emoji' && t[1] === emoji.shortcode)) {
		throw new Error(`:${emoji.shortcode}: はすでに登録されています`);
	}
	tags.push(['emoji', emoji.shortcode, emoji.url]);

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
	return event;
}
