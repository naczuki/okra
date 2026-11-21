// ミュート（NIP-51 kind:10000）。
// 読むときは公開（タグ）と非公開（content の暗号文）の両方を読み、追加するときは非公開にする。
// 非公開の項目は NIP-44 で暗号化する（NIP-04 の暗号文も読める）。
// 保存するときは最新版を取り直し、ほかのクライアントが入れた項目（t・word など）もそのまま残す。
import { SvelteSet } from 'svelte/reactivity';
import { fetchLatest, publish, replaceableCreatedAt, subscribe, writeRelays, type Subscription } from './client';
import {
	addMuteItem,
	isMutedBy,
	isNip04Ciphertext,
	MUTE_LIST_KIND,
	muteItemsOf,
	parsePrivateTags,
	removeMuteItem,
	type MuteType
} from './mutelist';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';

export const mutedPubkeys = new SvelteSet<string>();
export const mutedThreads = new SvelteSet<string>();
/** 非公開で登録されているもの（設定画面の表示用。キーは "p:…" / "e:…"） */
const privateKeys = new SvelteSet<string>();

export const muteState = $state({
	pubkey: null as string | null,
	/** 今のミュートリスト（kind:10000） */
	event: undefined as NostrEvent | undefined,
	/** 非公開の項目を読めなかったとき、その理由（読めないままでは保存しない） */
	privateError: '',
	/** このアプリでは使わない項目（ハッシュタグ・単語など）の数 */
	otherCount: 0,
	busy: false
});

let publicTags: string[][] = [];
let privateTags: string[][] = [];
/** privateTags がどの版（イベント ID）を復号したものか。復号できていなければ undefined（privateTags は空） */
let privateOf: string | undefined;
/** 復号中の版。同じ版を続けて読み込んだとき、署名アプリに二度頼まないようにする */
let decrypting: { id: string; promise: Promise<string[][]> } | undefined;

// 端末に残すのはミュートリストのイベント（非公開の項目は暗号文のまま）だけ。復号した中身はメモリ上にしか置かない。
// v1 は復号した非公開の項目を平文で保存していたので、見つけたら消す（2026-11-21）
const cacheKey = (pubkey: string) => `okra.mutes.v2:${pubkey}`;
const PLAINTEXT_CACHE_PREFIX = 'okra.mutes.v1:';

function saveCache() {
	const pubkey = muteState.pubkey;
	if (!pubkey || !muteState.event) return;
	try {
		localStorage.setItem(cacheKey(pubkey), JSON.stringify($state.snapshot(muteState.event)));
	} catch {
		// 保存できなくても動作は続ける
	}
}

function loadCache(pubkey: string): NostrEvent | undefined {
	try {
		const raw = localStorage.getItem(cacheKey(pubkey));
		return raw ? (JSON.parse(raw) as NostrEvent) : undefined;
	} catch {
		return undefined;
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

function rebuild() {
	const pub = muteItemsOf(publicTags);
	const priv = muteItemsOf(privateTags);
	const pubkeys = new Set([...pub.pubkeys, ...priv.pubkeys]);
	const threads = new Set([...pub.threads, ...priv.threads]);
	for (const pk of [...mutedPubkeys]) if (!pubkeys.has(pk)) mutedPubkeys.delete(pk);
	for (const pk of pubkeys) mutedPubkeys.add(pk);
	for (const id of [...mutedThreads]) if (!threads.has(id)) mutedThreads.delete(id);
	for (const id of threads) mutedThreads.add(id);
	privateKeys.clear();
	for (const pk of priv.pubkeys) privateKeys.add(`p:${pk}`);
	for (const id of priv.threads) privateKeys.add(`e:${id}`);
	const used = (t: string[]) => (t[0] === 'p' || t[0] === 'e') && /^[0-9a-f]{64}$/i.test(t[1] ?? '');
	muteState.otherCount = [...publicTags, ...privateTags].filter((t) => !used(t)).length;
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
	return isMutedBy(event, { pubkeys: mutedPubkeys, threads: mutedThreads }, except);
}

export function isPrivateMute(type: MuteType, value: string): boolean {
	return privateKeys.has(`${type}:${value}`);
}

// ---- 暗号化（window.nostr。nostr-login が NIP-04 / NIP-44 を用意する） ----

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(message)), ms);
		p.then(
			(v) => {
				clearTimeout(timer);
				resolve(v);
			},
			(e) => {
				clearTimeout(timer);
				reject(e instanceof Error ? e : new Error(String(e)));
			}
		);
	});
}

async function decryptPrivate(event: NostrEvent, me: string): Promise<string[][]> {
	if (!event.content.trim()) return [];
	const n = window.nostr;
	let plain: string;
	if (isNip04Ciphertext(event.content)) {
		if (!n?.nip04) throw new Error('この署名方法は NIP-04 の復号に対応していません');
		plain = await withTimeout(n.nip04.decrypt(me, event.content), 60_000, '非公開の項目の復号がタイムアウトしました');
	} else {
		if (!n?.nip44) throw new Error('この署名方法は NIP-44 の復号に対応していません');
		plain = await withTimeout(n.nip44.decrypt(me, event.content), 60_000, '非公開の項目の復号がタイムアウトしました');
	}
	return parsePrivateTags(plain);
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

async function encryptPrivate(tags: string[][], me: string): Promise<string> {
	if (tags.length === 0) return '';
	const n = window.nostr;
	if (!n?.nip44) throw new Error('この署名方法は NIP-44 の暗号化に対応していないため、非公開でミュートできません');
	return withTimeout(n.nip44.encrypt(me, JSON.stringify(tags)), 60_000, '暗号化がタイムアウトしました');
}

// ---- 読み込み ----

let live: Subscription | undefined;

/**
 * ログインした直後：前回のミュートリストで、公開の項目はすぐに隠し、非公開の項目は復号でき次第隠す。
 * ほかの端末での変更も購読して反映する
 */
export function restoreMutes(pubkey: string) {
	clearMutes();
	removePlaintextCaches();
	muteState.pubkey = pubkey;
	const cached = loadCache(pubkey);
	if (cached?.kind === MUTE_LIST_KIND && cached.pubkey === pubkey && Array.isArray(cached.tags)) {
		void loadMuteList(pubkey, cached);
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
	muteState.busy = false;
	publicTags = [];
	privateTags = [];
	privateOf = undefined;
	decrypting = undefined;
	mutedPubkeys.clear();
	mutedThreads.clear();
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
	if (!me) throw new Error('ログインしていません');
	if (muteState.busy) throw new Error('ほかの変更を保存しています');
	muteState.busy = true;
	try {
		const latest = await fetchLatest(
			{ kinds: [MUTE_LIST_KIND], authors: [me] },
			{ ...ownDataRelays(), timeout: 6000 }
		);
		if (!latest && muteState.event) {
			throw new Error('保存済みのミュートリストを取得できませんでした。時間をおいて試してください');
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
		if (muteState.pubkey !== me) return;
		muteState.privateError = '';
		apply(event, next.privateTags);
		saveCache();
	} finally {
		muteState.busy = false;
	}
}
