/** 本文の X（Twitter）のポストのリンク */
export interface TweetPost {
	/** ポストの ID（数字の文字列。桁が大きく Number では扱えないので文字列のまま） */
	id: string;
	/** 投稿者のユーザー名（@なし）。/i/web/status/… の形では分からないので無いことがある */
	user?: string;
}

const ID_RE = /^\d{5,25}$/;
const USER_RE = /^[A-Za-z0-9_]{1,15}$/;
const HOSTS = new Set([
	'x.com',
	'www.x.com',
	'mobile.x.com',
	'twitter.com',
	'www.twitter.com',
	'mobile.twitter.com'
]);

/**
 * X（Twitter）のポストの URL なら ID などを返す。
 * x.com/<user>/status/<id>・twitter.com/<user>/status/<id>・/i/web/status/<id>。
 * それ以外（プロフィール・検索・ホームなど）はポストではないので undefined。
 * /photo/1 や /video/1 などの続きが付いた形もポストとして扱う
 */
export function tweetPost(url: string): TweetPost | undefined {
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		return undefined;
	}
	if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
	if (!HOSTS.has(u.hostname.toLowerCase())) return undefined;
	const parts = u.pathname.split('/').filter(Boolean);
	// /i/web/status/<id>
	if (parts[0] === 'i' && parts[1] === 'web' && parts[2] === 'status') {
		const id = parts[3];
		return id && ID_RE.test(id) ? { id } : undefined;
	}
	// /<user>/status/<id>
	const [user, kind, id] = parts;
	if (kind !== 'status' || !user || !USER_RE.test(user) || !id || !ID_RE.test(id)) {
		return undefined;
	}
	return { id, user };
}

/**
 * 埋め込みの iframe の URL（platform.twitter.com の公式埋め込み。widgets.js は読み込まない）。
 * embedId は、埋め込み側が postMessage で送ってくる高さ通知と自分の iframe を対応付けるためのもの
 */
export function tweetEmbedUrl(
	post: TweetPost,
	opts: { embedId: string; dark?: boolean }
): string {
	const params = new URLSearchParams({
		embedId: opts.embedId,
		id: post.id,
		dnt: 'true',
		hideCard: 'false',
		hideThread: 'false',
		lang: 'ja',
		theme: opts.dark ? 'dark' : 'light'
	});
	return `https://platform.twitter.com/embed/index.html?${params}`;
}

/** ポストの正規の URL（埋め込みが読めなかったときのリンク先） */
export function tweetUrl(post: TweetPost): string {
	return post.user
		? `https://x.com/${post.user}/status/${post.id}`
		: `https://x.com/i/web/status/${post.id}`;
}
