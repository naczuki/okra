import { awardAddress } from './badges';
import { decodePointer } from './nip19';
import { commentInfo, reactionTarget, replyInfo, tagValues } from './tags';
import type { NostrEvent } from './types';
import { t } from '../i18n';

export type NotificationType = 'reaction' | 'reply' | 'mention' | 'repost' | 'quote' | 'zap' | 'badge' | 'vote';

export interface NotificationInfo {
	type: NotificationType;
	/** 通知を起こした人（ザップは送り主） */
	actor: string;
	/** 対象になった自分のイベント */
	targetId?: string;
	/**
	 * 対象のイベントがあるリレー（通知のタグや nevent に書かれたリレーヒント。wss:// のもの）。
	 * 書かれていなければ undefined
	 */
	targetRelays?: string[];
	/** ザップ額（sats） */
	sats?: number;
	/** ザップのコメント */
	comment?: string;
}

/** ホームTLに混ぜる通知の、設定で選ぶまとまり。リプライとメンションは1つ、バッジと投票の回答は「その他」 */
export type HomeNotificationGroup = 'reaction' | 'reply' | 'repost' | 'quote' | 'zap' | 'other';

export const HOME_NOTIFICATION_GROUPS: HomeNotificationGroup[] = ['reaction', 'reply', 'repost', 'quote', 'zap', 'other'];

export function homeNotificationGroup(type: NotificationType): HomeNotificationGroup {
	switch (type) {
		case 'mention':
			return 'reply';
		case 'badge':
		case 'vote':
			return 'other';
		default:
			return type;
	}
}

/** 通知タブ・ホームTLに出す通知の種類（8 はバッジ。NIP-58） */
export const NOTIFICATION_KINDS = [1, 6, 7, 8, 16, 42, 1111, 9735];

export function quotedIds(event: NostrEvent): string[] {
	const ids = new Set(tagValues(event, 'q').filter((v) => /^[0-9a-f]{64}$/.test(v)));
	for (const m of event.content.matchAll(/nostr:(note1|nevent1)[02-9ac-hj-np-z]+/g)) {
		const p = decodePointer(m[0]);
		if (p?.type === 'event') ids.add(p.id);
	}
	return [...ids];
}

/** bolt11 の金額部分（例：lnbc10u → 1000 sats） */
export function bolt11Sats(invoice: string): number | undefined {
	const m = /^ln(?:bc|tb|bcrt|tbs)(\d+)([munp]?)1/i.exec(invoice);
	if (!m) return undefined;
	const n = Number(m[1]);
	const mult: Record<string, number> = { '': 1e8, m: 1e5, u: 100, n: 0.1, p: 0.0001 };
	const sats = n * mult[m[2].toLowerCase()];
	return Number.isFinite(sats) ? Math.floor(sats) : undefined;
}

function parseZap(event: NostrEvent): NotificationInfo {
	const desc = event.tags.find((t) => t[0] === 'description')?.[1];
	let request: NostrEvent | undefined;
	try {
		request = desc ? (JSON.parse(desc) as NostrEvent) : undefined;
	} catch {
		request = undefined;
	}
	const amountTag = request?.tags?.find((t) => t[0] === 'amount')?.[1];
	const bolt11 = event.tags.find((t) => t[0] === 'bolt11')?.[1];
	const sats = amountTag ? Math.floor(Number(amountTag) / 1000) : bolt11 ? bolt11Sats(bolt11) : undefined;
	const sender = event.tags.find((t) => t[0] === 'P')?.[1] ?? request?.pubkey ?? event.pubkey;
	return {
		type: 'zap',
		actor: sender,
		targetId: event.tags.find((t) => t[0] === 'e')?.[1],
		sats,
		comment: request?.content || undefined
	};
}

/**
 * 通知のイベントに書かれた、id のイベントのリレーヒント（e・E・q タグの3つ目の値と、本文の nevent のリレー）。
 * リアクションした人のクライアントなどが、対象を受け取ったリレーを書いてくれている（大抵は自分の書き込みリレー）
 */
export function targetRelayHints(event: NostrEvent, id: string): string[] {
	const hints = event.tags
		.filter((t) => (t[0] === 'e' || t[0] === 'E' || t[0] === 'q') && t[1] === id && t[2])
		.map((t) => t[2]);
	for (const m of event.content.matchAll(/nostr:nevent1[02-9ac-hj-np-z]+/g)) {
		const p = decodePointer(m[0]);
		if (p?.type === 'event' && p.id === id) hints.push(...p.relays);
	}
	return [...new Set(hints.filter((r) => r.startsWith('wss://')))];
}

/** 自分宛てのイベントを通知の種類に分ける。自分の投稿は undefined */
export function classify(event: NostrEvent, me: string): NotificationInfo | undefined {
	const info = classifyKind(event, me);
	if (info?.targetId) {
		const relays = targetRelayHints(event, info.targetId);
		if (relays.length > 0) info.targetRelays = relays;
	}
	return info;
}

function classifyKind(event: NostrEvent, me: string): NotificationInfo | undefined {
	if (event.kind === 9735) {
		const info = parseZap(event);
		return info.actor === me ? undefined : info;
	}
	if (event.pubkey === me) return undefined;
	switch (event.kind) {
		case 8:
			// バッジ（NIP-58）：定義を作った人が贈ったもので、自分宛てのものだけ
			return awardAddress(event) && event.tags.some((t) => t[0] === 'p' && t[1] === me)
				? { type: 'badge', actor: event.pubkey }
				: undefined;
		case 1018: {
			// 投票（NIP-88）の回答。通知のタイムラインは自分の投票の ID で取っている
			const target = event.tags.find((t) => t[0] === 'e' && t[1])?.[1];
			return target ? { type: 'vote', actor: event.pubkey, targetId: target } : undefined;
		}
		case 7:
			return { type: 'reaction', actor: event.pubkey, targetId: reactionTarget(event) };
		case 6:
		case 16:
			return {
				type: 'repost',
				actor: event.pubkey,
				targetId: event.tags.find((t) => t[0] === 'e')?.[1]
			};
		case 1111: {
			// NIP-22 コメント：直接の返信先（小文字）か、スレッドの元（大文字）の作者が自分ならリプライ
			const c = commentInfo(event);
			if (c.parentPubkey === me || c.rootPubkey === me) {
				return {
					type: 'reply',
					actor: event.pubkey,
					targetId: c.parentPubkey === me ? c.parentId : (c.rootId ?? c.parentId)
				};
			}
			if (quotedIds(event).length > 0) {
				return { type: 'quote', actor: event.pubkey, targetId: quotedIds(event)[0] };
			}
			return { type: 'mention', actor: event.pubkey };
		}
		case 1:
		case 42: {
			const quotes = quotedIds(event);
			const reply = replyInfo(event).reply;
			if (event.kind === 1 && reply) return { type: 'reply', actor: event.pubkey, targetId: reply };
			if (quotes.length > 0) return { type: 'quote', actor: event.pubkey, targetId: quotes[0] };
			if (event.kind === 42) {
				// チャンネル内の返信（root 以外の e）
				const r = event.tags.find((t) => t[0] === 'e' && t[3] === 'reply')?.[1];
				if (r) return { type: 'reply', actor: event.pubkey, targetId: r };
			}
			return { type: 'mention', actor: event.pubkey };
		}
	}
	return undefined;
}

export const NOTIFICATION_LABEL: Record<NotificationType, string> = {
	reaction: t.nav.kindReaction,
	reply: t.nav.kindReply,
	mention: t.nav.kindMention,
	repost: t.nav.kindRepost,
	quote: t.nav.kindQuote,
	zap: 'zap',
	badge: t.nav.kindBadge,
	vote: t.nav.kindVote
};

/**
 * 通知を受け取る範囲（設定）。all は全員、fof はフォローのフォローまで、follows はフォローしているユーザーだけ。
 * 範囲の外のユーザーからの通知は、通知タブにもホームTLにも出さない（スパム対策。nostter と同じ考え方）
 */
export type NotificationScope = 'all' | 'fof' | 'follows';

export const NOTIFICATION_SCOPES: NotificationScope[] = ['all', 'fof', 'follows'];

/**
 * 通知を起こした人が範囲に入るか。follows は自分がフォローしているユーザー、fof はその人たちがフォローしているユーザー。
 * zapAlways なら zap は範囲の外からでも出す
 */
export function inNotificationScope(
	info: NotificationInfo,
	scope: NotificationScope,
	follows: ReadonlySet<string>,
	fof: ReadonlySet<string>,
	zapAlways: boolean
): boolean {
	if (scope === 'all') return true;
	if (zapAlways && info.type === 'zap') return true;
	if (follows.has(info.actor)) return true;
	return scope === 'fof' && fof.has(info.actor);
}

/** 通知タブの絞り込み。リプライとメンションは1つにまとめる（「reply」で両方を出す）。バッジと投票の回答は「すべて」だけに出す */
export type NotificationFilter = 'all' | Exclude<NotificationType, 'mention' | 'badge' | 'vote'>;

export const NOTIFICATION_FILTERS: NotificationFilter[] = ['all', 'reaction', 'reply', 'repost', 'quote', 'zap'];

/** 絞り込みの読み上げ用の名前（画面には「すべて」以外アイコンだけを出す） */
export const NOTIFICATION_FILTER_LABEL: Record<NotificationFilter, string> = {
	all: t.nav.filterAll,
	reaction: t.nav.kindReaction,
	reply: t.nav.filterReply,
	repost: t.nav.kindRepost,
	quote: t.nav.kindQuote,
	zap: 'zap'
};

/** 通知の種類が絞り込みに入るか */
export function matchesFilter(type: NotificationType, filter: NotificationFilter): boolean {
	if (filter === 'all') return true;
	if (filter === 'reply') return type === 'reply' || type === 'mention';
	return type === filter;
}
