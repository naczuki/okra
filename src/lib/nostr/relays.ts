// リレーリスト（NIP-65 kind:10002）の読み書きに使う小さな関数
import type { NostrEvent, RelayConfig } from './types';
import { isPrivateHost } from '../net/privateHost';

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

/**
 * ほかの人が書いたリレーの URL（リレーヒント・ほかの人のリレーリストなど）に、見ている人の端末からつないでよいか。
 * wss:// の公開ホストだけ。ws:// と、localhost・プライベート IP・内部向けの名前（.local など）にはつながない
 * （ほかの人の投稿を見ただけで、手元のネットワークの機器や開いているポートを探られないように）。
 * 自分で設定したリレーはこれに関係なく使う（client.ts の canConnectRelay）
 */
export function isPublicRelayUrl(url: string): boolean {
	let u: URL;
	try {
		u = new URL(url.trim());
	} catch {
		return false;
	}
	return u.protocol === 'wss:' && !!u.hostname && !u.username && !u.password && !isPrivateHost(u.hostname);
}

/** 同じリレーかどうかを比べるためのキー */
export function relayKey(url: string): string {
	return url.trim().toLowerCase().replace(/\/+$/, '');
}

/** 1つの参照（引用・返信先・投票など）に書かれたリレーヒントのうち、使う数 */
export const HINTS_PER_REF = 4;
/** 1回の問い合わせに足す、リレーヒントのリレー全部の数 */
export const HINTS_PER_BATCH = 30;

/**
 * ほかの人が書いたリレーヒントを、数を絞ってまとめる（同じリレーは1つに）。
 * ヒントの数には決まりが無いので、全部につなぐと、投稿1件で見ている人の端末から何百ものリレーにつながせることができた
 * （2026-12-22、60個ずつ書いた引用12個で 9 → 729 本）。
 * どの参照も1つ目から順に取る（たくさん書いた参照が、ほかの参照のヒントを押し出さないように）
 */
export function capHints(
	refs: readonly (readonly string[])[],
	perRef = HINTS_PER_REF,
	max = HINTS_PER_BATCH
): string[] {
	const out = new Map<string, string>();
	for (let i = 0; i < perRef; i++) {
		for (const relays of refs) {
			const url = relays[i];
			if (url === undefined) continue;
			const key = relayKey(url);
			if (!out.has(key)) out.set(key, url);
			if (out.size >= max) return [...out.values()];
		}
	}
	return [...out.values()];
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

/**
 * 古い形式のリレー：NIP-65 より前のクライアントが、フォロー一覧（kind:3）の content に
 * {"wss://…":{"read":true,"write":true}} の形で書いていたもの。読めなければ空。
 * kind:10002 を出していない人のリレーを見せるためだけに使う（書かれたのが古く、止まっているリレーも多いので、探す先には使わない）
 */
export function parseLegacyRelays(event: NostrEvent | undefined): RelayConfig[] {
	if (!event?.content) return [];
	let data: unknown;
	try {
		data = JSON.parse(event.content);
	} catch {
		return [];
	}
	if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
	const map = new Map<string, RelayConfig>();
	for (const [url, v] of Object.entries(data as Record<string, unknown>)) {
		const norm = normalizeRelayUrl(url);
		if (!norm) continue;
		const mode = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
		// read・write が書かれていなければ読み書き両方とみなす
		const read = mode.read === undefined ? true : mode.read === true;
		const write = mode.write === undefined ? true : mode.write === true;
		if (!read && !write) continue;
		const key = relayKey(norm);
		const prev = map.get(key);
		map.set(key, { url: prev?.url ?? norm, read: read || !!prev?.read, write: write || !!prev?.write });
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
