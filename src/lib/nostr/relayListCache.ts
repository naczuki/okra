import type { NostrEvent } from './types';

/**
 * ほかのユーザーのリレーリスト（NIP-65 kind:10002）を端末に覚えておく。
 * プロフィールを開いたとき、これがあればリレーリストが届くのを待たずに投稿を読み始める
 * （取りに行くのは今までどおり毎回。新しい版が届けば差し替える。2026-12-11 にユーザーと決めた）。
 * 公開されている情報なので、ログアウトしても消さない
 */
const KEY = 'okra.relayLists.v1';
/** 覚えておく人数。最近使った人から残す（1件 0.5〜2KB ほど） */
export const RELAY_LIST_CACHE_MAX = 300;

type Store = Record<string, NostrEvent>;

function load(): Store {
	try {
		const raw = localStorage.getItem(KEY);
		const data = raw ? (JSON.parse(raw) as unknown) : undefined;
		return data && typeof data === 'object' && !Array.isArray(data) ? (data as Store) : {};
	} catch {
		return {};
	}
}

function save(store: Store) {
	try {
		localStorage.setItem(KEY, JSON.stringify(store));
	} catch {
		// 入りきらないときは覚えない
	}
}

/** 覚えているリレーリスト（無ければ undefined） */
export function cachedRelayList(pubkey: string): NostrEvent | undefined {
	const ev = load()[pubkey];
	return ev && ev.kind === 10002 && ev.pubkey === pubkey && Array.isArray(ev.tags) ? ev : undefined;
}

/** リレーリストを覚える（覚えているものより古ければ覚えない）。最近使った人として後ろに並べ直す */
export function rememberRelayList(event: NostrEvent) {
	if (event.kind !== 10002) return;
	const store = load();
	const cur = store[event.pubkey];
	const keep = cur && cur.created_at > event.created_at ? cur : event;
	delete store[event.pubkey];
	store[event.pubkey] = keep;
	const keys = Object.keys(store);
	for (const k of keys.slice(0, Math.max(0, keys.length - RELAY_LIST_CACHE_MAX))) delete store[k];
	save(store);
}
