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
import { settings } from '../stores/settings.svelte';

export type { LazyFilter };

export const rxNostr = createRxNostr({
	verifier,
	connectionStrategy: 'lazy-keep',
	// 応答の遅いリレーを待ちすぎない（まとめたーと同じ 4 秒）
	eoseTimeout: 4_000,
	okTimeout: 15_000
});

/** イベントID -> 受け取ったリレー（リレーヒント用） */
const seenOn = new Map<string, string>();

const relayKey = (url: string) => url.trim().toLowerCase().replace(/\/+$/, '');

/** 検索リレーは ID 指定の取得に応じないことがあるので、リレーヒントには使わない */
function isSearchRelay(url: string): boolean {
	const key = relayKey(url);
	return settings.searchRelays.some((r) => relayKey(r) === key);
}

export function relayHint(id: string): string {
	const url = seenOn.get(id);
	return url && !isSearchRelay(url) ? url : '';
}

function remember(packet: EventPacket) {
	const current = seenOn.get(packet.event.id);
	// まだ無いか、検索リレーでしか見ていなかったものは普通のリレーで上書きする
	if (!current || (isSearchRelay(current) && !isSearchRelay(packet.from))) {
		seenOn.set(packet.event.id, packet.from);
	}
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

interface QueryOptions {
	/** 指定するとそのリレーだけに問い合わせる */
	relays?: string[];
	/** relays に加えて既定の読み込みリレーも使う */
	withDefault?: boolean;
	timeout?: number;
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
	opts: QueryOptions = {}
): Promise<NostrEvent[]> {
	return fetchEventsWithStats(filters, opts).then((r) => r.events);
}

/**
 * fetchEvents と同じだが、届いたものを少しずつ onBatch に渡す（全リレーの返事を待たずに表示するため）
 */
export function streamEvents(
	filters: LazyFilter | LazyFilter[],
	onBatch: (events: NostrEvent[]) => void,
	opts: QueryOptions = {}
): Promise<NostrEvent[]> {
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
		return r.events;
	});
}

/** fetchEvents と同じ。加えてリレーごとの件数・最古時刻を返す（ページングの判断用） */
export function fetchEventsWithStats(
	filters: LazyFilter | LazyFilter[],
	opts: QueryOptions & { onEvent?: (event: NostrEvent) => void } = {}
): Promise<{ events: NostrEvent[]; stats: RelayStats }> {
	return new Promise((resolve) => {
		const req = createRxBackwardReq();
		const events = new Map<string, NostrEvent>();
		const stats: RelayStats = new Map();
		let finished = false;
		const finish = () => {
			if (finished) return;
			finished = true;
			clearTimeout(timer);
			sub?.unsubscribe();
			resolve({ events: [...events.values()], stats });
		};
		const timer = setTimeout(finish, opts.timeout ?? 12_000);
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
				}
			},
			complete: finish,
			error: finish
		});
		req.emit(filters);
		req.over();
	});
}

/** 置き換え可能イベントの最新版を1件取得する */
export async function fetchLatest(
	filter: LazyFilter,
	opts: QueryOptions = {}
): Promise<NostrEvent | undefined> {
	const events = await fetchEvents(filter, opts);
	return events.sort((a, b) => b.created_at - a.created_at)[0];
}

export interface Subscription {
	/** フィルタを差し替える */
	update(filters: LazyFilter | LazyFilter[]): void;
	close(): void;
}

/** 新着を購読し続ける */
export function subscribe(
	filters: LazyFilter | LazyFilter[] | null,
	onEvent: (event: NostrEvent) => void,
	opts: QueryOptions = {}
): Subscription {
	const req = createRxForwardReq();
	const seen = new Set<string>();
	const sub = rxNostr.use(req, useOptions(opts)).subscribe({
		next: (packet) => {
			remember(packet);
			if (seen.has(packet.event.id)) return;
			seen.add(packet.event.id);
			onEvent(packet.event as NostrEvent);
		}
	});
	if (filters) req.emit(filters);
	return {
		update: (f) => req.emit(f),
		close: () => sub.unsubscribe()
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

/** window.nostr（nostr-login）で署名だけする（ザップリクエストなど、リレーに送らないもの） */
export async function signEvent(params: EventParams): Promise<NostrEvent> {
	return (await signer.signEvent({
		kind: params.kind,
		content: params.content,
		tags: params.tags as never,
		created_at: params.created_at ?? Math.floor(Date.now() / 1000)
	})) as NostrEvent;
}

/**
 * window.nostr（nostr-login）で署名して送る。1つでもOKが返れば成功。
 * relays を渡すと既定の書き込みリレーに加えてそこにも送る。only なら relays だけに送る
 */
export async function publish(
	params: EventParams,
	opts: { relays?: string[]; only?: boolean } = {}
): Promise<NostrEvent> {
	if (opts.only && !opts.relays?.length) throw new Error('送り先のリレーがありません');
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
		// 署名済みイベントはrx-nostr側で再署名されない
		const sub = rxNostr.send(event as never, sendOpts).subscribe({
			next: (packet) => {
				if (packet.ok && !ok) {
					ok = true;
					resolve();
				}
			},
			complete: () => {
				if (!ok) reject(new Error('どのリレーにも受け付けられませんでした'));
			},
			error: (e) => {
				if (!ok) reject(e instanceof Error ? e : new Error(String(e)));
			}
		});
		setTimeout(() => {
			if (!ok) {
				sub.unsubscribe();
				reject(new Error('送信がタイムアウトしました'));
			}
		}, 20_000);
	});
	seenOn.set(event.id, (opts.only ? opts.relays?.[0] : writeRelays()[0]) ?? '');
	return event;
}
