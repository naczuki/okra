// ブロードキャスト：表示しているイベントを、署名はそのままで自分の書き込みリレーへ送り直す
// （「JSON・受け取ったリレー」の画面のボタン。EventInfoDialog.svelte）
import { relayKey } from './relays';
import type { NostrEvent } from './types';

/** リレーごとの結果。wait は返事待ち、none は時間内に返事が無かった */
export type BroadcastStatus = 'wait' | 'ok' | 'failed' | 'none';

export interface BroadcastResult {
	url: string;
	status: BroadcastStatus;
	/** リレーの返事（OK メッセージの理由。「blocked: …」など） */
	reason?: string;
}

/** 保護されたイベント（NIP-70 の「-」タグ）。本人しかリレーに送れない */
export function isProtectedEvent(event: NostrEvent): boolean {
	return event.tags.some((t) => t[0] === '-' && t.length === 1);
}

/** ほかの人の保護されたイベントは送れない（リレーが断る決まり）。自分のものは送れる */
export function blockedByProtection(event: NostrEvent, myPubkey: string | null | undefined): boolean {
	return isProtectedEvent(event) && event.pubkey !== myPubkey;
}

/** 送り先を並べた、最初の結果（全部「送っています」）。同じリレーは1つにまとめる */
export function startResults(relays: string[]): BroadcastResult[] {
	const seen = new Set<string>();
	const out: BroadcastResult[] = [];
	for (const url of relays) {
		const key = relayKey(url);
		if (seen.has(key)) continue;
		seen.add(key);
		out.push({ url, status: 'wait' });
	}
	return out;
}

/** リレーの返事を結果に入れる（送り先に無いリレーの返事は無視する） */
export function applyOk(
	results: BroadcastResult[],
	packet: { from: string; ok: boolean; notice?: string }
): BroadcastResult[] {
	const key = relayKey(packet.from);
	return results.map((r) =>
		relayKey(r.url) === key
			? { url: r.url, status: packet.ok ? 'ok' : 'failed', reason: packet.notice || undefined }
			: r
	);
}

/** 終わったとき、まだ返事の無いリレーを「返事なし」にする */
export function finishResults(results: BroadcastResult[]): BroadcastResult[] {
	return results.map((r) => (r.status === 'wait' ? { ...r, status: 'none' } : r));
}

export function okCount(results: BroadcastResult[]): number {
	return results.filter((r) => r.status === 'ok').length;
}
