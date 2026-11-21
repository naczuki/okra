import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { fetchEvents } from './client';
import type { NostrEvent, Profile } from './types';
import { settings } from '../stores/settings.svelte';
import { addressOf, emojiTags, isSafeUrl } from './tags';

// ---- プロフィール（kind:0） ----

export const profiles = new SvelteMap<string, Profile>();
/** 問い合わせたが見つからなかったプロフィール */
export const missingProfiles = new SvelteSet<string>();
const requestedProfiles = new Set<string>();
let profileQueue: string[] = [];
let profileTimer: ReturnType<typeof setTimeout> | undefined;

export function parseProfile(event: NostrEvent): Profile | undefined {
	try {
		const json = JSON.parse(event.content) as Record<string, unknown>;
		const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
		return {
			pubkey: event.pubkey,
			name: str(json.name),
			display_name: str(json.display_name) ?? str(json.displayName),
			picture: isSafeUrl(str(json.picture)) ? str(json.picture) : undefined,
			banner: isSafeUrl(str(json.banner)) ? str(json.banner) : undefined,
			about: str(json.about),
			nip05: str(json.nip05),
			lud16: str(json.lud16),
			lud06: str(json.lud06),
			emojis: Object.fromEntries(emojiTags(event).map((e) => [e.shortcode, e.url])),
			created_at: event.created_at
		};
	} catch {
		return undefined;
	}
}

export function putProfileEvent(event: NostrEvent) {
	const current = profiles.get(event.pubkey);
	if (current && current.created_at >= event.created_at) return;
	const profile = parseProfile(event);
	if (profile) {
		profiles.set(event.pubkey, profile);
		missingProfiles.delete(event.pubkey);
	}
}

/** プロフィールを取りに行く（まとめて問い合わせる） */
export function requestProfile(pubkey: string) {
	if (requestedProfiles.has(pubkey)) return;
	requestedProfiles.add(pubkey);
	profileQueue.push(pubkey);
	clearTimeout(profileTimer);
	profileTimer = setTimeout(flushProfiles, 150);
}

async function flushProfiles() {
	while (profileQueue.length > 0) {
		const batch = profileQueue.splice(0, 200);
		const events = await fetchEvents(
			{ kinds: [0], authors: batch },
			{ relays: settings.indexRelays, withDefault: true, timeout: 8000 }
		);
		for (const e of events) putProfileEvent(e);
		for (const pk of batch) if (!profiles.has(pk)) missingProfiles.add(pk);
	}
}

/**
 * この人のプロフィールを今すぐ取り直す（画面の再読み込み用）。
 * requestProfile と違い、前に問い合わせた人・見つからなかった人でももう一度探しに行く。
 * relays を渡すと、インデックスリレーと既定の読み込みリレーに加えてそこも探す（その人の書き込みリレーなど）
 */
export async function refreshProfile(pubkey: string, relays: string[] = []): Promise<void> {
	requestedProfiles.add(pubkey);
	const events = await fetchEvents(
		{ kinds: [0], authors: [pubkey] },
		{ relays: [...new Set([...settings.indexRelays, ...relays])], withDefault: true, timeout: 8000 }
	);
	for (const e of events) putProfileEvent(e);
	if (!profiles.has(pubkey)) missingProfiles.add(pubkey);
}

export function displayName(pubkey: string): string {
	const p = profiles.get(pubkey);
	return p?.display_name || p?.name || pubkey.slice(0, 8);
}

// ---- イベント（ID指定） ----

export const eventCache = new SvelteMap<string, NostrEvent>();
/** どこを探しても見つからなかったイベント */
export const missingEvents = new SvelteSet<string>();
const requestedEvents = new Set<string>();
let eventQueue: { id: string; relays: string[]; author?: string }[] = [];
let eventTimer: ReturnType<typeof setTimeout> | undefined;

export function putEvent(event: NostrEvent) {
	if (!eventCache.has(event.id)) eventCache.set(event.id, event);
	missingEvents.delete(event.id);
}

/**
 * ID 指定でイベントを取りに行く（まとめて問い合わせる）。
 * 既定リレー＋リレーヒントで見つからなければ、作者が分かっているものは
 * 作者の書き込みリレー（NIP-65）にも探しに行く。（まとめたーの探し方と同じ）
 */
export function requestEvent(id: string, relays: string[] = [], author?: string) {
	if (eventCache.has(id) || requestedEvents.has(id)) return;
	requestedEvents.add(id);
	eventQueue.push({ id, relays, author });
	clearTimeout(eventTimer);
	eventTimer = setTimeout(flushEvents, 100);
}

const wsOnly = (rs: string[]) => rs.filter((r) => r.startsWith('wss://'));

async function flushEvents() {
	const queue = eventQueue;
	eventQueue = [];
	const hints = [...new Set(wsOnly(queue.flatMap((q) => q.relays)))];
	for (let i = 0; i < queue.length; i += 100) {
		const ids = queue.slice(i, i + 100).map((q) => q.id);
		const events = await fetchEvents({ ids }, { relays: hints, withDefault: true, timeout: 8000 });
		for (const e of events) putEvent(e);
	}

	// 見つからなかったもの：作者の書き込みリレーを探す
	const notFound = queue.filter((q) => !eventCache.has(q.id));
	const authors = [...new Set(notFound.map((q) => q.author).filter((a): a is string => !!a))];
	const writeRelaysOf = await authorWriteRelays(authors);
	for (const author of authors) {
		const relays = writeRelaysOf.get(author) ?? [];
		if (relays.length === 0) continue;
		const ids = notFound.filter((q) => q.author === author).map((q) => q.id);
		const events = await fetchEvents({ ids }, { relays, timeout: 8000 });
		for (const e of events) putEvent(e);
	}
	for (const q of notFound) {
		if (!eventCache.has(q.id)) missingEvents.add(q.id);
	}
}

/** 作者ごとの書き込みリレー（NIP-65 kind:10002、最大5つ） */
async function authorWriteRelays(authors: string[]): Promise<Map<string, string[]>> {
	const out = new Map<string, string[]>();
	if (authors.length === 0) return out;
	const lists = await fetchEvents(
		{ kinds: [10002], authors },
		{ relays: settings.indexRelays, withDefault: true, timeout: 6000 }
	);
	for (const list of lists.sort((a, b) => a.created_at - b.created_at)) {
		out.set(
			list.pubkey,
			wsOnly(
				list.tags
					.filter((t) => t[0] === 'r' && t[1] && (!t[2] || t[2] === 'write'))
					.map((t) => t[1])
			).slice(0, 5)
		);
	}
	return out;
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
	if (!current || current.created_at < event.created_at) addressCache.set(key, event);
	missingAddresses.delete(key);
	putEvent(event);
}

export function requestAddress(kind: number, pubkey: string, identifier: string, relays: string[] = []) {
	const key = addressKey(kind, pubkey, identifier);
	if (addressCache.has(key) || requestedAddresses.has(key)) return;
	requestedAddresses.add(key);
	addressQueue.push({ kind, pubkey, identifier, relays });
	clearTimeout(addressTimer);
	addressTimer = setTimeout(flushAddresses, 100);
}

async function flushAddresses() {
	const queue = addressQueue;
	addressQueue = [];
	const hints = [...new Set(wsOnly(queue.flatMap((q) => q.relays)))];
	const filterOf = (q: (typeof queue)[number]) => ({
		kinds: [q.kind],
		authors: [q.pubkey],
		'#d': [q.identifier]
	});
	for (let i = 0; i < queue.length; i += 30) {
		const events = await fetchEvents(queue.slice(i, i + 30).map(filterOf), {
			relays: hints,
			withDefault: true,
			timeout: 8000
		});
		for (const e of events) putAddressable(e);
	}
	// 見つからなかったものは作者の書き込みリレーを探す
	const notFound = queue.filter((q) => !addressCache.has(addressKey(q.kind, q.pubkey, q.identifier)));
	const writeRelaysOf = await authorWriteRelays([...new Set(notFound.map((q) => q.pubkey))]);
	for (const [author, relays] of writeRelaysOf) {
		if (relays.length === 0) continue;
		const events = await fetchEvents(
			notFound.filter((q) => q.pubkey === author).map(filterOf),
			{ relays, timeout: 8000 }
		);
		for (const e of events) putAddressable(e);
	}
	for (const q of notFound) {
		const key = addressKey(q.kind, q.pubkey, q.identifier);
		if (!addressCache.has(key)) missingAddresses.add(key);
	}
}
