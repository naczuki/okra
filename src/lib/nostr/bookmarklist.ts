// ブックマーク（NIP-51 の Bookmarks、kind:10003）。項目は e タグ（kind:1 の投稿）と a タグ（kind:30023 の記事）。
// 公開の項目はタグ、非公開の項目は content の暗号文（NIP-44）。新しく足すものは末尾に入れる（NIP-51）
export const BOOKMARK_LIST_KIND = 10003;

export type BookmarkType = 'e' | 'a';

export interface BookmarkItem {
	type: BookmarkType;
	/** e は投稿の ID、a は kind:pubkey:d */
	value: string;
	/** リレーのヒント（タグの3番目） */
	relay?: string;
	private: boolean;
}

const HEX64_RE = /^[0-9a-f]{64}$/;
const ADDRESS_RE = /^\d+:[0-9a-f]{64}:/;

function isItem(t: string[]): t is [BookmarkType, string, ...string[]] {
	if (t[0] === 'e') return HEX64_RE.test(t[1] ?? '');
	if (t[0] === 'a') return ADDRESS_RE.test(t[1] ?? '');
	return false;
}

/**
 * ブックマークの項目（公開・非公開。同じものは最初の1つ）。
 * 新しく足したものから並べる（どちらのリストも足した順なので、それぞれを逆にして、非公開の分を後ろにつなぐ）
 */
export function bookmarkItems(publicTags: string[][], privateTags: string[][]): BookmarkItem[] {
	const out: BookmarkItem[] = [];
	const seen = new Set<string>();
	const take = (tags: string[][], priv: boolean) => {
		for (const t of tags.toReversed()) {
			if (!isItem(t)) continue;
			const key = `${t[0]}:${t[1]}`;
			if (seen.has(key)) continue;
			seen.add(key);
			out.push({ type: t[0], value: t[1], relay: t[2] || undefined, private: priv });
		}
	};
	take(publicTags, false);
	take(privateTags, true);
	return out;
}

const matches = (t: string[], type: BookmarkType, value: string) => t[0] === type && t[1] === value;

/** 足す。公開・非公開のどちらかにもうあれば何もしない。足すときは末尾に入れる */
export function addBookmark(
	publicTags: string[][],
	privateTags: string[][],
	item: { type: BookmarkType; value: string; relay?: string },
	priv: boolean
): { publicTags: string[][]; privateTags: string[][]; changed: boolean } {
	if ([...publicTags, ...privateTags].some((t) => matches(t, item.type, item.value))) {
		return { publicTags, privateTags, changed: false };
	}
	const tag = item.relay ? [item.type, item.value, item.relay] : [item.type, item.value];
	return priv
		? { publicTags, privateTags: [...privateTags, tag], changed: true }
		: { publicTags: [...publicTags, tag], privateTags, changed: true };
}

/** 外す（公開・非公開の両方から）。ほかのタグはそのまま残す */
export function removeBookmark(
	publicTags: string[][],
	privateTags: string[][],
	type: BookmarkType,
	value: string
): { publicTags: string[][]; privateTags: string[][]; changed: boolean } {
	const pub = publicTags.filter((t) => !matches(t, type, value));
	const priv = privateTags.filter((t) => !matches(t, type, value));
	return {
		publicTags: pub,
		privateTags: priv,
		changed: pub.length !== publicTags.length || priv.length !== privateTags.length
	};
}
