// リレーリスト（NIP-65 kind:10002）の読み書きに使う小さな関数
import type { NostrEvent, RelayConfig } from './types';

/**
 * 入力されたリレーの URL を整える。ws:// か wss:// 以外は undefined。
 * 末尾の「/」だけのパスは外す（wss://example.com/ → wss://example.com）。
 */
export function normalizeRelayUrl(input: string): string | undefined {
	const text = input.trim();
	if (!/^wss?:\/\//i.test(text)) return undefined;
	let u: URL;
	try {
		u = new URL(text);
	} catch {
		return undefined;
	}
	if (u.protocol !== 'wss:' && u.protocol !== 'ws:') return undefined;
	if (!u.hostname || u.username || u.password) return undefined;
	const href = u.href;
	return u.pathname === '/' && !u.search && !u.hash ? href.replace(/\/$/, '') : href;
}

/** 同じリレーかどうかを比べるためのキー */
export function relayKey(url: string): string {
	return url.trim().toLowerCase().replace(/\/+$/, '');
}

/** kind:10002 の r タグを読む。マーカーがなければ読み書き両方（NIP-65） */
export function parseRelayList(event: NostrEvent | undefined): RelayConfig[] {
	if (!event) return [];
	const map = new Map<string, RelayConfig>();
	for (const t of event.tags) {
		if (t[0] !== 'r' || !t[1]?.startsWith('ws')) continue;
		const mode = t[2];
		const key = relayKey(t[1]);
		const prev = map.get(key);
		const read = !mode || mode === 'read';
		const write = !mode || mode === 'write';
		// 同じリレーが2回書かれていたら、読み書きを合わせる
		map.set(key, {
			url: prev?.url ?? t[1],
			read: read || !!prev?.read,
			write: write || !!prev?.write
		});
	}
	return [...map.values()];
}

/** 保存する r タグを作る。読み書きどちらでもないリレーは入れない */
export function relayListTags(relays: RelayConfig[]): string[][] {
	const seen = new Set<string>();
	const tags: string[][] = [];
	for (const r of relays) {
		if (!r.read && !r.write) continue;
		const key = relayKey(r.url);
		if (seen.has(key)) continue;
		seen.add(key);
		if (r.read && r.write) tags.push(['r', r.url]);
		else tags.push(['r', r.url, r.read ? 'read' : 'write']);
	}
	return tags;
}
