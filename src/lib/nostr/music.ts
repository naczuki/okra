/** 本文の音楽サービスのリンク（Spotify・SoundCloud・Apple Music）。押したら公式の埋め込みプレーヤーに切り替える */
export interface MusicEmbed {
	service: 'spotify' | 'soundcloud' | 'apple';
	/** 公式プレーヤーの iframe の URL */
	src: string;
	/** プレーヤーの高さ（px）。各サービスの埋め込みの既定 */
	height: number;
}

const SPOTIFY_TYPES = new Set(['track', 'album', 'playlist', 'artist', 'episode', 'show']);
const SPOTIFY_ID = /^[A-Za-z0-9]{10,40}$/;
// SoundCloud の「ユーザー名/曲名」ではない、サイトの画面のパス
const SOUNDCLOUD_RESERVED = new Set([
	'discover', 'stream', 'search', 'you', 'upload', 'charts', 'feed', 'messages', 'notifications',
	'settings', 'pages', 'terms-of-use', 'mobile', 'people', 'tags', 'pro', 'jobs', 'imprint', 'signin', 'logout'
]);
// ユーザーのページの下の画面（曲ではない）
const SOUNDCLOUD_USER_TABS = new Set([
	'sets', 'tracks', 'albums', 'likes', 'reposts', 'followers', 'following', 'popular-tracks', 'comments'
]);
const SOUNDCLOUD_SEG = /^[A-Za-z0-9_-]{1,100}$/;
const APPLE_TYPES = new Set(['album', 'playlist', 'song']);

function parse(url: string): URL | undefined {
	try {
		const u = new URL(url);
		if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
		if (u.username || u.password || u.port) return undefined;
		return u;
	} catch {
		return undefined;
	}
}

function spotify(u: URL): MusicEmbed | undefined {
	let parts = u.pathname.split('/').filter(Boolean);
	// open.spotify.com/intl-ja/track/… ・/embed/track/…
	if (parts[0]?.startsWith('intl-')) parts = parts.slice(1);
	if (parts[0] === 'embed') parts = parts.slice(1);
	const [type, id] = parts;
	if (parts.length !== 2 || !SPOTIFY_TYPES.has(type) || !SPOTIFY_ID.test(id)) return undefined;
	return { service: 'spotify', src: `https://open.spotify.com/embed/${type}/${id}`, height: 152 };
}

function soundcloud(u: URL): MusicEmbed | undefined {
	const parts = u.pathname.split('/').filter(Boolean);
	// ユーザー名/曲名 か ユーザー名/sets/プレイリスト名（ユーザーのページだけ・曲の下の画面は対象外）
	const ok =
		parts.every((p) => SOUNDCLOUD_SEG.test(p)) &&
		!SOUNDCLOUD_RESERVED.has(parts[0]) &&
		((parts.length === 2 && !SOUNDCLOUD_USER_TABS.has(parts[1])) ||
			(parts.length === 3 && parts[1] === 'sets'));
	if (!ok) return undefined;
	const page = `https://soundcloud.com/${parts.join('/')}`;
	return {
		service: 'soundcloud',
		src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(page)}&auto_play=true&visual=false&show_teaser=false`,
		height: 166
	};
}

function apple(u: URL): MusicEmbed | undefined {
	const parts = u.pathname.split('/').filter(Boolean);
	// music.apple.com/jp/album/名前/ID（?i=曲のID）・/jp/song/名前/ID・/jp/playlist/名前/pl.…
	const [cc, type] = parts;
	if (!/^[a-z]{2}$/.test(cc ?? '') || !APPLE_TYPES.has(type) || parts.length < 3 || parts.length > 4) return undefined;
	if (!parts.slice(2).every((p) => /^[\w.%-]{1,200}$/.test(p))) return undefined;
	const track = u.searchParams.get('i');
	const song = type === 'song' || (track !== null && /^\d+$/.test(track));
	const q = song && type === 'album' ? `?i=${track}` : '';
	return { service: 'apple', src: `https://embed.music.apple.com/${parts.join('/')}${q}`, height: song ? 175 : 450 };
}

/** Spotify・SoundCloud・Apple Music の曲・アルバムなどの URL なら、埋め込みプレーヤーの URL を返す。それ以外は undefined */
export function musicEmbed(url: string): MusicEmbed | undefined {
	const u = parse(url);
	if (!u) return undefined;
	const host = u.hostname.toLowerCase();
	if (host === 'open.spotify.com') return spotify(u);
	if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') return soundcloud(u);
	if (host === 'music.apple.com' || host === 'embed.music.apple.com') return apple(u);
	return undefined;
}
