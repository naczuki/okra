import { SvelteMap } from 'svelte/reactivity';
import { fetchEvents } from './client';
import type { NostrEvent, Profile } from './types';
import { settings } from '../stores/settings.svelte';
import { emojiTags } from './tags';

// ---- プロフィール（kind:0） ----

export const profiles = new SvelteMap<string, Profile>();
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
			picture: str(json.picture),
			banner: str(json.banner),
			about: str(json.about),
			nip05: str(json.nip05),
			lud16: str(json.lud16),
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
	if (profile) profiles.set(event.pubkey, profile);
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
	}
}

export function displayName(pubkey: string): string {
	const p = profiles.get(pubkey);
	return p?.display_name || p?.name || pubkey.slice(0, 8);
}

// ---- イベント（ID指定） ----

export const eventCache = new SvelteMap<string, NostrEvent>();
const requestedEvents = new Set<string>();
let eventQueue: { id: string; relays: string[] }[] = [];
let eventTimer: ReturnType<typeof setTimeout> | undefined;

export function putEvent(event: NostrEvent) {
	if (!eventCache.has(event.id)) eventCache.set(event.id, event);
}

export function requestEvent(id: string, relays: string[] = []) {
	if (eventCache.has(id) || requestedEvents.has(id)) return;
	requestedEvents.add(id);
	eventQueue.push({ id, relays });
	clearTimeout(eventTimer);
	eventTimer = setTimeout(flushEvents, 100);
}

async function flushEvents() {
	const queue = eventQueue;
	eventQueue = [];
	const hints = [...new Set(queue.flatMap((q) => q.relays))].filter((r) => r.startsWith('wss://'));
	for (let i = 0; i < queue.length; i += 100) {
		const ids = queue.slice(i, i + 100).map((q) => q.id);
		const events = await fetchEvents({ ids }, { relays: hints, withDefault: true, timeout: 8000 });
		for (const e of events) putEvent(e);
	}
}
