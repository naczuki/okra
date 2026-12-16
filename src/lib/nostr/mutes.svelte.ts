// ミュート（NIP-51 kind:10000）。
// 読むときは公開（タグ）と非公開（content の暗号文）の両方を読み、追加するときは非公開にする。
// 非公開の項目は NIP-44 で暗号化する（NIP-04 の暗号文も読める）。
// 保存するときは最新版を取り直し、このアプリで使わない項目もそのまま残す。
import { SvelteSet } from 'svelte/reactivity';
import { fetchLatest, publish, replaceableCreatedAt, subscribe, writeRelays, type Subscription } from './client';
import {
	addMuteItem,
	hasMutedText,
	isMutedBy,
	isMuteListMetaTag,
	isUsableMuteTag,
	MUTE_LIST_KIND,
	muteItemsOf,
	normalizeMuteValue,
	removeMuteItem,
	type MuteType
} from './mutelist';
import type { NostrEvent } from './types';
import { decryptPrivateTags, encryptPrivateTags } from './privateItems';
import { settings } from '../stores/settings.svelte';
import { isKindMuted } from './kindMutes.svelte';
import { t } from '../i18n';

export const mutedPubkeys = new SvelteSet<string>();
export const mutedThreads = new SvelteSet<string>();
/** ハッシュタグ（# なし・小文字） */
export const mutedHashtags = new SvelteSet<string>();
/** 単語（小文字） */
export const mutedWords = new SvelteSet<string>();
/** 非公開で登録されているもの（設定画面の表示用。キーは "p:…" / "e:…" / "t:…" / "word:…"） */
const privateKeys = new SvelteSet<string>();

export const muteState = $state({
	pubkey: null as string | null,
	/** 今のミュートリスト（kind:10000） */
	event: undefined as NostrEvent | undefined,
	/** 非公開の項目を読めなかったとき、その理由（読めないままでは保存しない） */
	privateError: '',
	/** このアプリでは使わない項目の数 */
	otherCount: 0,
	/** このアプリでは使わない項目（設定画面で中身を見せる。private は非公開で登録されているもの） */
	others: [] as { tag: string[]; private: boolean }[],
	busy: false
});

let publicTags: string[][] = [];
let privateTags: string[][] = [];
/** privateTags がどの版（イベント ID）を復号したものか。復号できていなければ undefined（privateTags は空） */
let privateOf: string | undefined;
/** 復号中の版。同じ版を続けて読み込んだとき、署名アプリに二度依頼しないようにする */
let decrypting: { id: string; promise: Promise<string[][]> } | undefined;

// 端末に残すのは、ミュートリストのイベントと、その版を復号した非公開の項目（2026-12-10 から）。
// 同じ版なら、起動のたびに署名アプリへ復号を依頼しない（NIP-07 の拡張機能は復号のたびに確認を出すため。
// 保存した検索と同じ扱い。savedSearches.svelte.ts）。ほかの端末で変えて版が変われば復号し直す。
// 平文の非公開の項目は、ログアウトしたら消す（forgetPrivateMutes。session.svelte.ts の endSession）。
// 2026-11-21〜12-09 は復号した中身をメモリ上にしか置かなかった（v2。イベントだけ）。v2 は読んで v3 に移す。
// v1（それより前の、平文の非公開の項目の保存）は、見つけたら消す
const cacheKey = (pubkey: string) => `okra.mutes.v3:${pubkey}`;
const eventOnlyCacheKey = (pubkey: string) => `okra.mutes.v2:${pubkey}`;
const PLAINTEXT_CACHE_PREFIX = 'okra.mutes.v1:';

interface MuteCache {
	event: NostrEvent;
	/** event を復号した非公開の項目。復号できていなければ無い */
	privateTags?: string[][];
}

function isTagList(v: unknown): v is string[][] {
	return Array.isArray(v) && v.every((t) => Array.isArray(t) && t.every((x) => typeof x === 'string'));
}

function saveCache() {
	const pubkey = muteState.pubkey;
	const event = muteState.event;
	if (!pubkey || !event) return;
	const data: MuteCache = { event: $state.snapshot(event) };
	if (privateOf === event.id) data.privateTags = privateTags;
	try {
		localStorage.setItem(cacheKey(pubkey), JSON.stringify(data));
		localStorage.removeItem(eventOnlyCacheKey(pubkey));
	} catch {
		// 保存できなくても動作は続ける
	}
}

function loadCache(pubkey: string): MuteCache | undefined {
	try {
		const raw = localStorage.getItem(cacheKey(pubkey));
		if (raw) {
			const data = JSON.parse(raw) as Partial<MuteCache>;
			if (!data.event) return undefined;
			return { event: data.event, privateTags: isTagList(data.privateTags) ? data.privateTags : undefined };
		}
		// 前の形式（v2。イベントだけ）。非公開の項目は復号し直す
		const old = localStorage.getItem(eventOnlyCacheKey(pubkey));
		return old ? { event: JSON.parse(old) as NostrEvent } : undefined;
	} catch {
		return undefined;
	}
}

/** ログアウトしたとき：端末に覚えた、復号した非公開の項目を消す（イベントは暗号文のままなので残す） */
export function forgetPrivateMutes() {
	const pubkey = muteState.pubkey;
	if (!pubkey) return;
	try {
		const raw = localStorage.getItem(cacheKey(pubkey));
		if (!raw) return;
		const data = JSON.parse(raw) as Partial<MuteCache>;
		if (data.event) localStorage.setItem(cacheKey(pubkey), JSON.stringify({ event: data.event }));
		else localStorage.removeItem(cacheKey(pubkey));
	} catch {
		try {
			localStorage.removeItem(cacheKey(pubkey));
		} catch {
			// localStorage が使えない環境では何もしない
		}
	}
}

/** 前の形式（復号した非公開の項目を平文で保存していた）の保存を、どのアカウントの分も消す */
function removePlaintextCaches() {
	try {
		const keys: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key?.startsWith(PLAINTEXT_CACHE_PREFIX)) keys.push(key);
		}
		for (const key of keys) localStorage.removeItem(key);
	} catch {
		// localStorage が使えない環境では何もしない
	}
}

/** 集合の中身を、新しい中身に入れ替える（変わったものだけ足し引きする） */
function sync(target: SvelteSet<string>, next: Set<string>) {
	for (const v of [...target]) if (!next.has(v)) target.delete(v);
	for (const v of next) target.add(v);
}

function rebuild() {
	const pub = muteItemsOf(publicTags);
	const priv = muteItemsOf(privateTags);
	sync(mutedPubkeys, new Set([...pub.pubkeys, ...priv.pubkeys]));
	sync(mutedThreads, new Set([...pub.threads, ...priv.threads]));
	sync(mutedHashtags, new Set([...pub.hashtags, ...priv.hashtags]));
	sync(mutedWords, new Set([...pub.words, ...priv.words]));
	privateKeys.clear();
	for (const pk of priv.pubkeys) privateKeys.add(`p:${pk}`);
	for (const id of priv.threads) privateKeys.add(`e:${id}`);
	for (const tag of priv.hashtags) privateKeys.add(`t:${tag}`);
	for (const word of priv.words) privateKeys.add(`word:${word}`);
	// 説明書きのタグ（alt・client）はミュートの項目ではないので数えない
	const unused = (t: string[]) => !isUsableMuteTag(t) && !isMuteListMetaTag(t);
	muteState.others = [
		...publicTags.filter(unused).map((tag) => ({ tag, private: false })),
		...privateTags.filter(unused).map((tag) => ({ tag, private: true }))
	];
	muteState.otherCount = muteState.others.length;
}

/** priv は復号した非公開の項目。undefined はまだ復号できていない（非公開の項目は無いものとして扱う） */
function apply(event: NostrEvent | undefined, priv: string[][] | undefined) {
	muteState.event = event;
	publicTags = event ? event.tags.map((t) => [...t]) : [];
	privateTags = priv ?? [];
	privateOf = priv ? event?.id : undefined;
	rebuild();
}

/** ミュートしているものか（表示のときに隠す。データは消さないので、解除するとすぐ戻る） */
export function isMuted(event: NostrEvent, except?: string): boolean {
	// その人のリポスト・リアクションだけをミュートしたもの（NIP-51 kind:30007）
	if (isKindMuted(event, except)) return true;
	return isMutedBy(
		event,
		{ pubkeys: mutedPubkeys, threads: mutedThreads, hashtags: mutedHashtags, words: mutedWords },
		except
	);
}

/** ミュートしたハッシュタグ・単語を含むか（スレッドの返信など、ユーザーだけを見ていた所で使う） */
export function isTextMuted(event: NostrEvent): boolean {
	return hasMutedText(event, { hashtags: mutedHashtags, words: mutedWords });
}

export function isPrivateMute(type: MuteType, value: string): boolean {
	return privateKeys.has(`${type}:${normalizeMuteValue(type, value)}`);
}

// ---- 暗号化（window.nostr。nostr-login が NIP-04 / NIP-44 を用意する） ----

function decryptPrivate(event: NostrEvent, me: string): Promise<string[][]> {
	return decryptPrivateTags(event.content, me);
}

/** decryptPrivate と同じ。ただし同じ版を復号している最中なら、その結果を待つ */
function decryptOnce(event: NostrEvent, me: string): Promise<string[][]> {
	if (decrypting?.id === event.id) return decrypting.promise;
	const promise = decryptPrivate(event, me);
	const entry = { id: event.id, promise };
	decrypting = entry;
	const done = () => {
		if (decrypting === entry) decrypting = undefined;
	};
	promise.then(done, done);
	return promise;
}

function encryptPrivate(tags: string[][], me: string): Promise<string> {
	return encryptPrivateTags(tags, me, t.errors.whatMutePrivate);
}

// ---- 読み込み ----

let live: Subscription | undefined;

/**
 * ログインした直後：前回のミュートリストで、公開の項目はすぐに隠す。非公開の項目は、前に復号した版ならすぐに、
 * そうでなければ復号でき次第隠す。
 * ほかの端末での変更も購読して反映する
 */
export function restoreMutes(pubkey: string) {
	clearMutes();
	removePlaintextCaches();
	muteState.pubkey = pubkey;
	const cached = loadCache(pubkey);
	const ev = cached?.event;
	if (ev?.kind === MUTE_LIST_KIND && ev.pubkey === pubkey && Array.isArray(ev.tags)) {
		// 前に復号した版なら、復号を依頼せずにそのまま使う
		if (cached?.privateTags) apply(ev, cached.privateTags);
		else void loadMuteList(pubkey, ev);
	}
	live = subscribe(
		{ kinds: [MUTE_LIST_KIND], authors: [pubkey], since: Math.floor(Date.now() / 1000) },
		(e) => void loadMuteList(pubkey, e)
	);
}

/** 取得した最新のミュートリストを反映する（非公開の項目は復号する。同じ版を復号済みなら何もしない） */
export async function loadMuteList(pubkey: string, event: NostrEvent | undefined) {
	// 保存中は自分の書き込みが届くだけなので、保存の処理に任せる
	if (muteState.pubkey !== pubkey || !event || muteState.busy) return;
	const current = muteState.event;
	if (current && current.created_at > event.created_at) return;
	if (current?.id === event.id && privateOf === event.id) return;
	// 公開の項目はすぐ反映し、非公開の項目は復号できたら反映する
	if (current?.id !== event.id) apply(event, undefined);
	try {
		const priv = await decryptOnce(event, pubkey);
		if (muteState.pubkey !== pubkey || muteState.event?.id !== event.id) return;
		muteState.privateError = '';
		apply(event, priv);
		saveCache();
	} catch (e) {
		if (muteState.pubkey !== pubkey) return;
		muteState.privateError = e instanceof Error ? e.message : String(e);
	}
}

export function clearMutes() {
	live?.close();
	live = undefined;
	muteState.pubkey = null;
	muteState.event = undefined;
	muteState.privateError = '';
	muteState.otherCount = 0;
	muteState.others = [];
	muteState.busy = false;
	publicTags = [];
	privateTags = [];
	privateOf = undefined;
	decrypting = undefined;
	mutedPubkeys.clear();
	mutedThreads.clear();
	mutedHashtags.clear();
	mutedWords.clear();
	privateKeys.clear();
}

// ---- 保存 ----

/** 自分のデータを探すリレー：インデックス＋自分の書き込みリレー＋既定の読み込みリレー */
function ownDataRelays() {
	return { relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true };
}

/**
 * ミュートする／解除する。最新版を取り直してから変更を当てて保存する。
 * 追加は非公開（NIP-44）、解除は公開・非公開の両方から外す。
 */
export async function setMuted(type: MuteType, value: string, mute: boolean): Promise<void> {
	const me = muteState.pubkey;
	if (!me) throw new Error(t.errors.notLoggedIn);
	if (muteState.busy) throw new Error(t.errors.busy);
	muteState.busy = true;
	// 画面にはすぐ反映する（最新版の取り直し・暗号化・送信を待つと、拡張機能の確認なども挟んで数秒かかるため）。
	// 保存できなければ、元のリストから作り直して戻す
	preview(type, value, mute);
	let saved = false;
	try {
		const latest = await fetchLatest(
			{ kinds: [MUTE_LIST_KIND], authors: [me] },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		if (!latest && muteState.event) {
			throw new Error(t.errors.savedMutesFailed);
		}
		const base = latest && muteState.event && muteState.event.created_at > latest.created_at ? muteState.event : latest;
		// 非公開の項目が読めないまま保存すると消えてしまうので、必ず復号してから変える
		let priv: string[][] = [];
		if (base) {
			if (base.id === muteState.event?.id && privateOf === base.id) priv = privateTags;
			else priv = await decryptOnce(base, me);
		}
		const pub = base ? base.tags.map((t) => [...t]) : [];
		const next = mute ? addMuteItem(pub, priv, type, value) : removeMuteItem(pub, priv, type, value);
		if (!next.changed) {
			muteState.privateError = '';
			apply(base, priv);
			saveCache();
			saved = true;
			return;
		}
		// 非公開の項目は NIP-44 で暗号化し直す（NIP-04 だったものも NIP-44 になる。無くなったら content は空）
		const content = await encryptPrivate(next.privateTags, me);
		const event = await publish({
			kind: MUTE_LIST_KIND,
			content,
			tags: next.publicTags,
			created_at: replaceableCreatedAt(base)
		});
		saved = true;
		if (muteState.pubkey !== me) return;
		muteState.privateError = '';
		apply(event, next.privateTags);
		saveCache();
	} finally {
		muteState.busy = false;
		if (!saved && muteState.pubkey === me) rebuild();
	}
}

/** 保存の前に、表示に使う一覧だけ先に変える（setMuted） */
function preview(type: MuteType, value: string, mute: boolean) {
	const set = { p: mutedPubkeys, e: mutedThreads, t: mutedHashtags, word: mutedWords }[type];
	const v = normalizeMuteValue(type, value);
	if (mute) set.add(v);
	else set.delete(v);
}
