// 投稿欄のハッシュタグの固定と「最近使ったハッシュタグ」（2026-12-09、テレビ実況用）。端末ごと（localStorage）に覚える。
// 固定したタグは外すまで、投稿するたびに本文の最後へ付く（返信には付けない。引用・チャンネルへの投稿には付く）
import { hashtagsOf, normalizeHashtag, type HashtagCandidate } from '../nostr/compose';
import { trendingHashtags } from '../nostr/hashtagTrend';
import { loadJson, saveJson } from './storage';

const KEY = 'okra.hashtags.v1';

/** 固定できる数（番組名＋局名など） */
export const PIN_MAX = 3;
/** 覚えておく「最近使った」の数 */
export const RECENT_HASHTAG_MAX = 20;

function cleanList(value: unknown, max: number): string[] {
	if (!Array.isArray(value)) return [];
	const out: string[] = [];
	const seen = new Set<string>();
	for (const v of value) {
		const tag = typeof v === 'string' ? normalizeHashtag(v) : null;
		if (!tag || seen.has(tag.toLowerCase())) continue;
		seen.add(tag.toLowerCase());
		out.push(tag);
		if (out.length >= max) break;
	}
	return out;
}

const saved = typeof localStorage === 'undefined' ? { pinned: [], recent: [] } : loadJson<{ pinned: unknown; recent: unknown }>(KEY, { pinned: [], recent: [] });

export const hashtagState = $state<{ pinned: string[]; recent: string[] }>({
	pinned: cleanList(saved.pinned, PIN_MAX),
	recent: cleanList(saved.recent, RECENT_HASHTAG_MAX)
});

function save() {
	saveJson(KEY, $state.snapshot(hashtagState));
}

export type PinResult = 'pinned' | 'already' | 'full' | 'invalid';

/** タグを固定する */
export function pinHashtag(input: string): PinResult {
	const tag = normalizeHashtag(input);
	if (!tag) return 'invalid';
	if (hashtagState.pinned.some((p) => p.toLowerCase() === tag.toLowerCase())) return 'already';
	if (hashtagState.pinned.length >= PIN_MAX) return 'full';
	hashtagState.pinned.push(tag);
	save();
	return 'pinned';
}

/** 固定を外す */
export function unpinHashtag(tag: string): void {
	hashtagState.pinned = hashtagState.pinned.filter((p) => p !== tag);
	save();
}

/** 投稿した本文のハッシュタグを「最近使った」の先頭に入れる */
export function rememberHashtags(text: string): void {
	const used = hashtagsOf(text)
		.map((t) => normalizeHashtag(t))
		.filter((t): t is string => !!t);
	if (used.length === 0) return;
	const lower = new Set(used.map((t) => t.toLowerCase()));
	hashtagState.recent = [...used, ...hashtagState.recent.filter((t) => !lower.has(t.toLowerCase()))].slice(0, RECENT_HASHTAG_MAX);
	save();
}

/** 候補の並び：最近使ったもの → TL で直近に多いもの（件数つき）。同じものは1つ */
export function hashtagCandidates(): HashtagCandidate[] {
	const out: HashtagCandidate[] = [];
	const seen = new Set<string>();
	const trend = trendingHashtags();
	const counts = new Map(trend.map((c) => [c.tag, c.count]));
	for (const tag of hashtagState.recent) {
		const lower = tag.toLowerCase();
		if (seen.has(lower)) continue;
		seen.add(lower);
		out.push({ tag, count: counts.get(lower) });
	}
	for (const c of trend) {
		if (seen.has(c.tag)) continue;
		seen.add(c.tag);
		out.push(c);
	}
	return out;
}
