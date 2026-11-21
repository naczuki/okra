// リアクションのピッカーの上に並べる「最近使った絵文字」。端末ごと（localStorage）に覚える。
// ピッカーから送ったもの（入力した文字・カスタム絵文字・その場で作った絵文字）を新しい順に並べる。
// 1タップのデフォルトのリアクションと、設定でデフォルトを選んだときは数えない（いつでも1タップで送れるため）
import { reactionGroupKey } from '../nostr/reactions.svelte';
import type { ReactionChoice } from '../nostr/types';
import { loadJson, saveJson } from './storage';

/** 保存のキー。アプリ名を okra にしてから足したので okra. で始める（前からあるキーは nosmado. のまま） */
const KEY = 'okra.recentReactions.v1';

/** 覚えておく数（ピッカーの上の並び） */
export const RECENT_MAX = 14;

/** まだ何も送っていないときに出す並び（前は上にこの固定の並びを出していた） */
export const INITIAL_RECENT: ReactionChoice[] = ['+', '❤️', '😂', '🥰', '🎉', '🙏', '👀', '😭'].map(
	(content) => ({ content })
);

/** 見た目が同じものは1つにまとめる（「+」と「⭐」、異体字セレクタだけ違うもの、画像の URL が同じカスタム絵文字） */
function keyOf(choice: ReactionChoice): string {
	return reactionGroupKey(choice.content, choice.emoji?.url);
}

/** 使ったものを先頭に入れる（同じ見た目のものは前の位置から外す）。max 個を超えた古いものは捨てる */
export function addRecent(list: ReactionChoice[], choice: ReactionChoice, max = RECENT_MAX): ReactionChoice[] {
	const key = keyOf(choice);
	const item: ReactionChoice = choice.emoji
		? {
				content: `:${choice.emoji.shortcode}:`,
				emoji: {
					shortcode: choice.emoji.shortcode,
					url: choice.emoji.url,
					...(choice.emoji.address ? { address: choice.emoji.address } : {})
				}
			}
		: { content: choice.content };
	return [item, ...list.filter((c) => keyOf(c) !== key)].slice(0, max);
}

function isChoice(value: unknown): value is ReactionChoice {
	if (!value || typeof value !== 'object') return false;
	const c = value as Record<string, unknown>;
	if (typeof c.content !== 'string' || c.content === '') return false;
	if (c.emoji === undefined) return true;
	const e = c.emoji as Record<string, unknown> | null;
	return (
		!!e &&
		typeof e.shortcode === 'string' &&
		typeof e.url === 'string' &&
		/^https?:\/\//.test(e.url) &&
		(e.address === undefined || typeof e.address === 'string')
	);
}

/** 保存してあるものを読む（見た目が同じものは前の方だけ残す）。まだ一度も送っていなければ（保存が無ければ）INITIAL_RECENT */
export function parseRecent(stored: unknown): ReactionChoice[] {
	const items = (stored as { items?: unknown } | null)?.items;
	if (!Array.isArray(items)) return INITIAL_RECENT;
	const seen = new Set<string>();
	return items
		.filter(isChoice)
		.filter((c) => {
			const key = keyOf(c);
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		})
		.slice(0, RECENT_MAX);
}

export const recentReactions = $state({
	items: typeof localStorage === 'undefined' ? INITIAL_RECENT : parseRecent(loadJson(KEY, {}))
});

/** ピッカーから送ったリアクションを覚える */
export function rememberReaction(choice: ReactionChoice) {
	recentReactions.items = addRecent(recentReactions.items, choice);
	saveJson(KEY, { version: 1, items: $state.snapshot(recentReactions.items) });
}
