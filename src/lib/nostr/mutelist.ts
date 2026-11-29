// NIP-51 のミュートリスト（kind:10000）の中身を扱う、状態を持たない関数。
// 公開の項目はタグ、非公開の項目はタグと同じ形の配列を JSON にして暗号化し content に入れる。
// このアプリが使うのはユーザー（p）とスレッド（e）。ほかの項目（t・word など）は触らずに残す。
import { commentInfo, reactionTarget, replyInfo } from './tags';
import type { NostrEvent } from './types';

export const MUTE_LIST_KIND = 10000;

export type MuteType = 'p' | 'e';

export interface MuteSets {
	pubkeys: ReadonlySet<string>;
	threads: ReadonlySet<string>;
}

const HEX64 = /^[0-9a-f]{64}$/;

/** タグの並びから、ミュートしているユーザーとスレッドを取り出す */
export function muteItemsOf(tags: string[][]): { pubkeys: string[]; threads: string[] } {
	const pubkeys = new Set<string>();
	const threads = new Set<string>();
	for (const t of tags) {
		if (!Array.isArray(t) || typeof t[1] !== 'string') continue;
		const v = t[1].toLowerCase();
		if (!HEX64.test(v)) continue;
		if (t[0] === 'p') pubkeys.add(v);
		else if (t[0] === 'e') threads.add(v);
	}
	return { pubkeys: [...pubkeys], threads: [...threads] };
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
	if (!Array.isArray(json)) throw new Error('非公開の項目を読み取れませんでした');
	return json.filter(
		(t): t is string[] => Array.isArray(t) && t.length > 0 && t.every((x) => typeof x === 'string')
	);
}

const matches = (t: string[], type: MuteType, value: string) =>
	t[0] === type && typeof t[1] === 'string' && t[1].toLowerCase() === value;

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
	const v = value.toLowerCase();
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
	const v = value.toLowerCase();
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

/**
 * ミュートしているものか。
 * - 作者（ザップは送り主）がミュートしているユーザー
 * - ミュートしているスレッドの投稿・返信・コメント・そこへのリアクション
 * - リポストは、リポストした人に加えて、元の投稿の作者とスレッドも見る
 * except に入れた人はユーザーのミュートを無視する（その人のプロフィール画面など）
 */
export function isMutedBy(event: NostrEvent, m: MuteSets, except?: string): boolean {
	if (m.pubkeys.size === 0 && m.threads.size === 0) return false;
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
		// 中身（content の JSON）があれば、その作者とスレッドも見る（隠すだけなので署名は確かめない）
		if (event.content) {
			try {
				const inner = JSON.parse(event.content) as NostrEvent;
				if (inner && typeof inner.pubkey === 'string' && Array.isArray(inner.tags)) {
					if (mutedUser(inner.pubkey)) return true;
					if (threadIdsOf(inner).some((x) => m.threads.has(x))) return true;
				}
			} catch {
				// 読めなければタグだけで判断する
			}
		}
	}
	return false;
}
