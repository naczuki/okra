/** 本文の YouTube の動画のリンク */
export interface YouTubeVideo {
	/** 動画の ID（11文字） */
	id: string;
	/** 始める位置（秒）。t= か start= があるときだけ */
	start?: number;
	/** ショート動画（/shorts/…）。縦長で出す */
	short: boolean;
}

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set([
	'youtube.com',
	'www.youtube.com',
	'm.youtube.com',
	'music.youtube.com',
	'youtube-nocookie.com',
	'www.youtube-nocookie.com'
]);

/** t= / start= の値（90・90s・1m30s・1h2m3s）を秒にする */
function parseStart(value: string | null): number | undefined {
	if (!value) return undefined;
	if (/^\d+$/.test(value)) return Number(value) || undefined;
	const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
	if (!m) return undefined;
	const sec = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
	return sec || undefined;
}

/**
 * YouTube の動画の URL なら ID などを返す。
 * youtube.com/watch?v=…・youtu.be/…・/shorts/…・/live/…・/embed/…（youtube-nocookie.com も）。
 * チャンネル・再生リストだけの URL などは動画ではないので undefined
 */
export function youtubeVideo(url: string): YouTubeVideo | undefined {
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		return undefined;
	}
	if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
	const host = u.hostname.toLowerCase();
	const parts = u.pathname.split('/').filter(Boolean);
	let id: string | undefined;
	let short = false;
	if (host === 'youtu.be') {
		id = parts[0];
	} else if (HOSTS.has(host)) {
		if (parts[0] === 'watch') id = u.searchParams.get('v') ?? undefined;
		else if (parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed') {
			id = parts[1];
			short = parts[0] === 'shorts';
		}
	}
	if (!id || !ID_RE.test(id)) return undefined;
	const start = parseStart(u.searchParams.get('t') ?? u.searchParams.get('start'));
	return { id, short, ...(start ? { start } : {}) };
}

/**
 * サムネイル。まず高画質（1280×720 の WebP、hqdefault の JPEG とほぼ同じ大きさ）。
 * 古い動画などで無いときは hqdefault（480×360、上下に黒帯）に戻す
 */
export function youtubeThumbnail(video: YouTubeVideo, fallback = false): string {
	return fallback
		? `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`
		: `https://i.ytimg.com/vi_webp/${video.id}/maxresdefault.webp`;
}

/** 埋め込みのプレーヤー（プライバシー強化モードの youtube-nocookie.com）。押してから開くので自動再生にする */
export function youtubeEmbedUrl(video: YouTubeVideo): string {
	const params = new URLSearchParams({ autoplay: '1', playsinline: '1' });
	if (video.start) params.set('start', String(video.start));
	return `https://www.youtube-nocookie.com/embed/${video.id}?${params}`;
}

/** カードに出す動画のタイトルとチャンネル名（YouTube の oEmbed から） */
export interface YouTubeInfo {
	title: string;
	author?: string;
}

/** oEmbed の応答から使う項目だけ取り出す。形が違えば undefined */
export function parseYouTubeOembed(body: unknown): YouTubeInfo | undefined {
	if (!body || typeof body !== 'object') return undefined;
	const { title, author_name } = body as Record<string, unknown>;
	if (typeof title !== 'string' || !title.trim()) return undefined;
	const author = typeof author_name === 'string' && author_name.trim() ? author_name.trim().slice(0, 100) : undefined;
	return { title: title.trim().slice(0, 200), ...(author ? { author } : {}) };
}

/** タブを開いている間は、同じ動画を何度も取りに行かない */
const infoCache = new Map<string, Promise<YouTubeInfo | undefined>>();

/**
 * 動画のタイトルとチャンネル名。YouTube の oEmbed は CORS を許しているので、端末から直接取る
 * （サーバーの /api/ogp からは YouTube のページが取れない）。
 * 非公開・削除済みなどで取れなければ undefined（カードはサムネだけになる）
 */
export function youtubeInfo(video: YouTubeVideo): Promise<YouTubeInfo | undefined> {
	const hit = infoCache.get(video.id);
	if (hit) return hit;
	const watch = `https://www.youtube.com/watch?v=${video.id}`;
	const p = fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, {
		credentials: 'omit',
		referrerPolicy: 'no-referrer'
	})
		.then((r) => (r.ok ? r.json() : undefined))
		.then(parseYouTubeOembed)
		.catch(() => undefined);
	infoCache.set(video.id, p);
	return p;
}
