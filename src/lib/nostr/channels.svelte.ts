import { SvelteMap } from 'svelte/reactivity';
import { fetchEvents } from './client';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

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

const HEX64_RE = /^[0-9a-f]{64}$/;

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

/** kind:41 が指しているチャンネル（kind:40 の ID） */
export function updateTarget(event: NostrEvent): string | undefined {
	const es = event.tags.filter((t) => t[0] === 'e' && t[1] && HEX64_RE.test(t[1]));
	return (es.find((t) => t[3] === 'root') ?? es[0])?.[1];
}

/** kind:40 と、作成者による最新の kind:41 からチャンネル情報を作る（NIP-28：作成者以外の kind:41 は無視） */
function buildInfo(create: NostrEvent, updates: NostrEvent[], relayHints: string[]): ChannelInfo {
	const base = parseMeta(create.content);
	const update = updates
		.filter((e) => e.kind === 41 && e.pubkey === create.pubkey && updateTarget(e) === create.id)
		.sort((a, b) => b.created_at - a.created_at)[0];
	const meta = update ? { ...base, ...stripUndefined(parseMeta(update.content)) } : base;
	return {
		id: create.id,
		creator: create.pubkey,
		name: meta.name || t.common.unnamedChannel,
		about: meta.about ?? '',
		picture: meta.picture,
		relays: [...new Set([...(meta.relays ?? []), ...relayHints])],
		createEvent: create
	};
}

/**
 * kind:40 と、作成者による最新の kind:41 からチャンネル情報を作る。
 * force なら持っていても聞き直す（画面の再読み込みで、名前・説明の変更を拾う）。見つからなければ持っているものを返す
 */
export function loadChannel(
	id: string,
	relayHints: string[] = [],
	force = false
): Promise<ChannelInfo | undefined> {
	const cached = channels.get(id);
	if (cached && !force) return Promise.resolve(cached);
	const pending = loading.get(id);
	if (pending) return pending;

	const p = (async () => {
		const events = await fetchEvents(
			[{ ids: [id] }, { kinds: [41], '#e': [id] }],
			{ relays: relayHints, withDefault: true, timeout: 8000 }
		);
		const create = events.find((e) => e.id === id && e.kind === 40);
		if (!create) return channels.get(id);
		const info = buildInfo(create, events, relayHints);
		channels.set(id, info);
		return info;
	})();
	loading.set(id, p);
	p.finally(() => loading.delete(id));
	return p;
}

/**
 * まとめて読み込む（チャンネル一覧・検索結果用）。1件ずつ問い合わせないよう、まだ無いものを1回で取る。
 * seed は手元にある kind:40 / kind:41（検索結果など）。
 */
export async function loadChannels(
	ids: string[],
	opts: { relays?: string[]; seed?: NostrEvent[] } = {}
): Promise<void> {
	const unique = [...new Set(ids.filter((id) => HEX64_RE.test(id)))];
	const waiting = unique.map((id) => loading.get(id)).filter((p) => !!p);
	const missing = unique.filter((id) => !channels.has(id) && !loading.has(id));
	if (missing.length > 0) {
		const seed = opts.seed ?? [];
		const p = (async () => {
			const seeded = new Set(seed.filter((e) => e.kind === 40).map((e) => e.id));
			const needCreate = missing.filter((id) => !seeded.has(id));
			const fetched: NostrEvent[] = [];
			for (let i = 0; i < missing.length; i += 100) {
				const part = missing.slice(i, i + 100);
				const partCreate = needCreate.filter((id) => part.includes(id));
				const filters = [
					...(partCreate.length ? [{ ids: partCreate }] : []),
					{ kinds: [41], '#e': part }
				];
				fetched.push(
					...(await fetchEvents(filters, {
						relays: opts.relays ?? [],
						withDefault: true,
						timeout: 8000
					}))
				);
			}
			const all = [...seed, ...fetched];
			for (const id of missing) {
				const create = all.find((e) => e.id === id && e.kind === 40);
				if (create && !channels.has(id)) channels.set(id, buildInfo(create, all, []));
			}
		})();
		for (const id of missing) {
			const one = p.then(() => channels.get(id));
			loading.set(id, one);
			one.finally(() => loading.delete(id));
		}
		waiting.push(p.then(() => undefined));
	}
	await Promise.all(waiting);
}

/**
 * チャンネルを検索する（NIP-50。kind:40 の作成と kind:41 の更新から探す）。
 * 見つかったチャンネルの ID を返す（読み込めたものだけ）。
 */
export async function searchChannels(query: string): Promise<string[]> {
	const q = query.trim();
	if (!q) return [];
	const events = await fetchEvents(
		{ kinds: [40, 41], search: q, limit: 50 },
		{ relays: settings.searchRelays, timeout: 10_000 }
	);
	const ids: string[] = [];
	for (const e of events) {
		const id = e.kind === 40 ? e.id : e.kind === 41 ? updateTarget(e) : undefined;
		if (id && !ids.includes(id)) ids.push(id);
	}
	await loadChannels(ids, { seed: events });
	return ids.filter((id) => channels.has(id));
}

function stripUndefined<T extends object>(o: T): Partial<T> {
	return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
