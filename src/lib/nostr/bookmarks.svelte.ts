// 自分のブックマーク（NIP-51 kind:10003）。起動時に読み（session）、投稿・記事の「その他」から足す・外す。
// 足すときは公開か非公開（NIP-44 で暗号化）かを選ぶ。保存するときは最新版を取り直し、非公開の項目を復号してから変え、
// ほかのクライアントが入れたタグもそのまま残す
import { SvelteSet } from 'svelte/reactivity';
import { fetchLatest, publish, relayHint, replaceableCreatedAt, writeRelays } from './client';
import {
	addBookmark,
	BOOKMARK_LIST_KIND,
	bookmarkItems,
	removeBookmark,
	type BookmarkItem,
	type BookmarkType
} from './bookmarklist';
import { encryptPrivateTags } from './privateItems';
import { decryptPrivateTagsCached, rememberPrivateTags } from './privateCache';
import { addressOf, isAddressable } from './tags';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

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
	busy: false
});

/** "e:ID" / "a:kind:pubkey:d" */
const keys = new SvelteSet<string>();
let publicTags: string[][] = [];
let privateTags: string[][] = [];

function apply(event: NostrEvent | undefined, priv: string[][] | undefined) {
	bookmarks.event = event;
	publicTags = event ? event.tags.map((t) => [...t]) : [];
	privateTags = priv ?? [];
	bookmarks.privateReady = !!priv || !event?.content.trim();
	bookmarks.items = bookmarkItems(publicTags, privateTags);
	keys.clear();
	for (const it of bookmarks.items) keys.add(`${it.type}:${it.value}`);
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
		// 前に復号した版なら、署名アプリに依頼せずに端末に覚えた中身を使う（privateCache.ts）
		const priv = await decryptPrivateTagsCached(event, pubkey);
		if (bookmarks.pubkey !== pubkey || bookmarks.event?.id !== event.id) return;
		bookmarks.privateError = '';
		apply(event, priv);
	} catch (e) {
		if (bookmarks.pubkey !== pubkey) return;
		bookmarks.privateError = e instanceof Error ? e.message : String(e);
	}
}

export function clearBookmarks() {
	bookmarks.pubkey = null;
	bookmarks.privateError = '';
	bookmarks.busy = false;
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
	return save({ ...bookmarkTarget(target), relay: relayHint(target.id) || undefined }, add, priv);
}

/** 一覧から外す（投稿・記事が見つからないものも外せるように、項目で指定する） */
export function removeBookmarkItem(item: BookmarkItem): Promise<void> {
	return save({ type: item.type, value: item.value }, false, false);
}

async function save(
	item: { type: BookmarkType; value: string; relay?: string },
	add: boolean,
	priv: boolean
): Promise<void> {
	const me = bookmarks.pubkey;
	if (!me) throw new Error(t.errors.notLoggedIn);
	if (bookmarks.busy) throw new Error(t.errors.busy);
	bookmarks.busy = true;
	try {
		const latest = await fetchLatest(
			{ kinds: [BOOKMARK_LIST_KIND], authors: [me] },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		if (!latest && bookmarks.event) {
			throw new Error(t.errors.savedBookmarksFailed);
		}
		const base = latest && bookmarks.event && bookmarks.event.created_at > latest.created_at ? bookmarks.event : latest;
		const basePub = base ? base.tags.map((t) => [...t]) : [];
		// 公開で足すだけなら、非公開の項目（content）は復号せずにそのまま残す（署名アプリに復号を依頼しない）
		if (add && !priv && base?.content.trim()) {
			const inState = bookmarks.event?.id === base.id && bookmarks.privateReady;
			const known = inState ? privateTags : [];
			const next = addBookmark(basePub, known, item, false);
			if (!next.changed) return;
			const event = await publish({
				kind: BOOKMARK_LIST_KIND,
				content: base.content,
				tags: next.publicTags,
				created_at: replaceableCreatedAt(base)
			});
			if (inState) rememberPrivateTags(event, me, privateTags);
			if (bookmarks.pubkey !== me) return;
			apply(event, inState ? privateTags : undefined);
			if (!inState) void setMyBookmarkListAgain(me, event);
			return;
		}
		// 非公開の項目が読めないまま保存すると消えてしまうので、必ず復号してから変える
		const basePriv = base ? await decryptPrivateTagsCached(base, me) : [];
		const next = add
			? addBookmark(basePub, basePriv, item, priv)
			: removeBookmark(basePub, basePriv, item.type, item.value);
		if (!next.changed) {
			if (bookmarks.pubkey === me) apply(base, basePriv);
			return;
		}
		// 非公開の項目は NIP-44 で暗号化し直す（NIP-04 だったものも NIP-44 になる。無くなったら content は空）
		const content = await encryptPrivateTags(next.privateTags, me, t.errors.whatBookmarkPrivate);
		const event = await publish({
			kind: BOOKMARK_LIST_KIND,
			content,
			tags: next.publicTags,
			created_at: replaceableCreatedAt(base)
		});
		rememberPrivateTags(event, me, next.privateTags);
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
		const priv = await decryptPrivateTagsCached(event, me);
		if (bookmarks.pubkey !== me || bookmarks.event?.id !== event.id) return;
		bookmarks.privateError = '';
		apply(event, priv);
	} catch (e) {
		if (bookmarks.pubkey === me) bookmarks.privateError = e instanceof Error ? e.message : String(e);
	}
}
