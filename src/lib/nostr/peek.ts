// ご新規さんがまず覗ける TL（「いまの日本語 Nostr」）の絞り込み（2026-12-06 にユーザーと決めた）。
//
// 日本語リレーに届いた投稿・リポストのうち、次のものだけを出す:
// - 日本語のユーザー：プロフィールの自己紹介か、その人の投稿に、ひらがな・カタカナの文字がある。
//   投稿ごとではなくユーザーごとに見る（漢字だけ・リンクだけの投稿も出したい）。名前は見ない
//   （名前だけかなで、中国語で書いているユーザーが通ったため）
// - プロフィール（kind:0）があるユーザー（届くまでは出さない。bot が一瞬見えないように）
// - bot フラグ（NIP-24 の bot）が無いユーザー。文字列の "true" で入れている bot もいる
// - NIP-48 の proxy タグが無い投稿（RSS・Mastodon などから転送したもの）
// - content-warning（NIP-36）が無い投稿
// - ハッシュタグ（t タグ）が PEEK_MAX_HASHTAGS 個より少ない投稿（12-07 宣伝スパムがタグを20個付けていた。
//   ふだんの日本語 TL では多くて8個：地方ごとに付ける気象情報の bot）
// - 通報（NIP-56 の kind:1984）をしたユーザーが PEEK_REPORT_THRESHOLD 人より少ないユーザー
//   （12-07 かなを書くスパムが通った。yabu.me で20人近くに通報されていた。ふつうのユーザーは多くて2人）。
//   yabu.me は何人分もまとめて聞くと返事の終わり（EOSE）がなかなか来ないので、待つのは少しだけにして、
//   あとから届いた通報でも消す
// リプライ・リポストは出す。同じユーザーの連投も絞らない（エアリプの連投も日本語 TL の味なので）。
// 作者のミュートは当てない（ミュートしている相手が分かってしまうため）
import type { NostrEvent } from './types';

/** 覗く TL を読むリレー（nostter・streets の「のぞく」TL と同じ日本語リレー） */
export const PEEK_RELAYS = ['wss://yabu.me', 'wss://r.kojira.io', 'wss://relay-jp.nostr.wirednet.jp'];

/** 覗く TL に出す種類：投稿とリポスト */
export const PEEK_KINDS = [1, 6];

/**
 * ひらがな、またはカタカナの文字があるか。
 * 「・」（U+30FB）と「ー」（U+30FC）はカタカナの区画にあるが、顔文字や記号にも使われるので数えない
 * （「🍛(・～・)mogmog」だけを流す bot が通ってしまう）。半角カタカナも数える
 */
export function hasKana(text: string | undefined): boolean {
	return !!text && /[ぁ-ゖゝ-ゟァ-ヺヽ-ヿｦ-ﾝ]/.test(text);
}

/** kind:0 の bot（NIP-24）。true のほか、文字列の "true" で入れているものも bot と見る */
export function isBotValue(value: unknown): boolean {
	return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
}

/** リポスト（kind:6）なら中の投稿（content の JSON）。読めなければ undefined */
export function repostInner(event: NostrEvent): NostrEvent | undefined {
	if (event.kind !== 6 || !event.content) return undefined;
	try {
		const inner = JSON.parse(event.content) as NostrEvent;
		return inner && typeof inner === 'object' && Array.isArray(inner.tags) ? inner : undefined;
	} catch {
		return undefined;
	}
}

/** ハッシュタグがこの数以上ある投稿は出さない */
export const PEEK_MAX_HASHTAGS = 10;

/**
 * この人数以上に通報（kind:1984）されているユーザーは出さない。
 * 3人だと、ふつうのユーザーにも冗談や押し間違いの通報で届く（12-07、あるユーザーのフォロー535人で5人）。
 * 5人ならその中は0人で、スパムは20人ほどに通報されているので落とせる
 */
export const PEEK_REPORT_THRESHOLD = 5;

const hashtagCount = (event: Pick<NostrEvent, 'tags'>) => event.tags.filter((t) => t[0] === 't').length;

const hasTag = (event: Pick<NostrEvent, 'tags'>, name: string) => event.tags.some((t) => t[0] === name);

/**
 * プロフィールを見なくても決められる分：種類、proxy タグ、content-warning。
 * リポストは中の投稿の proxy・content-warning も見る（中身の無いリポストと、元の投稿の作者は PeekTimeline で showInnerInPeek を使って見る）
 */
export function acceptPeekEvent(event: NostrEvent): boolean {
	if (!PEEK_KINDS.includes(event.kind)) return false;
	if (!plainEnough(event)) return false;
	const inner = repostInner(event);
	return !inner || plainEnough(inner);
}

/**
 * 中身を content に入れていないリポスト（kind:6）の、元の投稿の場所（e タグの ID・リレーヒント、p タグの作者）。
 * 中身が content にあるリポストや、リポストでないものは undefined
 * （12-07 中身の無いリポストは元の投稿の proxy を見ていなかった。momostr で転送された Mastodon の投稿が出ていた）
 */
export function repostTarget(event: NostrEvent): { id: string; relays: string[]; author?: string } | undefined {
	if (event.kind !== 6 || repostInner(event)) return undefined;
	const e = event.tags.find((t) => t[0] === 'e' && t[1]);
	if (!e) return undefined;
	const author = e[3] || event.tags.find((t) => t[0] === 'p' && t[1])?.[1];
	return { id: e[1], relays: e[2]?.startsWith('wss://') ? [e[2]] : [], author };
}

/** リポストの元の投稿を出してよいか（proxy・content-warning・ハッシュタグの多さ。acceptPeekEvent と同じ） */
export function acceptPeekInner(inner: NostrEvent): boolean {
	return plainEnough(inner);
}

function plainEnough(event: Pick<NostrEvent, 'tags'>): boolean {
	return !hasTag(event, 'proxy') && !hasTag(event, 'content-warning') && hashtagCount(event) < PEEK_MAX_HASHTAGS;
}

/** 通報されたユーザー → 通報した人。addReports で少しずつ足していく */
export type Reporters = Map<string, Set<string>>;

/**
 * 通報（kind:1984）を数えに足し、PEEK_REPORT_THRESHOLD 人以上になったユーザーを返す。
 * 同じ人の何度もの通報は1人と数える。自分で自分を通報したものは数えない
 */
export function addReports(reporters: Reporters, reports: NostrEvent[]): string[] {
	const out: string[] = [];
	for (const r of reports) {
		if (r.kind !== 1984) continue;
		for (const t of r.tags) {
			if (t[0] !== 'p' || !t[1] || t[1] === r.pubkey) continue;
			let set = reporters.get(t[1]);
			if (!set) reporters.set(t[1], (set = new Set()));
			set.add(r.pubkey);
			if (set.size >= PEEK_REPORT_THRESHOLD) out.push(t[1]);
		}
	}
	return out;
}

/** 通報の一覧から、PEEK_REPORT_THRESHOLD 人以上に通報されたユーザー */
export function reportedUsers(reports: NostrEvent[]): Set<string> {
	return new Set(addReports(new Map(), reports));
}

/** そのユーザー自身が書いた文（リポストは中身が他人の文なので数えない） */
function ownText(event: NostrEvent): string {
	return event.kind === 1 ? event.content : '';
}

/** 投稿の中から、かなを書いているユーザー（日本語のユーザー）を集める */
export function kanaWriters(events: NostrEvent[]): Set<string> {
	const out = new Set<string>();
	for (const e of events) if (!out.has(e.pubkey) && hasKana(ownText(e))) out.add(e.pubkey);
	return out;
}

export interface PeekProfile {
	about?: string;
	bot?: boolean;
}

/**
 * 出すかどうか（プロフィールが要る分）。profile が undefined はまだ届いていない（出さない）。
 * writers は kanaWriters の結果
 */
export function showInPeek(event: NostrEvent, profile: PeekProfile | undefined, writers: Set<string>): boolean {
	if (!profile || profile.bot) return false;
	return hasKana(profile.about) || writers.has(event.pubkey);
}

/**
 * リポストの元の投稿を出すか（外側のリポストと同じ条件。12-08 ユーザー指定）：proxy・content-warning・
 * ハッシュタグの多さ、プロフィールがあり bot でない、日本語のユーザー。
 * 日本語かは、元の投稿そのものにかながあるときも数える（TL にその人の投稿が流れていないことが多いので）。
 * 通報の多さは呼ぶ側で見る
 */
export function showInnerInPeek(inner: NostrEvent, profile: PeekProfile | undefined, writers: Set<string>): boolean {
	if (!acceptPeekInner(inner)) return false;
	return showInPeek(inner, profile, writers.has(inner.pubkey) ? writers : kanaWriters([inner]));
}

/**
 * フォローが0人のホームのカードに並べるユーザー：最新の投稿が新しい順（多い順だと活発な常連さんで固まるので）。
 * events は新しい順。count はこの中での投稿の数（表示だけに使う）
 */
export function recentUsers(
	events: NostrEvent[],
	skip: Set<string> = new Set()
): { pubkey: string; latest: number; count: number }[] {
	const byUser = new Map<string, { pubkey: string; latest: number; count: number }>();
	for (const e of events) {
		if (skip.has(e.pubkey)) continue;
		const u = byUser.get(e.pubkey);
		if (u) {
			u.count++;
			u.latest = Math.max(u.latest, e.created_at);
		} else byUser.set(e.pubkey, { pubkey: e.pubkey, latest: e.created_at, count: 1 });
	}
	return [...byUser.values()].sort((a, b) => b.latest - a.latest);
}
