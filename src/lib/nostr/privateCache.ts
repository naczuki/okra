// 自分のリストの非公開の項目（content の暗号文）を復号した中身を、版（イベント ID）ごとに端末に覚える。
// 同じ版なら、起動のたびに署名アプリへ復号を依頼しない（NIP-07 の拡張機能は復号のたびに確認を出すため）。
// ほかの端末で変えて版が変われば復号し直す。
// 使うのはブックマーク（kind:10003）・リポスト／リアクションだけのミュート（kind:30007）・リスト（kind:30000）。
// ミュート（kind:10000）は mutes.svelte.ts、保存した検索は savedSearches.svelte.ts が同じように自分で覚えている。
// 平文はログアウト（アカウントの切り替えも）したら消す（forgetAllPrivateTags。session.svelte.ts の endSession）
import { decryptPrivateTags } from './privateItems';
import { isReadOnly } from '../stores/readOnly';
import { dTag } from './tags';
import type { NostrEvent } from './types';

const PREFIX = 'okra.private.v1:';
const keyOf = (pubkey: string) => `${PREFIX}${pubkey}`;

/** リストの置き場所（"kind:d"）→ 覚えている版と、その中身。1つの置き場所には最新の1版だけ覚える */
type Store = Record<string, { id: string; at: number; tags: string[][] }>;

function isTagList(v: unknown): v is string[][] {
	return Array.isArray(v) && v.every((t) => Array.isArray(t) && t.every((x) => typeof x === 'string'));
}

function slotOf(event: NostrEvent): string {
	return `${event.kind}:${dTag(event)}`;
}

function load(pubkey: string): Store {
	try {
		const raw = localStorage.getItem(keyOf(pubkey));
		if (!raw) return {};
		const data = JSON.parse(raw) as unknown;
		return data && typeof data === 'object' && !Array.isArray(data) ? (data as Store) : {};
	} catch {
		return {};
	}
}

/** 前に復号したこの版の非公開の項目（覚えていなければ undefined） */
export function cachedPrivateTags(event: NostrEvent, me: string): string[][] | undefined {
	if (event.pubkey !== me) return undefined;
	const hit = load(me)[slotOf(event)];
	return hit && hit.id === event.id && isTagList(hit.tags) ? hit.tags : undefined;
}

/** この版の非公開の項目を覚える（復号したとき・自分で暗号化して保存したとき） */
export function rememberPrivateTags(event: NostrEvent, me: string, tags: string[][]) {
	if (event.pubkey !== me) return;
	try {
		const store = load(me);
		const slot = slotOf(event);
		const cur = store[slot];
		// 覚えている版より古いものでは上書きしない（同じ時刻なら新しく覚えたほう）
		if (cur && cur.id !== event.id && cur.at > event.created_at) return;
		store[slot] = { id: event.id, at: event.created_at, tags };
		localStorage.setItem(keyOf(me), JSON.stringify(store));
	} catch {
		// 保存できなくても動作は続ける（次の起動でもう一度復号を依頼するだけ）
	}
}

/** decryptPrivateTags と同じ。ただし前に復号した版なら署名アプリに依頼せずに返し、復号したら覚える */
export async function decryptPrivateTagsCached(event: NostrEvent, me: string): Promise<string[][]> {
	const hit = cachedPrivateTags(event, me);
	if (hit) return hit;
	const tags = await decryptPrivateTags(event.content, me);
	// 見るだけのログインでは読まずに空で返るので、覚えない
	if (!isReadOnly()) rememberPrivateTags(event, me, tags);
	return tags;
}

/** ログアウトしたとき：端末に覚えた復号した中身を、どのアカウントの分も消す */
export function forgetAllPrivateTags() {
	try {
		const keys: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key?.startsWith(PREFIX)) keys.push(key);
		}
		for (const key of keys) localStorage.removeItem(key);
	} catch {
		// localStorage が使えない環境では何もしない
	}
}
