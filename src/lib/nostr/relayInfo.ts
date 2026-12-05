// NIP-11 リレー情報。期限つきイベント（NIP-40）を送ってよいリレーか調べるのに使う
import { relayKey } from './relays';

/** wss://example.com → https://example.com（NIP-11 は WebSocket と同じ URI に HTTP(S) で問い合わせる） */
export function relayInfoUrl(relay: string): string | undefined {
	try {
		const u = new URL(relay.trim());
		if (u.protocol === 'wss:') u.protocol = 'https:';
		else if (u.protocol === 'ws:') u.protocol = 'http:';
		else return undefined;
		return u.href;
	} catch {
		return undefined;
	}
}

/** NIP-11 の supported_nips（数字だけ取り出す） */
export function supportedNips(doc: unknown): number[] {
	const list = (doc as { supported_nips?: unknown } | null)?.supported_nips;
	if (!Array.isArray(list)) return [];
	return list.map((n) => Number(n)).filter((n) => Number.isInteger(n));
}

const cache = new Map<string, Promise<number[] | undefined>>();

/** リレーの supported_nips。取れなかったら undefined（そのリレーは「対応しているか分からない」） */
export function fetchSupportedNips(relay: string, timeoutMs = 5000): Promise<number[] | undefined> {
	const key = relayKey(relay);
	const hit = cache.get(key);
	if (hit) return hit;
	const url = relayInfoUrl(relay);
	if (!url) return Promise.resolve(undefined);
	const p = (async () => {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), timeoutMs);
		try {
			const res = await fetch(url, {
				headers: { Accept: 'application/nostr+json' },
				signal: ctrl.signal
			});
			if (!res.ok) return undefined;
			return supportedNips(await res.json());
		} catch {
			return undefined;
		} finally {
			clearTimeout(timer);
		}
	})();
	cache.set(key, p);
	// 失敗したものは次に聞き直せるように覚えない
	void p.then((r) => {
		if (!r) cache.delete(key);
	});
	return p;
}

/** relays のうち、NIP-11 で nip に対応と書いているものだけ */
export async function relaysSupporting(relays: string[], nip: number): Promise<string[]> {
	const results = await Promise.all(relays.map((r) => fetchSupportedNips(r)));
	return relays.filter((_, i) => results[i]?.includes(nip));
}

/** リレーの画面（わかる人用モード）に出す NIP-11 の項目。無い項目は undefined */
export interface RelayInfoDetail {
	software?: string;
	version?: string;
	nips: number[];
	authRequired?: boolean;
	paymentRequired?: boolean;
	maxMessageLength?: number;
	maxContentLength?: number;
	maxFilters?: number;
	maxSubscriptions?: number;
	/** 管理者の公開鍵（16進数64桁のときだけ） */
	pubkey?: string;
	contact?: string;
}

/** NIP-11 の文書から、画面に出す項目を取り出す（形が違うものは捨てる） */
export function relayInfoDetail(doc: unknown): RelayInfoDetail {
	const d = (doc && typeof doc === 'object' ? doc : {}) as Record<string, unknown>;
	const lim = (d.limitation && typeof d.limitation === 'object' ? d.limitation : {}) as Record<string, unknown>;
	const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
	const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
	const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
	const pubkey = str(d.pubkey)?.toLowerCase();
	return {
		software: str(d.software),
		version: str(d.version),
		nips: supportedNips(d),
		authRequired: bool(lim.auth_required),
		paymentRequired: bool(lim.payment_required),
		maxMessageLength: num(lim.max_message_length),
		maxContentLength: num(lim.max_content_length),
		maxFilters: num(lim.max_filters),
		maxSubscriptions: num(lim.max_subscriptions),
		pubkey: pubkey && /^[0-9a-f]{64}$/.test(pubkey) ? pubkey : undefined,
		contact: str(d.contact)
	};
}
