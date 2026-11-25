// プロフィールに見せる投稿のピン留め（NIP-51 の Pinned notes、kind:10001）。
// 置き換え可能イベントで、公開の項目は e タグ（kind:1 の投稿）。新しく足すものは末尾に入れる（NIP-51）
import type { NostrEvent } from './types';

export const PIN_LIST_KIND = 10001;

const HEX64_RE = /^[0-9a-f]{64}$/;

/** ピン留めしている投稿の ID（リストの順。同じものは最初の1つ） */
export function pinnedIdsOf(event: NostrEvent | undefined): string[] {
	if (!event) return [];
	const ids: string[] = [];
	for (const t of event.tags) {
		if (t[0] === 'e' && HEX64_RE.test(t[1] ?? '') && !ids.includes(t[1])) ids.push(t[1]);
	}
	return ids;
}

/** ピン留めしている投稿の e タグ（リレーのヒントを読むため） */
export function pinTagOf(event: NostrEvent | undefined, id: string): string[] | undefined {
	return event?.tags.find((t) => t[0] === 'e' && t[1] === id);
}

/** ピン留めを足したタグ（末尾に足す。もうあれば変えない）。ほかのタグはそのまま残す */
export function addPin(tags: string[][], id: string, relay?: string): { tags: string[][]; changed: boolean } {
	if (tags.some((t) => t[0] === 'e' && t[1] === id)) return { tags, changed: false };
	return { tags: [...tags, relay ? ['e', id, relay] : ['e', id]], changed: true };
}

/** ピン留めを外したタグ（同じ ID の e タグを全部外す）。ほかのタグはそのまま残す */
export function removePin(tags: string[][], id: string): { tags: string[][]; changed: boolean } {
	const next = tags.filter((t) => !(t[0] === 'e' && t[1] === id));
	return { tags: next, changed: next.length !== tags.length };
}
