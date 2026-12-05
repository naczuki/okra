import type { CustomEmoji, NostrEvent } from './types';
import { t } from '../i18n';

export const SHORTCODE_RE = /^[a-zA-Z0-9_-]+$/;

/** 画像などに使ってよい URL か（http / https だけ） */
export function isSafeUrl(url: string | undefined): url is string {
	if (!url) return false;
	try {
		const { protocol } = new URL(url);
		return protocol === 'http:' || protocol === 'https:';
	} catch {
		return false;
	}
}

/** data: の画像（kind:0 の picture に画像そのものを入れている人がいる） */
const IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml)[;,]/i;

export function isImageDataUrl(url: string | undefined): boolean {
	return !!url && IMAGE_DATA_URL_RE.test(url);
}

/**
 * アイコン（kind:0 の picture）に使う img の src。http(s) の URL と data: の画像だけ。
 * base64 の data: は途中の空白・改行を除く（入れている人がいる）。
 * data: の SVG も img で出す分にはスクリプトや外の読み込みは動かない
 */
export function pictureSrc(url: string | undefined): string | undefined {
	const v = url?.trim();
	if (!v) return undefined;
	if (isImageDataUrl(v)) return /^[^,]*;base64,/i.test(v) ? v.replace(/\s+/g, '') : v;
	return isSafeUrl(v) ? v : undefined;
}

export function tagValues(event: NostrEvent, name: string): string[] {
	return event.tags.filter((t) => t[0] === name && t[1]).map((t) => t[1]);
}

export function firstTag(event: NostrEvent, name: string): string[] | undefined {
	return event.tags.find((t) => t[0] === name);
}

export function dTag(event: NostrEvent): string {
	return firstTag(event, 'd')?.[1] ?? '';
}

/**
 * content-warning（NIP-36）の理由。タグが無ければ undefined、理由が書かれていなければ ''。
 * 改行などの空白は1つにまとめる
 */
export function contentWarning(event: NostrEvent): string | undefined {
	const t = event.tags.find((t) => t[0] === 'content-warning');
	if (!t) return undefined;
	return typeof t[1] === 'string' ? t[1].replace(/\s+/g, ' ').trim() : '';
}

/**
 * 投稿したクライアントの名前（NIP-89 の client タグの2つ目の値）。無ければ undefined。
 * 改行などの空白は1つにまとめる。長いものも文字列は切らない（表示で幅に合わせて省略する。
 * 読み上げ・コピー・ページ内検索には全部の名前が使われるように）
 */
export function clientName(event: NostrEvent): string | undefined {
	for (const t of event.tags) {
		if (t[0] !== 'client' || typeof t[1] !== 'string') continue;
		const name = t[1].replace(/\s+/g, ' ').trim();
		if (name) return name;
	}
	return undefined;
}

export function emojiTags(event: NostrEvent): CustomEmoji[] {
	return event.tags
		.filter((t) => t[0] === 'emoji' && t[1] && SHORTCODE_RE.test(t[1]) && isSafeUrl(t[2]))
		.map((t) => ({ shortcode: t[1], url: t[2], address: t[3] || undefined }));
}

/** emoji タグのうち、絵文字セットのアドレス（NIP-30 の4つ目の値）があるもの（ショートコード → アドレス） */
export function emojiSetsOf(event: NostrEvent): Record<string, string> {
	return Object.fromEntries(
		emojiTags(event)
			.filter((e) => e.address)
			.map((e) => [e.shortcode, e.address as string])
	);
}

/** リアクション（kind:7）がカスタム絵文字（:shortcode:）なら、その絵文字（NIP-30。画像の URL と絵文字セットのアドレス） */
export function reactionEmoji(event: NostrEvent): CustomEmoji | undefined {
	const m = /^:([a-zA-Z0-9_-]+):$/.exec(event.content);
	return m ? emojiTags(event).find((t) => t.shortcode === m[1]) : undefined;
}

/** リアクション（kind:7）がカスタム絵文字（:shortcode:）なら、その画像の URL（NIP-30） */
export function reactionEmojiUrl(event: NostrEvent): string | undefined {
	return reactionEmoji(event)?.url;
}

/** NIP-25：対象イベントは最後の e タグ */
export function reactionTarget(event: NostrEvent): string | undefined {
	const es = event.tags.filter((t) => t[0] === 'e' && t[1]);
	return es.at(-1)?.[1];
}

/** NIP-10：返信先（reply マーカー、なければ root、マーカーなしは最後の e） */
export function replyInfo(event: NostrEvent): { root?: string; reply?: string } {
	const es = event.tags.filter((t) => t[0] === 'e' && t[1]);
	if (es.length === 0) return {};
	const marked = es.filter((t) => t[3] === 'root' || t[3] === 'reply');
	if (marked.length > 0) {
		const root = marked.find((t) => t[3] === 'root')?.[1];
		const reply = marked.find((t) => t[3] === 'reply')?.[1] ?? root;
		return { root, reply };
	}
	// 非推奨の位置による e タグ（mention マーカー付きは除く）
	const positional = es.filter((t) => !t[3]);
	if (positional.length === 0) return {};
	return { root: positional[0][1], reply: positional.at(-1)![1] };
}

/**
 * NIP-10：返信先の投稿の作者。返信先（replyInfo の reply）を指す e タグの5番目の値。
 * p タグを付けずに、ここにだけ作者を入れて返信するクライアントがある
 */
export function replyAuthorHint(event: NostrEvent): string | undefined {
	const { reply } = replyInfo(event);
	if (!reply) return undefined;
	return event.tags.find((t) => t[0] === 'e' && t[1] === reply && HEX64_RE.test(t[4] ?? ''))?.[4];
}

/** 本文中の @ 宛先として表示する p タグ */
export function mentionedPubkeys(event: NostrEvent): string[] {
	return [...new Set(tagValues(event, 'p'))];
}

/** NIP-01 のアドレス指定イベント（kind 30000〜39999） */
export function isAddressable(event: { kind: number }): boolean {
	return event.kind >= 30000 && event.kind < 40000;
}

/** d タグで区別する種類（kind:30000〜39999）。それ以外の置き換え型（kind:0・3・10000〜19999）は作った人ごとに1つ */
export function isAddressableKind(kind: number): boolean {
	return kind >= 30000 && kind < 40000;
}

/** kind:pubkey:d。普通の置き換え型は d タグがあっても無視して空にする（NIP-01） */
export function addressOf(event: NostrEvent): string {
	return `${event.kind}:${event.pubkey}:${isAddressableKind(event.kind) ? dTag(event) : ''}`;
}

export function eventTitle(event: NostrEvent): string {
	return firstTag(event, 'title')?.[1] || dTag(event) || t.common.unnamed;
}

/** NIP-22 コメント（kind:1111）の参照先。大文字＝スレッドの元（root）、小文字＝直接の返信先（parent） */
export interface CommentInfo {
	rootId?: string;
	rootAddress?: string;
	/** I タグ（URL・ハッシュタグなど外部の識別子） */
	rootExternal?: string;
	rootKind?: string;
	rootPubkey?: string;
	parentId?: string;
	parentAddress?: string;
	parentExternal?: string;
	parentKind?: string;
	parentPubkey?: string;
}

export function commentInfo(event: NostrEvent): CommentInfo {
	const get = (name: string) => event.tags.find((t) => t[0] === name && t[1]);
	const E = get('E');
	const e = get('e');
	return {
		rootId: E?.[1],
		rootAddress: get('A')?.[1],
		rootExternal: get('I')?.[1],
		rootKind: get('K')?.[1],
		rootPubkey: get('P')?.[1] ?? E?.[3],
		parentId: e?.[1],
		parentAddress: get('a')?.[1],
		parentExternal: get('i')?.[1],
		parentKind: get('k')?.[1],
		parentPubkey: get('p')?.[1] ?? e?.[3]
	};
}

const HEX64_RE = /^[0-9a-f]{64}$/;

/**
 * NIP-28 のチャンネルへの書き込み（kind:42）が属するチャンネル（kind:40 の ID）。
 * root マーカーの e タグ。マーカーのない古い形式なら最初の e タグ。
 */
export function channelRef(event: NostrEvent): { id: string; relay?: string } | undefined {
	if (event.kind !== 42) return undefined;
	const es = event.tags.filter((t) => t[0] === 'e' && t[1] && HEX64_RE.test(t[1]));
	const root = es.find((t) => t[3] === 'root') ?? es.find((t) => !t[3]);
	if (!root) return undefined;
	const relay = root[2] && /^wss?:\/\//i.test(root[2]) ? root[2] : undefined;
	return { id: root[1], relay };
}
