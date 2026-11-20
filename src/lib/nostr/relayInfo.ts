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
