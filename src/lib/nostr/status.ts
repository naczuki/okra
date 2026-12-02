// NIP-38 ユーザーステータス（kind:30315）の読み書きに使う、通信しない部分
import { emojiSetsOf, emojiTags, isSafeUrl } from './tags';
import type { CustomEmoji, NostrEvent } from './types';
import { t } from '../i18n';

export const STATUS_KIND = 30315;
/** 表示するステータスの種類（NIP-38 で決まっている2つ） */
export const STATUS_TYPES = ['general', 'music'] as const;
export type StatusType = (typeof STATUS_TYPES)[number];

/** ステータスに付いているリンク（r / p / e / a タグ） */
export type StatusLink =
	| { type: 'url'; url: string }
	| { type: 'profile'; pubkey: string }
	| { type: 'event'; id: string; relays: string[] }
	| { type: 'address'; address: string; relays: string[] };

export interface UserStatus {
	type: StatusType;
	content: string;
	/** NIP-40 の expiration（秒）。無ければ期限なし */
	expiration?: number;
	link?: StatusLink;
	emojis: Record<string, string>;
	/** ショートコード → 絵文字セット（kind:30030）のアドレス（NIP-30 の4つ目の値があるものだけ） */
	emojiSets?: Record<string, string>;
	created_at: number;
}

const HEX64 = /^[0-9a-f]{64}$/;
const relayOf = (v: string | undefined) => (v && /^wss?:\/\//i.test(v) ? [v] : []);

export function statusType(event: NostrEvent): StatusType | undefined {
	const d = event.tags.find((t) => t[0] === 'd')?.[1];
	return STATUS_TYPES.find((t) => t === d);
}

/** NIP-40 の expiration タグ（秒）。読めなければ undefined */
export function expirationOf(event: NostrEvent): number | undefined {
	const v = event.tags.find((t) => t[0] === 'expiration')?.[1];
	if (!v || !/^\d+$/.test(v)) return undefined;
	return Number(v);
}

/** r（URL）→ e（投稿）→ a（記事など）→ p（プロフィール）の順に、最初に見つかったものをリンクにする */
export function statusLink(event: NostrEvent): StatusLink | undefined {
	const get = (name: string) => event.tags.find((t) => t[0] === name && t[1]);
	const r = get('r');
	if (r && isSafeUrl(r[1])) return { type: 'url', url: r[1] };
	const e = get('e');
	if (e && HEX64.test(e[1])) return { type: 'event', id: e[1], relays: relayOf(e[2]) };
	const a = get('a');
	if (a && /^\d+:[0-9a-f]{64}:/.test(a[1])) return { type: 'address', address: a[1], relays: relayOf(a[2]) };
	const p = get('p');
	if (p && HEX64.test(p[1])) return { type: 'profile', pubkey: p[1] };
	return undefined;
}

export function parseStatus(event: NostrEvent): UserStatus | undefined {
	if (event.kind !== STATUS_KIND) return undefined;
	const type = statusType(event);
	if (!type) return undefined;
	return {
		type,
		content: event.content,
		expiration: expirationOf(event),
		link: statusLink(event),
		emojis: Object.fromEntries(emojiTags(event).map((e) => [e.shortcode, e.url])),
		emojiSets: emojiSetsOf(event),
		created_at: event.created_at
	};
}

/**
 * 表示してよいステータスか。
 * content が空なら「消した」（NIP-38）、期限（NIP-40）を過ぎたものも出さない
 */
export function isActiveStatus(status: UserStatus | undefined, now: number): status is UserStatus {
	if (!status || status.content.trim() === '') return false;
	return status.expiration === undefined || status.expiration > now;
}

/** 本文の :shortcode: のうち、自分のカスタム絵文字にあるものの emoji タグ（NIP-30） */
export function statusEmojiTags(content: string, emojis: CustomEmoji[]): string[][] {
	const tags: string[][] = [];
	const used = new Set<string>();
	for (const m of content.matchAll(/:([a-zA-Z0-9_-]+):/g)) {
		if (used.has(m[1])) continue;
		const emoji = emojis.find((e) => e.shortcode === m[1]);
		if (!emoji) continue;
		used.add(m[1]);
		tags.push(emoji.address ? ['emoji', emoji.shortcode, emoji.url, emoji.address] : ['emoji', emoji.shortcode, emoji.url]);
	}
	return tags;
}

/** 自分のステータス（d = general）のタグ */
export function generalStatusTags(opts: {
	content: string;
	url?: string;
	expiration?: number;
	emojis: CustomEmoji[];
}): string[][] {
	const tags: string[][] = [['d', 'general']];
	if (opts.content.trim() === '') return tags;
	if (opts.url) tags.push(['r', opts.url]);
	tags.push(...statusEmojiTags(opts.content, opts.emojis));
	if (opts.expiration !== undefined) tags.push(['expiration', String(opts.expiration)]);
	return tags;
}

/** 期限の選択肢。「今日の終わり」は端末の時刻での 23:59:59 */
export type StatusExpiry = 'none' | '30m' | '1h' | '4h' | 'today' | '1w';

export const STATUS_EXPIRY_LABEL: Record<StatusExpiry, string> = {
	none: t.status.expiryNone,
	'30m': t.status.expiry30m,
	'1h': t.status.expiry1h,
	'4h': t.status.expiry4h,
	today: t.status.expiryToday,
	'1w': t.status.expiry1w
};

export function expiryTime(choice: StatusExpiry, nowMs: number = Date.now()): number | undefined {
	const now = Math.floor(nowMs / 1000);
	switch (choice) {
		case 'none':
			return undefined;
		case '30m':
			return now + 30 * 60;
		case '1h':
			return now + 3600;
		case '4h':
			return now + 4 * 3600;
		case '1w':
			return now + 7 * 86400;
		case 'today': {
			const d = new Date(nowMs);
			d.setHours(23, 59, 59, 0);
			return Math.floor(d.getTime() / 1000);
		}
	}
}
