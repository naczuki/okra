// NIP-51 のミュートリスト（kind:10000）の中身を扱う、状態を持たない関数。
// 公開の項目はタグ、非公開の項目はタグと同じ形の配列を JSON にして暗号化し content に入れる。
// このアプリが使うのはユーザー（p）・スレッド（e）・ハッシュタグ（t）・単語（word）。ほかの項目は触らずに残す。
import { commentInfo, reactionTarget, replyInfo } from './tags';
import type { NostrEvent } from './types';
import { t } from '../i18n';

export const MUTE_LIST_KIND = 10000;

export type MuteType = 'p' | 'e' | 't' | 'word';

export interface MuteSets {
	pubkeys: ReadonlySet<string>;
	threads: ReadonlySet<string>;
	/** ハッシュタグ（# なし・小文字） */
	hashtags?: ReadonlySet<string>;
	/** 単語（小文字） */
	words?: ReadonlySet<string>;
}

const HEX64 = /^[0-9a-f]{64}$/;

/** ハッシュタグ・単語を比べる形にする（前後の空白を取って小文字に。ハッシュタグは先頭の # も取る） */
export function normalizeMuteValue(type: MuteType, value: string): string {
	const v = value.trim().toLowerCase();
	if (type === 't') return v.replace(/^#+/, '').trim();
	return v;
}

/** このアプリで使える項目か（ユーザー・スレッドは 64 桁の ID、ハッシュタグ・単語は空でないもの） */
export function isUsableMuteTag(t: string[]): boolean {
	if (!Array.isArray(t) || typeof t[1] !== 'string') return false;
	if (t[0] === 'p' || t[0] === 'e') return HEX64.test(t[1].toLowerCase());
	if (t[0] === 't' || t[0] === 'word') return normalizeMuteValue(t[0], t[1]) !== '';
	return false;
}

/**
 * ミュートの項目ではなく、リストそのものに付いた説明書きのタグか。
 * alt（NIP-31。対応していないクライアント向けの説明文）と client（NIP-89。作ったクライアント）。
 * 「このアプリでは使わない項目」には数えない（保存するときはほかのタグと同じく残す）
 */
export function isMuteListMetaTag(tag: unknown): boolean {
	return Array.isArray(tag) && (tag[0] === 'alt' || tag[0] === 'client');
}

/** このアプリで使わない項目を、設定画面で見せる形にする */
export function describeOtherMuteTag(tag: unknown): { kind: string; values: string[]; reason?: string } {
	const s = t.settings;
	if (!Array.isArray(tag)) return { kind: s.muteOtherUnknown, values: [JSON.stringify(tag) ?? String(tag)] };
	const name = typeof tag[0] === 'string' ? tag[0] : '';
	const values = tag.slice(1).map((v) => (typeof v === 'string' ? v : JSON.stringify(v) ?? String(v)));
	const label = Object.hasOwn(s.muteOtherKinds, name) ? s.muteOtherKinds[name] : s.muteOtherUnknown;
	const kind = name ? `${label}（${name}）` : s.muteOtherNoName;
	let reason: string | undefined;
	if (name === 'p' || name === 'e') reason = s.muteOtherBadId;
	else if (name === 't' || name === 'word') reason = s.muteOtherEmpty;
	return { kind, values, reason };
}

/** タグの並びから、ミュートしているユーザー・スレッド・ハッシュタグ・単語を取り出す */
export function muteItemsOf(tags: string[][]): {
	pubkeys: string[];
	threads: string[];
	hashtags: string[];
	words: string[];
} {
	const pubkeys = new Set<string>();
	const threads = new Set<string>();
	const hashtags = new Set<string>();
	const words = new Set<string>();
	for (const t of tags) {
		if (!isUsableMuteTag(t)) continue;
		if (t[0] === 'p') pubkeys.add(t[1].toLowerCase());
		else if (t[0] === 'e') threads.add(t[1].toLowerCase());
		else if (t[0] === 't') hashtags.add(normalizeMuteValue('t', t[1]));
		else if (t[0] === 'word') words.add(normalizeMuteValue('word', t[1]));
	}
	return { pubkeys: [...pubkeys], threads: [...threads], hashtags: [...hashtags], words: [...words] };
}

/** NIP-04 の暗号文（"…?iv=…"）か。NIP-51：iv があれば NIP-04、なければ NIP-44 とみなす */
export function isNip04Ciphertext(content: string): boolean {
	return content.includes('?iv=');
}

/**
 * NIP-44（v2）の暗号文の形か。NIP-44 の decode_payload と同じ確かめ方をする：先頭が "#" でない・132文字以上・
 * base64 として読めて99バイト以上・先頭のバイト（版）が 2。署名アプリもこれに合わないものは復号できないので、
 * 合わないもの（昔のクライアントが kind:30000 に平文で入れた時刻など）は依頼しない
 * （Nostash は復号に失敗すると返事をしないので、依頼すると時間切れまで待つことになる）
 */
export function isNip44Payload(content: string): boolean {
	if (content.length < 132 || content[0] === '#') return false;
	let data: string;
	try {
		data = atob(content);
	} catch {
		return false;
	}
	return data.length >= 99 && data.charCodeAt(0) === 2;
}

/** 復号した非公開の項目（JSON）を読む。タグの形になっていないものは捨てる */
export function parsePrivateTags(plain: string): string[][] {
	const json = JSON.parse(plain) as unknown;
	if (!Array.isArray(json)) throw new Error(t.errors.privateUnreadable);
	return json.filter(
		(t): t is string[] => Array.isArray(t) && t.length > 0 && t.every((x) => typeof x === 'string')
	);
}

const matches = (t: string[], type: MuteType, value: string) =>
	t[0] === type && typeof t[1] === 'string' && normalizeMuteValue(type, t[1]) === value;

/**
 * 項目を足す。公開・非公開のどちらかにもうあれば何もしない。
 * 新しい項目は非公開の末尾に足す（NIP-51：追加は末尾に）
 */
export function addMuteItem(
	publicTags: string[][],
	privateTags: string[][],
	type: MuteType,
	value: string
): { publicTags: string[][]; privateTags: string[][]; changed: boolean } {
	const v = normalizeMuteValue(type, value);
	if (!v) return { publicTags, privateTags, changed: false };
	if ([...publicTags, ...privateTags].some((t) => matches(t, type, v))) {
		return { publicTags, privateTags, changed: false };
	}
	return { publicTags, privateTags: [...privateTags, [type, v]], changed: true };
}

/** 項目を外す（公開・非公開の両方から） */
export function removeMuteItem(
	publicTags: string[][],
	privateTags: string[][],
	type: MuteType,
	value: string
): { publicTags: string[][]; privateTags: string[][]; changed: boolean } {
	const v = normalizeMuteValue(type, value);
	const pub = publicTags.filter((t) => !matches(t, type, v));
	const priv = privateTags.filter((t) => !matches(t, type, v));
	return {
		publicTags: pub,
		privateTags: priv,
		changed: pub.length !== publicTags.length || priv.length !== privateTags.length
	};
}

/** 「このスレッドをミュート」で登録する ID（スレッドの最初の投稿。返信でなければその投稿） */
export function threadRootOf(event: NostrEvent): string {
	if (event.kind === 1) return replyInfo(event).root ?? event.id;
	if (event.kind === 1111) return commentInfo(event).rootId ?? event.id;
	return event.id;
}

/** このイベントが属するスレッドとして照らし合わせる ID */
function threadIdsOf(event: NostrEvent): string[] {
	switch (event.kind) {
		case 1: {
			const r = replyInfo(event);
			return [event.id, r.root, r.reply].filter((x): x is string => !!x);
		}
		case 1111: {
			const c = commentInfo(event);
			return [event.id, c.rootId, c.parentId].filter((x): x is string => !!x);
		}
		case 7: {
			const t = reactionTarget(event);
			return t ? [t] : [];
		}
		case 42: {
			const r = event.tags.find((t) => t[0] === 'e' && t[3] === 'reply')?.[1];
			return [event.id, r].filter((x): x is string => !!x);
		}
		case 9735: {
			const e = event.tags.find((t) => t[0] === 'e')?.[1];
			return e ? [e] : [];
		}
		default:
			return [event.id];
	}
}

/** ザップの送り主（P タグ、なければザップリクエストの作者） */
function zapSender(event: NostrEvent): string | undefined {
	const P = event.tags.find((t) => t[0] === 'P')?.[1];
	if (P) return P;
	const desc = event.tags.find((t) => t[0] === 'description')?.[1];
	if (!desc) return undefined;
	try {
		const req = JSON.parse(desc) as { pubkey?: unknown };
		return typeof req.pubkey === 'string' ? req.pubkey : undefined;
	} catch {
		return undefined;
	}
}

// 本文を照らし合わせない種類（本文が文章でないもの）。リポストは中身で見る。
// リアクション（kind:7）は絵文字ミュートに使われるので見る
const NON_TEXT_KINDS = new Set([0, 3, 5, 6, 16, 9734, 9735]);

/** ミュートしたハッシュタグ・単語を含むか（作者やスレッドは見ない） */
export function hasMutedText(event: NostrEvent, m: Pick<MuteSets, 'hashtags' | 'words'>): boolean {
	const hashtags = m.hashtags;
	const words = m.words;
	if (!hashtags?.size && !words?.size) return false;
	if (NON_TEXT_KINDS.has(event.kind)) return false;
	if (hashtags?.size) {
		for (const t of event.tags) {
			if (t[0] === 't' && typeof t[1] === 'string' && hashtags.has(normalizeMuteValue('t', t[1]))) return true;
		}
	}
	if (words?.size) {
		const parts = [event.content];
		for (const t of event.tags) {
			// カスタム絵文字（NIP-30）のショートコードと画像の URL
			if (t[0] === 'emoji') parts.push(...t.slice(1, 3).filter((x) => typeof x === 'string'));
			else if (event.kind === 30023 && (t[0] === 'title' || t[0] === 'summary') && t[1]) parts.push(t[1]);
		}
		const text = parts.join('\n').toLowerCase();
		for (const w of words) if (text.includes(w)) return true;
	}
	return false;
}

/** リポストの中身（content の JSON）。読めなければ undefined */
function repostedEvent(event: NostrEvent): NostrEvent | undefined {
	if (!event.content) return undefined;
	try {
		const inner = JSON.parse(event.content) as NostrEvent;
		return inner && typeof inner.pubkey === 'string' && Array.isArray(inner.tags) ? inner : undefined;
	} catch {
		return undefined;
	}
}

/**
 * ミュートしているものか。
 * - 作者（ザップは送り主）がミュートしているユーザー
 * - ミュートしているスレッドの投稿・返信・コメント・そこへのリアクション
 * - ミュートしているハッシュタグが付いた投稿・ミュートしている単語を本文に含む投稿
 * - リポストは、リポストした人に加えて、元の投稿の作者・スレッド・ハッシュタグ・単語も見る
 * except に入れた人はユーザーのミュートを無視する（その人のプロフィール画面など）
 */
export function isMutedBy(event: NostrEvent, m: MuteSets, except?: string): boolean {
	if (m.pubkeys.size === 0 && m.threads.size === 0 && !m.hashtags?.size && !m.words?.size) return false;
	if (hasMutedText(event, m)) return true;
	const mutedUser = (pk: string | undefined) => !!pk && pk !== except && m.pubkeys.has(pk);
	if (event.kind === 9735) {
		if (mutedUser(zapSender(event))) return true;
	} else if (mutedUser(event.pubkey)) {
		return true;
	}
	if (threadIdsOf(event).some((id) => m.threads.has(id))) return true;
	if (event.kind === 6 || event.kind === 16) {
		const author = event.tags.find((t) => t[0] === 'p')?.[1];
		if (mutedUser(author)) return true;
		const id = event.tags.find((t) => t[0] === 'e')?.[1];
		if (id && m.threads.has(id)) return true;
		// 中身（content の JSON）があれば、その作者・スレッド・ハッシュタグ・単語も見る（隠すだけなので署名は確かめない）
		// 読めなければタグだけで判断する
		const inner = repostedEvent(event);
		if (inner) {
			if (mutedUser(inner.pubkey)) return true;
			if (threadIdsOf(inner).some((x) => m.threads.has(x))) return true;
			if (typeof inner.content === 'string' && typeof inner.kind === 'number' && hasMutedText(inner, m)) return true;
		}
	}
	return false;
}
