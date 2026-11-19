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

export type { LazyFilter };

export const rxNostr = createRxNostr({
	verifier,
	connectionStrategy: 'lazy-keep',
	eoseTimeout: 10_000,
	okTimeout: 15_000
});

/** イベントID -> 最初に受け取ったリレー（リレーヒント用） */
const seenOn = new Map<string, string>();

export function relayHint(id: string): string {
	return seenOn.get(id) ?? '';
}

function remember(packet: EventPacket) {
	if (!seenOn.has(packet.event.id)) seenOn.set(packet.event.id, packet.from);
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

/** 過去のイベントを取得する（全リレーのEOSEかタイムアウトで終わる） */
export function fetchEvents(
	filters: LazyFilter | LazyFilter[],
	opts: QueryOptions = {}
): Promise<NostrEvent[]> {
	return new Promise((resolve) => {
		const req = createRxBackwardReq();
		const events = new Map<string, NostrEvent>();
		let finished = false;
		const finish = () => {
			if (finished) return;
			finished = true;
			clearTimeout(timer);
			sub?.unsubscribe();
			resolve([...events.values()]);
		};
		const timer = setTimeout(finish, opts.timeout ?? 12_000);
		const sub = rxNostr.use(req, useOptions(opts)).subscribe({
			next: (packet) => {
				remember(packet);
				if (!events.has(packet.event.id)) events.set(packet.event.id, packet.event as NostrEvent);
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

/** window.nostr（nostr-login）で署名して送る。1つでもOKが返れば成功 */
export async function publish(
	params: EventParams,
	opts: { relays?: string[] } = {}
): Promise<NostrEvent> {
	const event = (await signer.signEvent({
		kind: params.kind,
		content: params.content,
		tags: params.tags as never,
		created_at: params.created_at ?? Math.floor(Date.now() / 1000)
	})) as NostrEvent;

	await new Promise<void>((resolve, reject) => {
		let ok = false;
		const sendOpts = opts.relays?.length
			? { on: { relays: opts.relays, defaultWriteRelays: true } }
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
	seenOn.set(event.id, writeRelays()[0] ?? '');
	return event;
}
