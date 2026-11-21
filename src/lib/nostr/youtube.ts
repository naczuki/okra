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

/** サムネイル（i.ytimg.com の hqdefault） */
export function youtubeThumbnail(video: YouTubeVideo): string {
	return `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
}

/** 埋め込みのプレーヤー（プライバシー強化モードの youtube-nocookie.com）。押してから開くので自動再生にする */
export function youtubeEmbedUrl(video: YouTubeVideo): string {
	const params = new URLSearchParams({ autoplay: '1', playsinline: '1' });
	if (video.start) params.set('start', String(video.start));
	return `https://www.youtube-nocookie.com/embed/${video.id}?${params}`;
}
