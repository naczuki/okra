// 自分のフォローセット（NIP-51 kind:30000）の非公開の項目。content の暗号文を復号して、公開の人と合わせて使う。
// 復号した中身は版ごとに端末にも覚え、同じ版なら起動のたびに復号を依頼しない（privateCache.ts。ログアウトで消す）。
// 同じ版の復号は1回だけ依頼する
import { SvelteMap } from 'svelte/reactivity';
import { fetchLatest, publish, replaceableCreatedAt, writeRelays } from './client';
import { deleteEvents } from './deletions.svelte';
import { applyFollowSetChange, modeOf, type FollowSetChange, type FollowSetMode } from './followSetEdit';
import { isNip04Ciphertext, isNip44Payload } from './mutelist';
import { encryptPrivateTags } from './privateItems';
import { cachedPrivateTags, decryptPrivateTagsCached, rememberPrivateTags } from './privateCache';
import { settings } from '../stores/settings.svelte';
import { dTag, eventTitle, tagValues } from './tags';
import type { NostrEvent } from './types';
import { t } from '../i18n';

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
 * 非公開の項目ではないので無いものとする（復号を依頼しない。リストを書き換えるときも content はそのまま残すので、消してしまうこともない）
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
 * リストタブに出すフォローセットか：人（公開の p タグ）か非公開の項目（暗号文）か名前（title タグ。作ったばかりの空のリスト）があり、
 * 使われなくなった d ではないもの。
 * kind:30000 には、昔のクライアントが平文の時刻を入れたもの（d が notifications/lastOpened など）もあるので、
 * 中身が無いものは出さない
 */
export function isFollowSet(set: NostrEvent): boolean {
	if (DEPRECATED_D.has(dTag(set))) return false;
	return set.tags.some((t) => t[0] === 'p' || t[0] === 'title') || hasPrivateItems(set);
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

/**
 * リストタブ・検索画面に出すリスト（名前順）。復号してみて誰も入っていなかった名前の無いリスト
 * （昔のクライアントが残したものなど）は出さない。名前のあるものは、空でも出す（作ったばかりのリスト）
 */
export function listedFollowSets(sets: NostrEvent[]): NostrEvent[] {
	return sets
		.filter((e) => !followSetDecrypted(e) || followSetMembers(e).length > 0 || e.tags.some((t) => t[0] === 'title'))
		.sort((a, b) => eventTitle(a).localeCompare(eventTitle(b), 'ja'));
}

/**
 * リストを選ぶ欄の文言。非公開のリストには「非公開」、公開と非公開が混ざったリストには「非公開あり」と添える
 * （人数は公開と非公開を合わせたもの）
 */
export function followSetLabel(l: NostrEvent): string {
	const count = followSetDecrypted(l) ? t.lists.optionCount(followSetMembers(l).length) : t.lists.optionLoading;
	const mode = followSetMode(l);
	return t.lists.option(eventTitle(l), count, mode === 'private' ? t.lists.optionPrivate : mode === 'mixed' ? t.lists.optionMixed : '');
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
		const known = cachedPrivateTags(set, pubkey);
		if (known) {
			privateMembers.set(set.id, privatePubkeys(known));
			continue;
		}
		decryptPrivateTagsCached(set, pubkey).then(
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

// ---- リストを作る・書き換える・削除する（リストタブの編集シートと、プロフィールの「リストに追加」） ----

export const followSetEdit = $state({ busy: false });

/** リストの入れ方（公開／非公開／混在）。非公開の項目を復号できるまでは、暗号文があれば非公開があるとみなす */
export function followSetMode(set: NostrEvent): FollowSetMode {
	const priv = privateMembers.get(set.id);
	// 復号できていない暗号文は、非公開のユーザーが入っているものとして数える（中身の公開鍵は使わない）
	const privTags = priv ? priv.map((pk) => ['p', pk]) : hasPrivateItems(set) ? [['p', '0'.repeat(64)]] : [];
	return modeOf(set.tags, privTags, hasPrivateItems(set));
}

function ownDataRelays() {
	return {
		relays: [...new Set([...settings.indexRelays, ...writeRelays()])],
		withDefault: true
	};
}

async function withBusy<T>(fn: () => Promise<T>): Promise<T> {
	if (followSetEdit.busy) throw new Error(t.errors.busy);
	followSetEdit.busy = true;
	try {
		return await fn();
	} finally {
		followSetEdit.busy = false;
	}
}

/**
 * リストを書き換える（名前・ユーザーの足し外し・入れ方）。最新版を取り直してから当てて保存し、保存したイベントを返す
 * （変わらなければ最新版）。ほかのタグと p 以外の非公開の項目はそのまま残す。非公開の項目を変えるときは NIP-44 で暗号化し直す
 */
export function editFollowSet(set: NostrEvent, change: FollowSetChange): Promise<NostrEvent> {
	return withBusy(async () => {
		const me = set.pubkey;
		const latest = await fetchLatest(
			{ kinds: [30000], authors: [me], '#d': [dTag(set)] },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		if (!latest)
			throw new Error(t.errors.savedListFailed);
		const base = latest.created_at >= set.created_at ? latest : set;
		const container = hasPrivateItems(base);
		// 非公開の項目が読めないまま書き換えると、そこにいるユーザーが分からないので必ず復号する
		const priv = container ? await decryptPrivateTagsCached(base, me) : [];
		const next = applyFollowSetChange(base.tags, priv, change, container);
		const containerChanged = next.privateContainer !== container;
		if (!next.publicChanged && !next.privateChanged && !containerChanged) return base;
		const content =
			next.privateChanged || containerChanged
				? await encryptPrivateTags(next.privateTags, me, t.errors.whatSaveList, next.privateContainer)
				: base.content;
		const event = await publish({
			kind: 30000,
			content,
			tags: next.publicTags,
			created_at: replaceableCreatedAt(base)
		});
		if (next.privateContainer) rememberPrivateTags(event, me, next.privateTags);
		return event;
	});
}

/** リストにこのユーザーを足す・外す（足すときはそのリストの入れ方に合わせる） */
export function setInFollowSet(set: NostrEvent, pubkey: string, include: boolean): Promise<NostrEvent> {
	return editFollowSet(set, include ? { add: [pubkey] } : { remove: [pubkey] });
}

/** 新しいリストを作る（d はランダム） */
export function createFollowSet(
	me: string,
	title: string,
	mode: 'public' | 'private',
	members: string[]
): Promise<NostrEvent> {
	return withBusy(async () => {
		const d = crypto.randomUUID();
		const next = applyFollowSetChange([['d', d]], [], { title, add: members, mode }, false);
		const content = await encryptPrivateTags(next.privateTags, me, t.errors.whatCreateList, next.privateContainer);
		const event = await publish({ kind: 30000, content, tags: next.publicTags });
		if (next.privateContainer) rememberPrivateTags(event, me, next.privateTags);
		return event;
	});
}

/**
 * リストを削除する。削除要求（kind:5）に先立って、中身を空にした版を保存する
 * （削除要求に従わないリレーやクライアントでも、空のリストはリストとして出ない）
 */
export function deleteFollowSet(set: NostrEvent): Promise<void> {
	return withBusy(async () => {
		const emptied = await publish({
			kind: 30000,
			content: '',
			tags: [['d', dTag(set)]],
			created_at: replaceableCreatedAt(set)
		});
		await deleteEvents([set, emptied]);
	});
}
