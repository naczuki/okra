// 検索の条件をタブとして保存したもの（2026-12-04 にユーザーと決めた）。ここは保存の形と、条件の読み方だけ（通信しない）
import { extractMentions } from './compose';
import { parseInput } from './links';
import { quotedWord } from './search';

/** 保存した検索1つ。期間は保存しない（新しい投稿が流れるタブなので） */
export interface SavedSearch {
	/** タブの見分け（タブの key は search:<id>） */
	id: string;
	/** タブの名前 */
	name: string;
	/** 検索欄の文字（@名前・"…"・npub もそのまま） */
	query: string;
	/** 検索欄の @名前 → 公開鍵 */
	mentions: Record<string, string>;
	/** 絞り込みの from（公開鍵） */
	from: string;
	/** 絞り込みの to（公開鍵）。選んでいなければ無し */
	to?: string;
	scope: 'follows' | 'list' | 'all';
	/** 範囲が「リスト」のときのリスト（フォローセットの d） */
	list: string;
	/** 探す kind（ほかの kind も入れたもの） */
	kinds: number[];
}

/** 保存した検索で、実際に何を探すか */
export interface SearchPlan {
	/** 検索リレーに送る言葉（空ならユーザーの投稿か、種類だけで読む） */
	keyword: string;
	/** キーワードがあるときに絞るユーザー（検索欄の @ と from） */
	authors: string[];
	/** キーワード無しで、この人たちの投稿を読む（キーワードもこれも空なら、範囲の中から種類だけで読む） */
	users: string[];
	/** npub・nprofile のリレーのヒント */
	hints: string[];
}

/**
 * 検索欄・from から、探すものを決める（検索画面の run() と同じ決め方）。
 * ID（note・nevent・naddr など）だけの検索は開くだけなので、保存できない（undefined）。
 * 検索欄が空なら、範囲の中から種類だけで読む（keyword も users も空）
 */
export function planOf(s: Pick<SavedSearch, 'query' | 'mentions' | 'from'>): SearchPlan | undefined {
	const quoted = quotedWord(s.query);
	const ex = extractMentions(s.query, s.mentions);
	const fromUsers = [...new Set([...ex.pubkeys, ...(s.from ? [s.from] : [])])];
	const keyword = quoted ?? ex.text;
	const target = fromUsers.length === 0 && quoted === undefined ? parseInput(s.query) : undefined;
	if (target && target.type !== 'profile') return undefined;
	if (target) return { keyword: '', authors: [], users: [target.pubkey], hints: target.relays };
	if (keyword) return { keyword, authors: fromUsers, users: [], hints: [] };
	if (fromUsers.length) return { keyword: '', authors: [], users: fromUsers, hints: [] };
	return { keyword: '', authors: [], users: [], hints: [] };
}

/** 同じ条件か見分けるキー（名前は見ない。ユーザーを指定しているときは範囲を見ない） */
export function conditionKey(s: SavedSearch): string {
	const plan = planOf(s);
	const users = plan ? [...plan.users, ...plan.authors].sort() : [];
	const scope = users.length ? '' : s.scope === 'list' ? `list:${s.list}` : s.scope;
	const key: unknown[] = [plan?.keyword ?? s.query.trim(), users, scope, [...s.kinds].sort((a, b) => a - b)];
	if (s.to) key.push(s.to);
	return JSON.stringify(key);
}

/** 保存の中身（JSON）を読む。形の合わないものは捨てる */
export function parseSavedSearches(text: string): SavedSearch[] {
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		return [];
	}
	const list = (json as { searches?: unknown })?.searches;
	if (!Array.isArray(list)) return [];
	const out: SavedSearch[] = [];
	const seen = new Set<string>();
	for (const raw of list) {
		const s = toSaved(raw);
		if (!s || seen.has(s.id)) continue;
		seen.add(s.id);
		out.push(s);
	}
	return out;
}

export function stringifySavedSearches(list: SavedSearch[]): string {
	return JSON.stringify({ version: 1, searches: list.map(toSaved).filter(Boolean) });
}

function toSaved(raw: unknown): SavedSearch | undefined {
	if (!raw || typeof raw !== 'object') return undefined;
	const r = raw as Record<string, unknown>;
	if (typeof r.id !== 'string' || !r.id || typeof r.query !== 'string') return undefined;
	const mentions: Record<string, string> = {};
	if (r.mentions && typeof r.mentions === 'object') {
		for (const [k, v] of Object.entries(r.mentions as Record<string, unknown>)) {
			if (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)) mentions[k] = v;
		}
	}
	const kinds = Array.isArray(r.kinds)
		? [...new Set(r.kinds.filter((k): k is number => Number.isInteger(k) && k >= 0 && k <= 65535))]
		: [1];
	const scope = r.scope === 'list' || r.scope === 'all' ? r.scope : 'follows';
	return {
		id: r.id,
		name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : r.query.trim(),
		query: r.query,
		mentions,
		from: typeof r.from === 'string' && /^[0-9a-f]{64}$/.test(r.from) ? r.from : '',
		...(typeof r.to === 'string' && /^[0-9a-f]{64}$/.test(r.to) ? { to: r.to } : {}),
		scope,
		list: typeof r.list === 'string' ? r.list : '',
		kinds: kinds.length ? kinds : [1]
	};
}

/** 新しい見分け（端末をまたいでも重ならないよう、ランダムな 12 文字） */
export function newSavedSearchId(): string {
	const bytes = new Uint8Array(6);
	crypto.getRandomValues(bytes);
	return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
