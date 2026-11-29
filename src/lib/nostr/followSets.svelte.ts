// 自分のフォローセット（NIP-51 kind:30000）の非公開の項目。content の暗号文を復号して、公開の人と合わせて使う。
// 復号した中身はメモリの中だけに持つ（端末に覚えるのは暗号文のままのイベント）。同じ版の復号は1回だけ依頼する
import { SvelteMap } from 'svelte/reactivity';
import { isNip04Ciphertext, isNip44Payload } from './mutelist';
import { decryptPrivateTags } from './privateItems';
import { dTag, tagValues } from './tags';
import type { NostrEvent } from './types';

const HEX64 = /^[0-9a-f]{64}$/;

/** 復号した非公開の人（イベントの id → 公開鍵）。復号できなかったものは入らない */
const privateMembers = new SvelteMap<string, string[]>();
/** 復号できなかったもの（イベントの id → 理由） */
const privateErrors = new SvelteMap<string, string>();
/** 復号を依頼しているもの・依頼して失敗したもの（同じ版は依頼し直さない） */
const requested = new Set<string>();
let owner: string | null = null;

/**
 * 非公開の項目があるか（content に暗号文があるか）。暗号文の形でないもの（昔のクライアントが平文で入れた時刻など）は、
 * 非公開の項目ではないので無いものとする（復号を依頼しない。okra はリストを書き換えないので、消してしまうこともない）
 */
export function hasPrivateItems(set: NostrEvent): boolean {
	return isNip04Ciphertext(set.content) || isNip44Payload(set.content);
}

/**
 * NIP-51 で使わなくなったリストの d（kind:30000 の "mute"。今はミュートリスト kind:10000 を使う）。
 * 昔のクライアントが作ったものが残っていることがあるが、リストとしては出さない
 */
const DEPRECATED_D = new Set(['mute']);

/**
 * リストタブに出すフォローセットか：人（公開の p タグ）か非公開の項目（暗号文）があり、使われなくなった d ではないもの。
 * kind:30000 には、昔のクライアントが平文の時刻を入れたもの（d が notifications/lastOpened など）もあるので、
 * 中身が無いものは出さない
 */
export function isFollowSet(set: NostrEvent): boolean {
	if (DEPRECATED_D.has(dTag(set))) return false;
	return set.tags.some((t) => t[0] === 'p') || hasPrivateItems(set);
}

/** 非公開の項目を復号できたか（非公開の項目が無いものは true） */
export function followSetDecrypted(set: NostrEvent): boolean {
	return !hasPrivateItems(set) || privateMembers.has(set.id);
}

/** 非公開の項目を復号できなかったときの理由（できた・まだのときは undefined） */
export function followSetError(set: NostrEvent): string | undefined {
	return privateErrors.get(set.id);
}

/** 復号した非公開の項目から、人（p タグの公開鍵）だけを取る */
export function privatePubkeys(tags: string[][]): string[] {
	return tags.filter((t) => t[0] === 'p' && HEX64.test(t[1] ?? '')).map((t) => t[1]);
}

/** リストの人：公開の人と、復号できた非公開の人（重複は除く） */
export function followSetMembers(set: NostrEvent): string[] {
	return [...new Set([...tagValues(set, 'p'), ...(privateMembers.get(set.id) ?? [])])];
}

/** 非公開の人が入っているか（復号できるまでは、暗号文があれば入っているとみなす） */
export function hasPrivateMembers(set: NostrEvent): boolean {
	if (!hasPrivateItems(set)) return false;
	const priv = privateMembers.get(set.id);
	return priv === undefined || priv.length > 0;
}

/** 自分のフォローセットの非公開の項目を復号する（待たなくてよい。復号できたものから反映される） */
export function decryptFollowSets(pubkey: string, sets: NostrEvent[]) {
	if (owner !== pubkey) clearFollowSetSecrets();
	owner = pubkey;
	for (const set of sets) {
		if (set.pubkey !== pubkey || !hasPrivateItems(set) || requested.has(set.id)) continue;
		requested.add(set.id);
		decryptPrivateTags(set.content, pubkey).then(
			(tags) => {
				if (owner === pubkey) privateMembers.set(set.id, privatePubkeys(tags));
			},
			(e: unknown) => {
				// 読めないものは公開の人だけで出す
				if (owner === pubkey) privateErrors.set(set.id, e instanceof Error ? e.message : String(e));
			}
		);
	}
}

export function clearFollowSetSecrets() {
	owner = null;
	requested.clear();
	privateMembers.clear();
	privateErrors.clear();
}
