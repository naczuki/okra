import type { NostrEvent } from './types';
import { isSafeUrl } from './tags';

/**
 * ブリッジ経由の投稿（NIP-48 の proxy タグ）の出どころ。
 *
 * proxy タグは `["proxy", 元のID, プロトコル]`。プロトコルは activitypub・atproto・rss・web。
 * activitypub には Mastodon か Misskey かが書かれていないので、元の投稿の URL の形から推し量る
 * （2026-11-25 にユーザーと決めた。サーバーに問い合わせない）：
 * - `/notes/<ID>` → Misskey（Sharkey・Firefish などの派生も同じ形）
 * - `/users/<名前>/statuses/<数字>`・`/@<名前>/<数字>`・`/ap/users/<数字>/statuses/<数字>` → Mastodon（fedibird・pawoo などの派生も同じ形）
 * - `/objects/<UUID>` → Pleroma（Akkoma などの派生も同じ形）
 * - Bluesky は Bridgy Fed を通ってくる（URL に `at://did:…` や `https://bsky.app/profile/…` が入る）か、atproto の proxy
 * - どれにも当てはまらない activitypub は Fediverse
 */
export type BridgePlatform = 'mastodon' | 'misskey' | 'pleroma' | 'bluesky' | 'fediverse' | 'rss' | 'web';

export interface BridgeOrigin {
	platform: BridgePlatform;
	/** 表示する名前（Mastodon・Misskey・Bluesky など） */
	label: string;
	/** 元のサーバー（Bluesky は出さない） */
	host?: string;
	/** 元の投稿を開く URL（http(s) のものだけ） */
	url?: string;
}

const LABELS: Record<BridgePlatform, string> = {
	mastodon: 'Mastodon',
	misskey: 'Misskey',
	pleroma: 'Pleroma',
	bluesky: 'Bluesky',
	fediverse: 'Fediverse',
	rss: 'RSS',
	web: 'Web'
};

/** 種類が分かるものほど大きい（proxy タグが複数あるとき、分かる方を使う） */
const RANK: Record<BridgePlatform, number> = {
	bluesky: 5,
	mastodon: 4,
	misskey: 4,
	pleroma: 4,
	fediverse: 2,
	rss: 1,
	web: 1
};

const AT_URI_RE = /at:\/\/(did:[a-z0-9]+:[A-Za-z0-9._:%-]+)\/app\.bsky\.feed\.post\/([A-Za-z0-9._~:-]+)/;
const BSKY_URL_RE = /https:\/\/bsky\.app\/profile\/[^/?#\s]+\/post\/[A-Za-z0-9._~:-]+/;

/** Bluesky の投稿の URL（`at://…` か、中に埋め込まれた bsky.app の URL から）。Bluesky でなければ undefined */
function blueskyUrl(id: string): string | undefined {
	const bsky = BSKY_URL_RE.exec(id);
	if (bsky) return bsky[0];
	const at = AT_URI_RE.exec(id);
	if (at) return `https://bsky.app/profile/${at[1]}/post/${at[2]}`;
	return undefined;
}

/** activitypub・web の URL の形から、どのソフトウェアのものか推し量る */
function fediversePlatform(path: string): BridgePlatform | undefined {
	if (/^\/notes\/[A-Za-z0-9]+\/?$/.test(path)) return 'misskey';
	if (
		/^\/users\/[^/]+\/statuses\/\d+\/?$/.test(path) ||
		/^\/@[^/]+\/\d+\/?$/.test(path) ||
		/^\/ap\/users\/\d+\/statuses\/\d+\/?$/.test(path)
	)
		return 'mastodon';
	if (/^\/objects\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i.test(path)) return 'pleroma';
	return undefined;
}

function parseUrl(id: string): URL | undefined {
	if (!isSafeUrl(id)) return undefined;
	try {
		return new URL(id);
	} catch {
		return undefined;
	}
}

/** proxy タグ1つ分 */
function originOf(id: string, protocol: string): BridgeOrigin | undefined {
	const bsky = blueskyUrl(id);
	if (bsky || protocol === 'atproto') {
		return { platform: 'bluesky', label: LABELS.bluesky, url: bsky };
	}
	if (protocol === 'rss') {
		// ID は「フィードの URL#記事の guid（URL エンコード）」。guid が URL ならそれを開く
		const hash = id.indexOf('#');
		const feed = hash >= 0 ? id.slice(0, hash) : id;
		let guid: string | undefined;
		if (hash >= 0) {
			try {
				guid = decodeURIComponent(id.slice(hash + 1));
			} catch {
				guid = undefined;
			}
		}
		const feedUrl = parseUrl(feed);
		const url = isSafeUrl(guid) ? guid : feedUrl?.href;
		return { platform: 'rss', label: LABELS.rss, host: feedUrl?.hostname, url };
	}
	if (protocol !== 'activitypub' && protocol !== 'web') return undefined;
	const u = parseUrl(id);
	if (!u) return undefined;
	const platform = fediversePlatform(u.pathname) ?? (protocol === 'web' ? 'web' : 'fediverse');
	return { platform, label: LABELS[platform], host: u.hostname, url: u.href };
}

/**
 * ブリッジ経由の投稿なら、元の SNS とサーバーと元の投稿の URL。proxy タグが無ければ undefined。
 * proxy タグが複数あるとき（momostr は web と activitypub を両方付けることがある）は、種類の分かる方を使い、
 * 開く URL は同じサーバーの web の URL（人が見るページ）を優先する。
 */
export function bridgeOrigin(event: NostrEvent): BridgeOrigin | undefined {
	const found: { origin: BridgeOrigin; protocol: string }[] = [];
	for (const t of event.tags) {
		if (t[0] !== 'proxy' || typeof t[1] !== 'string' || typeof t[2] !== 'string') continue;
		const origin = originOf(t[1].trim(), t[2].trim().toLowerCase());
		if (origin) found.push({ origin, protocol: t[2].trim().toLowerCase() });
	}
	if (found.length === 0) return undefined;
	let best = found[0].origin;
	for (const { origin } of found) if (RANK[origin.platform] > RANK[best.platform]) best = origin;
	if (best.platform === 'bluesky') {
		return { ...best, url: best.url ?? found.find((f) => f.origin.platform === 'bluesky' && f.origin.url)?.origin.url };
	}
	const web = found.find((f) => f.protocol === 'web' && f.origin.host === best.host && f.origin.url);
	return { ...best, url: web?.origin.url ?? best.url };
}
