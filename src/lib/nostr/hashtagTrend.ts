import type { NostrEvent } from './types';
import type { HashtagCandidate } from './compose';

/**
 * TL で見かけたハッシュタグ（t タグ）を覚えておき、投稿欄の # の候補に「直近によく見るもの」として出す（2026-12-09、テレビ実況用）。
 * 読み込んだタイムラインに届いた投稿だけを数える（候補のためにリレーへ聞きに行くことはしない）
 */

/** 覚えておく投稿の数（古いものから捨てる） */
const SEEN_MAX = 3000;
/** 「直近」の長さ（秒） */
export const TREND_WINDOW = 60 * 60;

/** 投稿の ID -> [created_at, 小文字のハッシュタグ…] */
const seen = new Map<string, { at: number; tags: string[] }>();

/** タイムラインに届いた投稿のハッシュタグを覚える */
export function noteHashtagsSeen(event: NostrEvent): void {
	if (seen.has(event.id)) return;
	const tags = new Set<string>();
	for (const t of event.tags) {
		if (t[0] !== 't' || typeof t[1] !== 'string') continue;
		const tag = t[1].trim().replace(/^#+/, '').toLowerCase();
		if (tag && tag.length <= 64 && !/[\s　#]/u.test(tag)) tags.add(tag);
	}
	if (tags.size === 0) return;
	seen.set(event.id, { at: event.created_at, tags: [...tags] });
	while (seen.size > SEEN_MAX) {
		const oldest = seen.keys().next().value;
		if (oldest === undefined) break;
		seen.delete(oldest);
	}
}

/** 直近 TREND_WINDOW 秒の投稿に多いハッシュタグ（多い順。同じ数なら新しく見たほう） */
export function trendingHashtags(now = Math.floor(Date.now() / 1000), limit = 30): HashtagCandidate[] {
	const counts = new Map<string, { count: number; last: number }>();
	for (const { at, tags } of seen.values()) {
		if (at < now - TREND_WINDOW || at > now + 600) continue;
		for (const tag of tags) {
			const c = counts.get(tag);
			if (c) {
				c.count++;
				c.last = Math.max(c.last, at);
			} else counts.set(tag, { count: 1, last: at });
		}
	}
	return [...counts]
		.sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last)
		.slice(0, limit)
		.map(([tag, c]) => ({ tag, count: c.count }));
}

/** テスト用：覚えたものを消す */
export function clearHashtagsSeen(): void {
	seen.clear();
}
