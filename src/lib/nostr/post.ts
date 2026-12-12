import * as nip19 from 'nostr-tools/nip19';
import { replyInfo } from './tags';
import type { EventParams, NostrEvent } from './types';
import { t } from '../i18n';

/**
 * 投稿画面が作る投稿の材料（compose.ts の composeOutput）。形は、前に使っていた eHagaki（Host-owned Composer Lite）の
 * `submit(output)` の output と同じ。tags にはハッシュタグ・CW・カスタム絵文字・imeta だけが入り、e/p/q/a/k/client は入らない。
 * 返信・引用・チャンネルは context に ID・リレーヒント・作者だけで入る（相手の kind は入らない）
 */
export interface PostRef {
	readonly eventId: string;
	readonly relayHints: readonly string[];
	readonly authorPubkey?: string;
	/** アドレス指定のイベント（記事・絵文字セットなど）を naddr で引用するとき。あれば eventId は使わない */
	readonly address?: Address;
}

/** アドレス指定のイベントの場所（kind:公開鍵:d） */
export interface Address {
	readonly kind: number;
	readonly pubkey: string;
	readonly identifier: string;
}

/** q タグ・a タグに書く形（kind:公開鍵:d） */
export const addressString = (a: Address) => `${a.kind}:${a.pubkey}:${a.identifier}`;

export interface ChannelPostRef {
	readonly eventId: string;
	readonly relayHints: readonly string[];
	readonly channelRelays?: readonly string[];
}

export interface ComposerOutput {
	readonly content: string;
	readonly tags: readonly (readonly string[])[];
	readonly context: {
		readonly reply: PostRef | null;
		readonly quotes: readonly PostRef[];
		readonly channel: ChannelPostRef | null;
	};
}

export class PostBuildError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'PostBuildError';
	}
}

/** 参照を表すタグ（ここで決める）。投稿の材料のタグにあっても使わない */
const STRUCTURAL = new Set(['e', 'p', 'q', 'a', 'k', 'E', 'P', 'A', 'K', 'I', 'i', 'client']);
const HEX64 = /^[0-9a-f]{64}$/;
const INLINE_REF = /nostr:(nevent1[a-z0-9]+|note1[a-z0-9]+|naddr1[a-z0-9]+)/gi;

/**
 * 本文中の nostr:nevent1… / nostr:note1… / nostr:naddr1… を引用（q タグ）にする。
 * naddr の id は kind:公開鍵:d（NIP-18 の q タグはアドレスも書ける。作者は「ふつうのイベントなら」なので付けない）
 */
function inlineQuotes(content: string): { id: string; relay: string; author?: string }[] {
	const out: { id: string; relay: string; author?: string }[] = [];
	for (const m of content.matchAll(INLINE_REF)) {
		try {
			const decoded = nip19.decode(m[1].toLowerCase());
			if (decoded.type === 'note') out.push({ id: decoded.data, relay: '' });
			else if (decoded.type === 'nevent') {
				out.push({ id: decoded.data.id, relay: decoded.data.relays?.[0] ?? '', author: decoded.data.author });
			} else if (decoded.type === 'naddr') {
				out.push({ id: addressString(decoded.data), relay: decoded.data.relays?.[0] ?? '' });
			}
		} catch {
			continue;
		}
	}
	return out;
}

const INLINE_PROFILE = /nostr:(npub1[a-z0-9]+|nprofile1[a-z0-9]+)/gi;

/** 本文中の nostr:npub1… / nostr:nprofile1…（NIP-27 のメンション）の公開鍵 */
function inlineMentions(content: string): string[] {
	const out: string[] = [];
	for (const m of content.matchAll(INLINE_PROFILE)) {
		try {
			const decoded = nip19.decode(m[1].toLowerCase());
			if (decoded.type === 'npub') out.push(decoded.data);
			else if (decoded.type === 'nprofile') out.push(decoded.data.pubkey);
		} catch {
			continue;
		}
	}
	return out;
}

export function quoteUri(q: PostRef): string {
	if (q.address) {
		return `nostr:${nip19.naddrEncode({
			...q.address,
			relays: q.relayHints.length > 0 ? q.relayHints.slice(0, 3) : undefined
		})}`;
	}
	return `nostr:${nip19.neventEncode({
		id: q.eventId,
		relays: q.relayHints.length > 0 ? q.relayHints.slice(0, 3) : undefined,
		author: q.authorPubkey || undefined
	})}`;
}

/** 引用の q タグに書く値（イベント ID か、アドレス kind:公開鍵:d） */
const quoteId = (q: PostRef) => (q.address ? addressString(q.address) : q.eventId);

/** NIP-10：返信先のスレッドの最初の投稿（返信先そのものが最初なら undefined） */
function threadRoot(target: NostrEvent): { id: string; relay: string; pubkey?: string } | undefined {
	const { root } = replyInfo(target);
	if (!root || root === target.id) return undefined;
	const tag = target.tags.find((t) => t[0] === 'e' && t[1] === root);
	const pubkey = tag?.[4] && HEX64.test(tag[4]) ? tag[4] : undefined;
	return { id: root, relay: tag?.[2] ?? '', pubkey };
}

/** NIP-22：リアクション（kind:7）かコメント（kind:1111）への返信のタグ。作れなければ undefined */
function commentReplyTags(target: NostrEvent, hint: string): string[][] | undefined {
	// リアクション（kind:7）・投票（kind:1068。NIP-88）へのコメントは、それ自体をスレッドの元にする
	if (target.kind === 7 || target.kind === 1068) {
		const k = String(target.kind);
		return [
			['E', target.id, hint, target.pubkey],
			['K', k],
			['P', target.pubkey],
			['e', target.id, hint, target.pubkey],
			['k', k],
			['p', target.pubkey]
		];
	}
	if (target.kind !== 1111) return undefined;
	// スレッドの元（大文字のタグ）はそのまま引き継ぐ
	const rootTags = target.tags.filter((t) => (t[0] === 'E' || t[0] === 'A' || t[0] === 'I') && t[1]);
	const rootKind = target.tags.find((t) => t[0] === 'K' && t[1])?.[1];
	if (rootTags.length === 0 || !rootKind) return undefined;
	const rootPubkey = target.tags.find((t) => t[0] === 'P' && t[1])?.[1];
	return [
		...rootTags.map((t) => [...t]),
		['K', rootKind],
		...(rootPubkey ? [['P', rootPubkey]] : []),
		['e', target.id, hint, target.pubkey],
		['k', '1111'],
		['p', target.pubkey]
	];
}

/**
 * eHagaki の出力から、送るイベント（kind・本文・タグ）を作る。
 * それまでの eHagaki（Full）の作り方と既定の設定に合わせる：
 * - チャンネルは kind:42（チャンネルの root の e タグを先頭に）、返信先が kind:1 なら kind:1（NIP-10 のマーカー付き e タグ）、
 *   リアクション（kind:7）・コメント（kind:1111）への返信は NIP-22 の kind:1111。それ以外の kind には返信しない
 * - 返信の p タグは返信先の作者だけ（eHagaki の「リプライ通知」の既定＝返信先だけに通知）
 * - 引用は q タグ。引用元の作者の p タグは付けない（eHagaki の「引用通知」の既定＝オフ）。本文に無い引用は末尾に nostr:nevent… を足す
 * - 本文中の nostr:nevent… / nostr:note… / nostr:naddr… も q タグにする（naddr はアドレス kind:公開鍵:d）
 * - 本文中の nostr:npub… / nostr:nprofile…（メンション）は p タグにする
 * client タグはここでは付けない（設定を見て呼ぶ側が足す）
 */
export function buildPost(output: ComposerOutput, opts: { replyTarget?: NostrEvent } = {}): EventParams {
	const { reply, quotes, channel } = output.context;

	// 本文に無い引用は、末尾に nostr:nevent… を足す
	let content = output.content;
	const inContent = new Set(inlineQuotes(content).map((q) => q.id));
	const missing = quotes.filter((q) => !inContent.has(quoteId(q))).map(quoteUri);
	if (missing.length > 0) content = `${content.trimEnd()}\n${missing.join('\n')}`.trim();
	if (!content.trim()) throw new PostBuildError(t.composer.errorEmpty);

	const target = opts.replyTarget;
	let kind = 1;
	if (channel) kind = 42;
	else if (reply) {
		if (!target || target.id !== reply.eventId) throw new PostBuildError(t.composer.errorReplyNotFound);
		if (reply.authorPubkey && target.pubkey !== reply.authorPubkey) {
			throw new PostBuildError(t.composer.errorReplyNotFound);
		}
		if (target.kind === 1) kind = 1;
		else if (target.kind === 7 || target.kind === 1111 || target.kind === 1068) kind = 1111;
		else throw new PostBuildError(t.composer.errorReplyKind(target.kind));
	}

	const tags: string[][] = [];
	const ps = new Set<string>();
	const qs = new Set<string>();
	const addP = (pubkey: string | undefined) => {
		if (!pubkey || ps.has(pubkey)) return;
		ps.add(pubkey);
		tags.push(['p', pubkey]);
	};
	const addQ = (id: string, relay: string, author?: string) => {
		if (qs.has(id)) return;
		qs.add(id);
		tags.push(['q', id, relay, ...(author ? [author] : [])]);
	};

	if (channel) {
		tags.push(['e', channel.eventId, channel.channelRelays?.[0] || channel.relayHints[0] || '', 'root']);
	}
	if (reply) {
		const hint = reply.relayHints[0] || '';
		const author = reply.authorPubkey || target?.pubkey;
		if (channel) {
			tags.push(['e', reply.eventId, hint, 'reply', ...(author ? [author] : [])]);
			addP(author);
		} else if (kind === 1111) {
			const nip22 = commentReplyTags(target!, hint);
			if (!nip22) throw new PostBuildError(t.composer.errorReplyComment);
			for (const t of nip22) {
				if (t[0] === 'p') {
					if (ps.has(t[1])) continue;
					ps.add(t[1]);
				}
				tags.push(t);
			}
			addP(author);
		} else {
			const root = threadRoot(target!);
			if (root) {
				tags.push(['e', root.id, root.relay, 'root', ...(root.pubkey ? [root.pubkey] : [])]);
				tags.push(['e', target!.id, hint, 'reply', ...(author ? [author] : [])]);
			} else {
				tags.push(['e', target!.id, hint, 'root', ...(author ? [author] : [])]);
			}
			addP(author);
		}
	}
	for (const q of quotes) addQ(quoteId(q), q.relayHints[0] || '', q.address ? undefined : q.authorPubkey);
	for (const q of inlineQuotes(content)) addQ(q.id, q.relay, q.author);
	// 本文のメンション（nostr:npub… / nostr:nprofile…）の人に p タグ（NIP-27 の例のとおり。通知が届く）
	for (const pk of inlineMentions(content)) addP(pk);

	for (const t of output.tags) {
		if (t.length === 0 || STRUCTURAL.has(t[0])) continue;
		tags.push(t.map((v) => String(v)));
	}
	return { kind, content, tags };
}

/** 送り先に足すリレー：チャンネルのリレー（kind:40 のヒント） */
export function channelRelaysOf(output: ComposerOutput): string[] {
	const channel = output.context.channel;
	if (!channel) return [];
	return [...new Set([...(channel.channelRelays ?? []), ...channel.relayHints])].filter((r) =>
		r.startsWith('wss://')
	);
}
