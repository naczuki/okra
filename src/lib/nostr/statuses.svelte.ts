// NIP-38 ユーザーステータス（kind:30315）。表示する人の分をまとめて取得し、更新は購読して反映する
import { SvelteMap } from 'svelte/reactivity';
import { fetchLatest, publish, replaceableCreatedAt, streamEvents, subscribe, writeRelays, type Subscription } from './client';
import { relaysSupporting } from './relayInfo';
import { customEmojis, session } from './session.svelte';
import { generalStatusTags, parseStatus, STATUS_KIND, STATUS_TYPES, type StatusType, type UserStatus } from './status';
import type { NostrEvent } from './types';
import { showStatuses } from '../stores/settings.svelte';

/** pubkey -> 種類（general / music）ごとの最新のステータス（消したもの・期限切れも含む） */
export const statuses = new SvelteMap<string, Partial<Record<StatusType, UserStatus>>>();

export function putStatusEvent(event: NostrEvent) {
	const status = parseStatus(event);
	if (!status) return;
	const current = statuses.get(event.pubkey) ?? {};
	const prev = current[status.type];
	if (prev && prev.created_at >= status.created_at) return;
	statuses.set(event.pubkey, { ...current, [status.type]: status });
}

const requested = new Set<string>();
/** 問い合わせた順（新着の購読は直近の人だけにする） */
let order: string[] = [];
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let live: Subscription | undefined;

const BATCH = 200;
const LIVE_MAX = 500;
const LIVE_CHUNK = 250;
const D_TAGS = [...STATUS_TYPES];

/** この人のステータスを取りに行く（まとめて問い合わせる） */
export function requestStatus(pubkey: string) {
	if (requested.has(pubkey)) return;
	requested.add(pubkey);
	order = [...order.filter((p) => p !== pubkey), pubkey].slice(-LIVE_MAX * 2);
	queue.push(pubkey);
	clearTimeout(timer);
	timer = setTimeout(flush, 200);
}

async function flush() {
	const batch = queue;
	queue = [];
	if (showStatuses()) updateLive();
	// 届いた分から出す（全部のリレーの返事を待たない。あとから新しいものが届いたら置き換わる）
	for (let i = 0; i < batch.length; i += BATCH) {
		await streamEvents(
			{ kinds: [STATUS_KIND], authors: batch.slice(i, i + BATCH), '#d': D_TAGS },
			putStatusEvents,
			{ timeout: 8000 }
		);
	}
}

function putStatusEvents(events: NostrEvent[]) {
	for (const e of events) putStatusEvent(e);
}

/** この人のステータスを今すぐ取り直す（画面の再読み込み用） */
export async function refreshStatus(pubkey: string): Promise<void> {
	await streamEvents({ kinds: [STATUS_KIND], authors: [pubkey], '#d': D_TAGS }, putStatusEvents, {
		timeout: 8000
	});
}

function updateLive() {
	const authors = order.slice(-LIVE_MAX);
	if (authors.length === 0) return;
	const since = Math.floor(Date.now() / 1000);
	const filters = [];
	for (let i = 0; i < authors.length; i += LIVE_CHUNK) {
		filters.push({ kinds: [STATUS_KIND], authors: authors.slice(i, i + LIVE_CHUNK), '#d': D_TAGS, since });
	}
	if (!live) live = subscribe(filters, putStatusEvent);
	else live.update(filters);
}

// 設定で表示を止めたら購読もやめる。また表示するときは、出ている人の分を取り直す
$effect.root(() => {
	$effect(() => {
		if (showStatuses()) {
			updateLive();
		} else {
			live?.close();
			live = undefined;
			requested.clear();
		}
	});
});

/**
 * 自分のステータス（d = general）を保存する。content が空なら「消す」（NIP-38）。
 * 期限つき（NIP-40）は、NIP-11 で NIP-40 に対応と書いている書き込みリレーにだけ送る
 * （NIP-40：対応していないリレーには期限つきイベントを送らない SHOULD NOT）。
 * 戻り値は、期限つきで送ったリレー（期限なしは undefined）
 */
export async function setMyStatus(opts: {
	content: string;
	url?: string;
	expiration?: number;
}): Promise<string[] | undefined> {
	const pubkey = session.pubkey;
	if (!pubkey) throw new Error('ログインしていません');
	const content = opts.content.trim();
	const write = writeRelays();
	const latest = await fetchLatest(
		{ kinds: [STATUS_KIND], authors: [pubkey], '#d': ['general'] },
		{ relays: write, withDefault: true, timeout: 6000 }
	);
	let only: string[] | undefined;
	if (content && opts.expiration !== undefined) {
		only = await relaysSupporting(write, 40);
		if (only.length === 0) {
			throw new Error(
				'書き込みリレーに、期限（NIP-40）に対応していると書いているところが見つからないため、期限つきでは送れません。期限を「なし」にしてください'
			);
		}
	}
	const event = await publish(
		{
			kind: STATUS_KIND,
			content,
			tags: generalStatusTags({ content, url: opts.url, expiration: opts.expiration, emojis: customEmojis() }),
			created_at: replaceableCreatedAt(latest)
		},
		only ? { relays: only, only: true } : {}
	);
	putStatusEvent(event);
	return only;
}
