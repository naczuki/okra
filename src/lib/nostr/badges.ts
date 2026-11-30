// バッジ（NIP-58）の、状態を持たない関数。
// バッジの定義（kind:30009）・贈られたバッジ（kind:8）・プロフィールに出すバッジ（kind:10008。古い形は kind:30008 の d=profile_badges）
// https://github.com/nostr-protocol/nips/blob/master/58.md
import { isSafeUrl } from './tags';
import type { NostrEvent } from './types';

export const BADGE_DEFINITION_KIND = 30009;
export const BADGE_AWARD_KIND = 8;
export const PROFILE_BADGES_KIND = 10008;
/** 前の版の NIP-58 のプロフィールバッジ（kind:30008 で d が profile_badges）。kind:10008 と同じものとして読む */
export const OLD_PROFILE_BADGES_KIND = 30008;
export const OLD_PROFILE_BADGES_D = 'profile_badges';

const HEX64 = /^[0-9a-f]{64}$/;

/** プロフィールに出すバッジの1つ（a＝定義のアドレス、e＝贈られたバッジの ID） */
export interface BadgeRef {
	a: string;
	e: string;
	/** 贈られたバッジ（kind:8）があるリレーのヒント */
	relay?: string;
}

/** バッジの定義のアドレス（30009:<作った人>:<d>）を読む。形の違うものは undefined */
export function parseBadgeAddress(a: string | undefined): { pubkey: string; d: string } | undefined {
	if (!a) return undefined;
	const m = /^30009:([0-9a-f]{64}):(.+)$/s.exec(a);
	return m ? { pubkey: m[1], d: m[2] } : undefined;
}

/** kind:10008（か古い kind:30008 の profile_badges）か */
export function isProfileBadges(event: NostrEvent): boolean {
	if (event.kind === PROFILE_BADGES_KIND) return true;
	return (
		event.kind === OLD_PROFILE_BADGES_KIND &&
		event.tags.some((t) => t[0] === 'd' && t[1] === OLD_PROFILE_BADGES_D)
	);
}

/** kind:10008 と古い kind:30008 のうち、一番新しいもの（NIP-58：どちらも同じものとして扱う） */
export function newestProfileBadges(events: (NostrEvent | undefined)[]): NostrEvent | undefined {
	let best: NostrEvent | undefined;
	for (const e of events) {
		if (!e || !isProfileBadges(e)) continue;
		// 同じ時刻なら新しい形（kind:10008）を使う
		if (!best || e.created_at > best.created_at || (e.created_at === best.created_at && e.kind === PROFILE_BADGES_KIND))
			best = e;
	}
	return best;
}

/**
 * プロフィールに出すバッジ（並びのまま）。続けて並んだ a タグ（kind:30009）と e タグの組だけを読み、
 * 組になっていないもの（バッジセットの a タグなど）は飛ばす（NIP-58）。同じ贈られたバッジは最初の1つ
 */
export function profileBadgeRefs(event: NostrEvent | undefined): BadgeRef[] {
	if (!event) return [];
	const out: BadgeRef[] = [];
	const seen = new Set<string>();
	const tags = event.tags;
	for (let i = 0; i < tags.length - 1; i++) {
		const a = tags[i];
		const e = tags[i + 1];
		if (a[0] !== 'a' || !parseBadgeAddress(a[1])) continue;
		if (e[0] !== 'e' || !HEX64.test(e[1] ?? '')) continue;
		i++;
		if (seen.has(e[1])) continue;
		seen.add(e[1]);
		out.push({ a: a[1], e: e[1], ...(e[2]?.startsWith('wss://') ? { relay: e[2] } : {}) });
	}
	return out;
}

/** 贈られたバッジ（kind:8）の定義のアドレス。作った人と贈った人が同じものだけ（ほかの人の定義を勝手に贈れないように） */
export function awardAddress(award: NostrEvent): string | undefined {
	if (award.kind !== BADGE_AWARD_KIND) return undefined;
	const a = award.tags.find((t) => t[0] === 'a')?.[1];
	return parseBadgeAddress(a)?.pubkey === award.pubkey ? a : undefined;
}

/** 贈られたバッジが、その人（owner）への、その定義（a）のものか */
export function awardMatches(award: NostrEvent, a: string, owner: string): boolean {
	return awardAddress(award) === a && award.tags.some((t) => t[0] === 'p' && t[1] === owner);
}

/** バッジの定義から、画面に出すもの */
export interface BadgeInfo {
	name: string;
	description?: string;
	/** 大きい画像（タップしたとき） */
	image?: string;
	/** 小さく並べるときの画像（無ければ image） */
	thumb?: string;
}

/** 「幅x高さ」の大きい方の辺（読めなければ undefined） */
function sizeOf(dim: string | undefined): number | undefined {
	const m = /^(\d+)x(\d+)$/.exec(dim ?? '');
	return m ? Math.max(Number(m[1]), Number(m[2])) : undefined;
}

/**
 * 定義（kind:30009）を読む。name が無ければ d を名前にする。
 * 並べるときの画像は、thumb のうち 256px に一番近いもの（大きさの書いていないものは最後の候補）
 */
export function badgeInfo(def: NostrEvent): BadgeInfo {
	const tag = (n: string) => def.tags.find((t) => t[0] === n);
	const d = tag('d')?.[1] ?? '';
	const name = tag('name')?.[1]?.trim() || d;
	const description = tag('description')?.[1]?.trim() || undefined;
	const image = isSafeUrl(tag('image')?.[1]?.trim()) ? tag('image')![1].trim() : undefined;
	const thumbs = def.tags
		.filter((t) => t[0] === 'thumb' && isSafeUrl(t[1]?.trim()))
		.map((t) => ({ url: t[1].trim(), size: sizeOf(t[2]) }));
	thumbs.sort((x, y) => {
		if (x.size === undefined) return 1;
		if (y.size === undefined) return -1;
		return Math.abs(x.size - 256) - Math.abs(y.size - 256);
	});
	return { name, description, image, thumb: thumbs[0]?.url ?? image };
}

// ---- 自分のプロフィールバッジ（kind:10008）の書き換え。ほかのタグはそのまま残す ----

/** 組（a・e）の位置（a タグの添え字） */
function pairIndexes(tags: string[][]): number[] {
	const out: number[] = [];
	for (let i = 0; i < tags.length - 1; i++) {
		if (tags[i][0] === 'a' && parseBadgeAddress(tags[i][1]) && tags[i + 1][0] === 'e' && HEX64.test(tags[i + 1][1] ?? '')) {
			out.push(i);
			i++;
		}
	}
	return out;
}

/** プロフィールに出す（末尾に足す。もう出していれば変えない） */
export function showBadge(tags: string[][], ref: BadgeRef): { tags: string[][]; changed: boolean } {
	if (pairIndexes(tags).some((i) => tags[i + 1][1] === ref.e)) return { tags, changed: false };
	return { tags: [...tags, ['a', ref.a], ref.relay ? ['e', ref.e, ref.relay] : ['e', ref.e]], changed: true };
}

/** プロフィールから外す（その贈られたバッジの組を全部外す） */
export function hideBadge(tags: string[][], e: string): { tags: string[][]; changed: boolean } {
	const drop = new Set<number>();
	for (const i of pairIndexes(tags)) {
		if (tags[i + 1][1] === e) {
			drop.add(i);
			drop.add(i + 1);
		}
	}
	return { tags: tags.filter((_, i) => !drop.has(i)), changed: drop.size > 0 };
}

/** 並びを1つ前（-1）・後ろ（1）にずらす。端なら変えない */
export function moveBadge(tags: string[][], e: string, dir: -1 | 1): { tags: string[][]; changed: boolean } {
	const pairs = pairIndexes(tags);
	const at = pairs.findIndex((i) => tags[i + 1][1] === e);
	const to = at + dir;
	if (at < 0 || to < 0 || to >= pairs.length) return { tags, changed: false };
	const next = tags.map((t) => [...t]);
	const [x, y] = [pairs[at], pairs[to]];
	[next[x], next[y]] = [next[y], next[x]];
	[next[x + 1], next[y + 1]] = [next[y + 1], next[x + 1]];
	return { tags: next, changed: true };
}

/** 古い kind:30008 を元に kind:10008 を作るときのタグ（d タグを外す） */
export function migrateTags(base: NostrEvent | undefined): string[][] {
	if (!base) return [];
	const tags = base.tags.map((t) => [...t]);
	return base.kind === OLD_PROFILE_BADGES_KIND ? tags.filter((t) => t[0] !== 'd') : tags;
}
