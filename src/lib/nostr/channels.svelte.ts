import { SvelteMap } from 'svelte/reactivity';
import { fetchEvents } from './client';
import type { NostrEvent } from './types';

/** NIP-28 公開チャット */
export interface ChannelInfo {
	id: string;
	creator: string;
	name: string;
	about: string;
	picture?: string;
	relays: string[];
	createEvent: NostrEvent;
}

export const channels = new SvelteMap<string, ChannelInfo>();
const loading = new Map<string, Promise<ChannelInfo | undefined>>();

function parseMeta(content: string) {
	try {
		const json = JSON.parse(content) as Record<string, unknown>;
		return {
			name: typeof json.name === 'string' ? json.name : undefined,
			about: typeof json.about === 'string' ? json.about : undefined,
			picture: typeof json.picture === 'string' ? json.picture : undefined,
			relays: Array.isArray(json.relays)
				? json.relays.filter((r): r is string => typeof r === 'string' && r.startsWith('ws'))
				: undefined
		};
	} catch {
		return {};
	}
}

/** kind:40 と、作成者による最新の kind:41 からチャンネル情報を作る */
export function loadChannel(id: string, relayHints: string[] = []): Promise<ChannelInfo | undefined> {
	const cached = channels.get(id);
	if (cached) return Promise.resolve(cached);
	const pending = loading.get(id);
	if (pending) return pending;

	const p = (async () => {
		const events = await fetchEvents(
			[{ ids: [id] }, { kinds: [41], '#e': [id] }],
			{ relays: relayHints, withDefault: true, timeout: 8000 }
		);
		const create = events.find((e) => e.id === id && e.kind === 40);
		if (!create) return undefined;
		const base = parseMeta(create.content);
		const update = events
			.filter((e) => e.kind === 41 && e.pubkey === create.pubkey)
			.sort((a, b) => b.created_at - a.created_at)[0];
		const meta = update ? { ...base, ...stripUndefined(parseMeta(update.content)) } : base;
		const info: ChannelInfo = {
			id,
			creator: create.pubkey,
			name: meta.name || '(名前なしチャンネル)',
			about: meta.about ?? '',
			picture: meta.picture,
			relays: [...new Set([...(meta.relays ?? []), ...relayHints])],
			createEvent: create
		};
		channels.set(id, info);
		return info;
	})();
	loading.set(id, p);
	p.finally(() => loading.delete(id));
	return p;
}

function stripUndefined<T extends object>(o: T): Partial<T> {
	return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
