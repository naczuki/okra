import { fetchEvents } from './client';
import { chunkAuthors } from './feed.svelte';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';

/**
 * NIP-50 検索。authors を渡すとその人たちの投稿だけから探す
 * （フォロー内検索＝フォロー一覧、個人ページ内検索＝その人1人）。
 * リレーが authors で絞らなかった場合に備えて、手元でも絞り直す。
 */
export async function searchNotes(query: string, authors?: string[]): Promise<NostrEvent[]> {
	const q = query.trim();
	if (!q) return [];
	const base = { kinds: [1], search: q, limit: 100 };
	const filters = authors ? chunkAuthors(authors, base, 500) : [base];
	if (filters.length === 0) return [];
	const events = await fetchEvents(filters, { relays: settings.searchRelays, timeout: 12_000 });
	const allowed = authors ? new Set(authors) : null;
	return events
		.filter((e) => e.kind === 1 && (!allowed || allowed.has(e.pubkey)))
		.sort((a, b) => b.created_at - a.created_at);
}
