// 自分のブックマーク（NIP-51 kind:10003）。起動時に読み（session）、投稿・記事の「その他」から足す・外す。
// 足すときは公開か非公開（NIP-44 で暗号化）かを選ぶ。保存するときは最新版を取り直し、非公開の項目を復号してから変え、
// ほかのクライアントが入れたタグもそのまま残す。
// 古い形式（kind:30001、d "bookmark"。nostter などが使う）も読んで一覧に混ぜ、外すときはそちらからも外す
import { SvelteSet } from 'svelte/reactivity';
import { fetchLatest, publish, relayHint, replaceableCreatedAt, writeRelays } from './client';
import {
	addBookmark,
	BOOKMARK_LIST_KIND,
	bookmarkItems,
	LEGACY_BOOKMARK_D,
	LEGACY_BOOKMARK_KIND,
	mergeLegacyItems,
	removeBookmark,
	type BookmarkItem,
	type BookmarkType
} from './bookmarklist';
import { decryptPrivateTags, encryptPrivateTags, encryptPrivateTagsLike } from './privateItems';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';

export const bookmarks = $state({
	pubkey: null as string | null,
	/** 今のブックマークのリスト（kind:10003） */
	event: undefined as NostrEvent | undefined,
	/** 項目（新しく足したものから。非公開の項目は復号できてから入る） */
	items: [] as BookmarkItem[],
	/** 非公開の項目を復号できたか（できるまで「外す」の判定に入らないものがある） */
	privateReady: false,
	/** 非公開の項目を読めなかったとき、その理由（読めないままでは保存しない） */
	privateError: '',
	/** 古い形式のブックマーク（kind:30001、d "bookmark"） */
	legacyEvent: undefined as NostrEvent | undefined,
	legacyPrivateReady: true,
	legacyPrivateError: '',
	busy: false
});

/** "e:ID" / "a:kind:pubkey:d" */
const keys = new SvelteSet<string>();
let publicTags: string[][] = [];
let privateTags: string[][] = [];
let legacyItems: BookmarkItem[] = [];

function refresh() {
	bookmarks.items = mergeLegacyItems(bookmarkItems(publicTags, privateTags), legacyItems);
	keys.clear();
	for (const it of bookmarks.items) keys.add(`${it.type}:${it.value}`);
}

function apply(event: NostrEvent | undefined, priv: string[][] | undefined) {
	bookmarks.event = event;
	publicTags = event ? event.tags.map((t) => [...t]) : [];
	privateTags = priv ?? [];
	bookmarks.privateReady = !!priv || !event?.content.trim();
	refresh();
}

function applyLegacy(event: NostrEvent | undefined, priv: string[][] | undefined) {
	bookmarks.legacyEvent = event;
	bookmarks.legacyPrivateReady = !!priv || !event?.content.trim();
	legacyItems = event ? bookmarkItems(event.tags, priv ?? []) : [];
	refresh();
}

/** ブックマークするときの種類と値（記事など置き換えられるものは a、ほかは e） */
export function bookmarkTarget(event: NostrEvent): { type: BookmarkType; value: string } {
	return isAddressable(event) ? { type: 'a', value: addressOf(event) } : { type: 'e', value: event.id };
}

export function isBookmarked(event: NostrEvent): boolean {
	const t = bookmarkTarget(event);
	return keys.has(`${t.type}:${t.value}`);
}

/** 非公開で入っているか（メニューの表示用） */
export function isPrivateBookmark(event: NostrEvent): boolean {
	const t = bookmarkTarget(event);
	return bookmarks.items.some((it) => it.private && it.type === t.type && it.value === t.value);
}

/** 起動時に読んだ自分のリスト。公開の項目はすぐ反映し、非公開の項目は復号できたら反映する */
export async function setMyBookmarkList(pubkey: string, event: NostrEvent | undefined) {
	if (bookmarks.pubkey !== pubkey) {
		clearBookmarks();
		bookmarks.pubkey = pubkey;
	}
	if (!event || bookmarks.busy) return;
	if (bookmarks.event && bookmarks.event.created_at >= event.created_at) return;
	apply(event, undefined);
	if (!event.content.trim()) return;
	try {
		const priv = await decryptPrivateTags(event.content, pubkey);
		if (bookmarks.pubkey !== pubkey || bookmarks.event?.id !== event.id) return;
		bookmarks.privateError = '';
		apply(event, priv);
	} catch (e) {
		if (bookmarks.pubkey !== pubkey) return;
		bookmarks.privateError = e instanceof Error ? e.message : String(e);
	}
}

/** 起動時に読んだ古い形式のリスト（kind:30001、d "bookmark"）。kind:10003 と同じく、非公開の項目は復号できたら反映する */
export async function setMyLegacyBookmarkList(pubkey: string, event: NostrEvent | undefined) {
	if (bookmarks.pubkey !== pubkey) {
		clearBookmarks();
		bookmarks.pubkey = pubkey;
	}
	if (!event || bookmarks.busy) return;
	if (bookmarks.legacyEvent && bookmarks.legacyEvent.created_at >= event.created_at) return;
	applyLegacy(event, undefined);
	if (!event.content.trim()) return;
	try {
		const priv = await decryptPrivateTags(event.content, pubkey);
		if (bookmarks.pubkey !== pubkey || bookmarks.legacyEvent?.id !== event.id) return;
		bookmarks.legacyPrivateError = '';
		applyLegacy(event, priv);
	} catch (e) {
		if (bookmarks.pubkey !== pubkey) return;
		bookmarks.legacyPrivateError = e instanceof Error ? e.message : String(e);
	}
}

export function clearBookmarks() {
	bookmarks.pubkey = null;
	bookmarks.privateError = '';
	bookmarks.legacyPrivateError = '';
	bookmarks.busy = false;
	legacyItems = [];
	applyLegacy(undefined, undefined);
	apply(undefined, undefined);
}

function ownDataRelays() {
	return { relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true };
}

/**
 * ブックマークに足す（priv が true なら非公開）／外す（公開・非公開の両方から）。
 * 最新版を取り直し、非公開の項目を復号してから変更を当てて保存する
 */
export function setBookmarked(target: NostrEvent, add: boolean, priv = false): Promise<void> {
	const t = bookmarkTarget(target);
	if (!add) return remove(t.type, t.value);
	return save({ ...t, relay: relayHint(target.id) || undefined }, add, priv);
}

/** 一覧から外す（投稿・記事が見つからないものも外せるように、項目で指定する） */
export function removeBookmarkItem(item: BookmarkItem): Promise<void> {
	return remove(item.type, item.value);
}

/** kind:10003 と古い形式（kind:30001）の、入っているほうから外す */
async function remove(type: BookmarkType, value: string): Promise<void> {
	const inLegacy = legacyItems.some((it) => it.type === type && it.value === value);
	const inCurrent = bookmarkItems(publicTags, privateTags).some((it) => it.type === type && it.value === value);
	// 古い形式にだけあるものは kind:10003 を保存し直さない（非公開の項目の復号を署名アプリに依頼しない）
	if (inCurrent || !inLegacy || !bookmarks.privateReady) await save({ type, value }, false, false);
	if (inLegacy) await saveLegacyRemoval(type, value);
}

async function save(
	t: { type: BookmarkType; value: string; relay?: string },
	add: boolean,
	priv: boolean
): Promise<void> {
	const me = bookmarks.pubkey;
	if (!me) throw new Error('ログインしていません');
	if (bookmarks.busy) throw new Error('ほかの変更を保存中です');
	bookmarks.busy = true;
	try {
		const latest = await fetchLatest(
			{ kinds: [BOOKMARK_LIST_KIND], authors: [me] },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		if (!latest && bookmarks.event) {
			throw new Error('保存済みのブックマーク（kind:10003）を取得できませんでした。しばらくしてから再度お試しください');
		}
		const base = latest && bookmarks.event && bookmarks.event.created_at > latest.created_at ? bookmarks.event : latest;
		const basePub = base ? base.tags.map((t) => [...t]) : [];
		// 公開で足すだけなら、非公開の項目（content）は復号せずにそのまま残す（署名アプリに復号を依頼しない）
		if (add && !priv && base?.content.trim()) {
			const inState = bookmarks.event?.id === base.id && bookmarks.privateReady;
			const known = inState ? privateTags : [];
			const next = addBookmark(basePub, known, t, false);
			if (!next.changed) return;
			const event = await publish({
				kind: BOOKMARK_LIST_KIND,
				content: base.content,
				tags: next.publicTags,
				created_at: replaceableCreatedAt(base)
			});
			if (bookmarks.pubkey !== me) return;
			apply(event, inState ? privateTags : undefined);
			if (!inState) void setMyBookmarkListAgain(me, event);
			return;
		}
		// 非公開の項目が読めないまま保存すると消えてしまうので、必ず復号してから変える
		const basePriv = base ? await decryptPrivateTags(base.content, me) : [];
		const next = add
			? addBookmark(basePub, basePriv, t, priv)
			: removeBookmark(basePub, basePriv, t.type, t.value);
		if (!next.changed) {
			if (bookmarks.pubkey === me) apply(base, basePriv);
			return;
		}
		// 非公開の項目は NIP-44 で暗号化し直す（NIP-04 だったものも NIP-44 になる。無くなったら content は空）
		const content = await encryptPrivateTags(next.privateTags, me, '非公開でブックマーク');
		const event = await publish({
			kind: BOOKMARK_LIST_KIND,
			content,
			tags: next.publicTags,
			created_at: replaceableCreatedAt(base)
		});
		if (bookmarks.pubkey !== me) return;
		bookmarks.privateError = '';
		apply(event, next.privateTags);
	} finally {
		bookmarks.busy = false;
	}
}

/** 保存した版の非公開の項目を、あとから復号して反映する（公開で足したときに復号しなかった分） */
async function setMyBookmarkListAgain(me: string, event: NostrEvent) {
	try {
		const priv = await decryptPrivateTags(event.content, me);
		if (bookmarks.pubkey !== me || bookmarks.event?.id !== event.id) return;
		bookmarks.privateError = '';
		apply(event, priv);
	} catch (e) {
		if (bookmarks.pubkey === me) bookmarks.privateError = e instanceof Error ? e.message : String(e);
	}
}

/**
 * 古い形式（kind:30001、d "bookmark"）から外す。最新版を取り直し、ほかのタグ（d・title など）は残す。
 * 非公開の項目から外すときは復号し、もとと同じ方式（NIP-04 なら NIP-04）で暗号化し直す
 */
async function saveLegacyRemoval(type: BookmarkType, value: string): Promise<void> {
	const me = bookmarks.pubkey;
	if (!me) throw new Error('ログインしていません');
	if (bookmarks.busy) throw new Error('ほかの変更を保存中です');
	bookmarks.busy = true;
	try {
		const latest = await fetchLatest(
			{ kinds: [LEGACY_BOOKMARK_KIND], authors: [me], '#d': [LEGACY_BOOKMARK_D] },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		const cur = bookmarks.legacyEvent;
		const base = latest && cur && cur.created_at > latest.created_at ? cur : (latest ?? cur);
		if (!base) throw new Error('古い形式のブックマーク（kind:30001）を取得できませんでした。しばらくしてから再度お試しください');
		const basePub = base.tags.map((t) => [...t]);
		const pubOnly = removeBookmark(basePub, [], type, value);
		let content = base.content;
		let basePriv: string[][] | undefined;
		let nextPub = pubOnly.publicTags;
		let changed = pubOnly.changed;
		if (base.content.trim()) {
			// 非公開の項目に入っていないか確かめるため復号する（読めなければ非公開の分はそのまま残す）
			try {
				basePriv = await decryptPrivateTags(base.content, me);
			} catch (e) {
				if (!changed) throw e;
			}
			if (basePriv) {
				const next = removeBookmark(basePub, basePriv, type, value);
				nextPub = next.publicTags;
				if (next.privateTags.length !== basePriv.length) {
					content = await encryptPrivateTagsLike(next.privateTags, me, base.content, 'ブックマークを解除');
					basePriv = next.privateTags;
				}
				changed = next.changed;
			}
		}
		if (!changed) {
			if (bookmarks.pubkey === me) applyLegacy(base, basePriv);
			return;
		}
		const event = await publish({
			kind: LEGACY_BOOKMARK_KIND,
			content,
			tags: nextPub,
			created_at: replaceableCreatedAt(base)
		});
		if (bookmarks.pubkey !== me) return;
		bookmarks.legacyPrivateError = basePriv || !content.trim() ? '' : bookmarks.legacyPrivateError;
		applyLegacy(event, basePriv);
	} finally {
		bookmarks.busy = false;
	}
}
