import * as nip19 from 'nostr-tools/nip19';
import { decodePointer, type Pointer } from './nip19';
import { splitHidden } from './hiddenText';
import { emojiTags } from './tags';
import type { NostrEvent } from './types';
import { t } from '../i18n';
import { splitSpecs, type SpecLink } from './specLinks';
import { HASHTAG_BEFORE, HASHTAG_STOP } from './hashtag';
import { own } from '../own';
import { capHints } from './relays';

export type Token =
	| { type: 'text'; text: string }
	| { type: 'link'; url: string }
	/** dim は imeta の大きさ（NIP-94 の dim。「1024x537」）。読み込む前から枠を取るのに使う */
	| { type: 'image'; url: string; alt?: string; dim?: [number, number] }
	/** poster は imeta の image（動画のサムネイル。NIP-92・NIP-71）。1コマ目が来る前に出す */
	| { type: 'video'; url: string; alt?: string; poster?: string }
	/** 音声（mp3・m4a など）。ブラウザ標準の再生欄で出す */
	| { type: 'audio'; url: string; alt?: string }
	| { type: 'nostr'; raw: string; pointer: Pointer }
	/** address は絵文字セット（kind:30030）のアドレス（NIP-30 の4つ目の値。あれば） */
	| { type: 'emoji'; shortcode: string; url: string; address?: string }
	| { type: 'hashtag'; tag: string }
	/** 見えない文字に埋め込まれた文（nokakoi の「セクシー餃子」）。visible は付けてある見える1文字（無ければ空） */
	| { type: 'hidden'; visible: string; text: string }
	/** 「NIP-01」「kind:1」など。GitHub の仕様書へのリンク（specLinks.ts） */
	| ({ type: 'spec' } & SpecLink);

const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp)$/i;
const VIDEO_EXT = /\.(?:mp4|webm|mov|m4v|ogv)$/i;
// 音声（nostter・lumilumi と同じ並び。.ogg は動画のこともあるが、たいてい音声なので音声にする）
const AUDIO_EXT = /\.(?:mp3|m4a|wav|ogg|oga|opus|aac|flac)$/i;

// URL とハッシュタグは、埋め込みの文字（U+E00F0〜U+E01EF。hiddenText.ts）の前で終わりにする。
// URL は日本語の括弧・句読点（「」『』【】、。！？…など）の前でも終わりにする（`…/a」と言った` の 」と言った をリンクにしない）。
// ただし URL の中で対になっている「」『』【】〈〉《》〔〕｢｣ は URL に含める（linkify-it の例と同じ。`wiki/《BanG_Dream!》` など。2026-12-21）。
// 日本語の字そのものは URL に含める（https://ja.wikipedia.org/wiki/日本）。全角の（ ）は trimUrl で対を見る
// ハッシュタグの切り方は hashtag.ts（投稿の t タグと同じ）
const URL_STOP = String.raw`\s<>"'` + '`' + String.raw`「」『』【】〈〉《》〔〕｢｣、。，！？…‥\u{E00F0}-\u{E01EF}`;
const URL_PAIRS = ['「」', '『』', '【】', '〈〉', '《》', '〔〕', '｢｣']
	.map(([open, close]) => `${open}[^${URL_STOP}]{1,100}${close}`)
	.join('|');
const PATTERN = new RegExp(
	String.raw`(https?:\/\/(?:[^${URL_STOP}]|${URL_PAIRS})+)|(nostr:(?:npub1|nprofile1|note1|nevent1|naddr1)[02-9ac-hj-np-z]+)|(:[a-zA-Z0-9_-]+:)|((?<=^|[${HASHTAG_BEFORE}])#[^${HASHTAG_STOP}]+)`,
	'gu'
);

interface ImetaFields {
	m?: string;
	/** サムネイル（動画の image）。http(s) のものだけ */
	image?: string;
	alt?: string;
	dim?: [number, number];
}

/** imeta の dim（「幅x高さ」）。おかしな値は無いことにする */
export function parseDim(value: string | undefined): [number, number] | undefined {
	const m = value?.trim().match(/^(\d{1,5})x(\d{1,5})$/);
	if (!m) return undefined;
	const w = Number(m[1]);
	const h = Number(m[2]);
	return w > 0 && h > 0 ? [w, h] : undefined;
}

/** imeta タグ（NIP-92）の url -> MIME タイプ（m）と説明（alt）と大きさ（dim） */
function imetaFields(event: NostrEvent): Map<string, ImetaFields> {
	const map = new Map<string, ImetaFields>();
	for (const t of event.tags) {
		if (t[0] !== 'imeta') continue;
		const fields = Object.fromEntries(
			t.slice(1).map((f) => {
				const i = f.indexOf(' ');
				return [f.slice(0, i), f.slice(i + 1)];
			})
		);
		if (!fields.url) continue;
		const alt = fields.alt?.trim();
		const image = /^https?:\/\//i.test(fields.image ?? '') ? fields.image.trim() : undefined;
		map.set(fields.url, { m: fields.m || undefined, alt: alt || undefined, dim: parseDim(fields.dim), image });
	}
	return map;
}

const CLOSE_TO_OPEN: Record<string, string> = {
	')': '(',
	']': '[',
	'}': '{',
	'）': '（',
	'」': '「',
	'』': '『',
	'】': '【',
	'〉': '〈',
	'》': '《',
	'〕': '〔',
	'｣': '｢'
};

const BRACKETS = new Set(Object.entries(CLOSE_TO_OPEN).flat());

const URL_END = /[\p{L}\p{M}\p{N}=_\/+\-#&~]/u;

/**
 * URL の末尾の記号を外す。twitter-text と同じく「最後に来てよい字」で決める（2026-12-21）：
 * 文字・数字・= _ / + - # & ~ と、URL の中に対になる開き括弧がある閉じ括弧
 * （例: https://ja.wikipedia.org/wiki/Web_(曖昧さ回避)）。それ以外（. , ; : ! ? * ' など）は文の記号として外す。
 * 括弧の数は最初に1回だけ数え、外すたびに減らす。1字外すたびに数え直すと、「)」を何万字も並べた投稿1件で
 * 画面全体が10秒以上固まっていた（2026-12-22）
 */
function trimUrl(url: string): string {
	const counts = new Map<string, number>();
	for (const ch of url) if (BRACKETS.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
	let end = url.length;
	while (end > 0) {
		const ch = url[end - 1];
		const open = CLOSE_TO_OPEN[ch];
		if (open) {
			const closes = counts.get(ch) ?? 0;
			if ((counts.get(open) ?? 0) >= closes) break;
			counts.set(ch, closes - 1);
		} else if (URL_END.test(ch)) break;
		else if (counts.has(ch)) counts.set(ch, counts.get(ch)! - 1);
		end--;
	}
	return url.slice(0, end);
}

function mediaType(url: string, imeta: Map<string, { m?: string }>): 'image' | 'video' | 'audio' | undefined {
	const m = imeta.get(url)?.m;
	if (m?.startsWith('image/')) return 'image';
	if (m?.startsWith('video/')) return 'video';
	if (m?.startsWith('audio/')) return 'audio';
	try {
		const path = new URL(url).pathname;
		if (IMAGE_EXT.test(path)) return 'image';
		if (VIDEO_EXT.test(path)) return 'video';
		if (AUDIO_EXT.test(path)) return 'audio';
	} catch {
		return undefined;
	}
	return undefined;
}

const RELAY_URL_RE = /^wss?:\/\//i;

/**
 * NIP-08（廃止）の #[N] を、その投稿自身の tags[N] で nostr: 形式に直す。
 * e タグ → nevent（リレーヒント付き）、p タグ → npub、それ以外は消す。（まとめたーと同じ扱い）
 * keepUnknown のときは、直せない #[N] を消さずにそのまま残す（記事の本文用。コードの中などにたまたまある #[N] を消さないため）
 */
export function resolveTagRefs(
	content: string,
	tags: string[][],
	opts: { keepUnknown?: boolean } = {}
): string {
	return content.replace(/#\[(\d+)\]/g, (m, index: string) => {
		const fallback = opts.keepUnknown ? m : '';
		const tag = tags[Number(index)];
		if (!tag?.[1]) return fallback;
		try {
			if (tag[0] === 'e' && /^[0-9a-f]{64}$/.test(tag[1])) {
				const relays = tag[2] && RELAY_URL_RE.test(tag[2]) ? [tag[2]] : undefined;
				return `nostr:${nip19.neventEncode({ id: tag[1], relays })}`;
			}
			if (tag[0] === 'p' && /^[0-9a-f]{64}$/.test(tag[1])) {
				return `nostr:${nip19.npubEncode(tag[1])}`;
			}
		} catch {
			return fallback;
		}
		return fallback;
	});
}

/** 引用のリレーヒントと作者を、nevent に加えて q タグ（NIP-18）からも補う */
function withQuoteHints(pointer: Pointer, tags: string[][]): Pointer {
	if (pointer.type !== 'event') return pointer;
	const relays = [...pointer.relays];
	let author = pointer.author;
	for (const t of tags) {
		if (t[0] !== 'q' || t[1] !== pointer.id) continue;
		if (t[2] && RELAY_URL_RE.test(t[2]) && !relays.includes(t[2])) relays.push(t[2]);
		if (!author && t[3] && /^[0-9a-f]{64}$/.test(t[3])) author = t[3];
	}
	return { ...pointer, relays: capHints([relays]), author };
}

export function tokenize(event: NostrEvent, extraEmojis: Record<string, string> = {}): Token[] {
	const content = resolveTagRefs(event.content, event.tags);
	const emojis: Record<string, string> = { ...extraEmojis };
	const sets: Record<string, string> = {};
	for (const e of emojiTags(event)) {
		emojis[e.shortcode] = e.url;
		if (e.address) sets[e.shortcode] = e.address;
		else delete sets[e.shortcode];
	}
	const imeta = imetaFields(event);

	const tokens: Token[] = [];
	let last = 0;
	// 文字の部分はつなげてためておき、ほかの部品の前と最後に、埋め込み（hiddenText.ts）を分けて入れる
	let pending = '';
	const pushText = (text: string) => {
		pending += text;
	};
	const flushText = () => {
		if (pending) {
			for (const tok of splitHidden(pending)) {
				if (tok.type !== 'text') {
					tokens.push(tok);
					continue;
				}
				for (const part of splitSpecs(tok.text)) {
					tokens.push(typeof part === 'string' ? { type: 'text', text: part } : { type: 'spec', ...part });
				}
			}
		}
		pending = '';
	};

	for (const m of content.matchAll(PATTERN)) {
		const index = m.index ?? 0;
		pushText(content.slice(last, index));
		let consumed = m[0];
		if (m[1]) {
			const url = trimUrl(m[1]);
			consumed = url;
			const media = mediaType(url, imeta);
			flushText();
			const alt = imeta.get(url)?.alt;
			const dim = media === 'image' ? imeta.get(url)?.dim : undefined;
			const poster = media === 'video' ? imeta.get(url)?.image : undefined;
			tokens.push(
				media ? { type: media, url, ...(alt ? { alt } : {}), ...(dim ? { dim } : {}), ...(poster ? { poster } : {}) } : { type: 'link', url }
			);
		} else if (m[2]) {
			const pointer = decodePointer(m[2]);
			if (pointer) {
				flushText();
				tokens.push({ type: 'nostr', raw: m[2], pointer: withQuoteHints(pointer, event.tags) });
			} else pushText(m[2]);
		} else if (m[3]) {
			const code = m[3].slice(1, -1);
			const emojiUrl = own(emojis, code);
			if (emojiUrl) {
				flushText();
				tokens.push({ type: 'emoji', shortcode: code, url: emojiUrl, address: own(sets, code) });
			} else pushText(m[3]);
		} else if (m[4]) {
			flushText();
			tokens.push({ type: 'hashtag', tag: m[4].slice(1) });
		}
		last = index + consumed.length;
	}
	pushText(content.slice(last));
	flushText();
	// 画像・動画の投稿（NIP-68 kind:20、NIP-71 kind:21・22）は、画像・動画が本文ではなく imeta タグにある。
	// 本文に無いものを本文の後ろに足す（前は本文の字だけが出て、画像が出なかった）
	if (MEDIA_KINDS.has(event.kind)) {
		const inContent = new Set(tokens.flatMap((t) => (t.type === 'image' || t.type === 'video' || t.type === 'audio' ? [t.url] : [])));
		for (const [url, fields] of imeta) {
			if (inContent.has(url) || !/^https?:\/\//i.test(url)) continue;
			const media = mediaType(url, imeta) ?? (event.kind === 20 ? 'image' : 'video');
			const prev = tokens.at(-1)?.type;
			if (tokens.length > 0 && prev !== 'image' && prev !== 'video' && prev !== 'audio') {
				tokens.push({ type: 'text', text: '\n' });
			}
			const dim = media === 'image' ? fields.dim : undefined;
			const poster = media === 'video' ? fields.image : undefined;
			tokens.push({ type: media, url, ...(fields.alt ? { alt: fields.alt } : {}), ...(dim ? { dim } : {}), ...(poster ? { poster } : {}) });
			inContent.add(url);
		}
	}
	return tokens;
}

/** 画像・動画が imeta タグにある投稿の種類（NIP-68・NIP-71） */
const MEDIA_KINDS = new Set([20, 21, 22]);

/** 本文の部品。gallery はタイムラインで縦に1枚ずつ並べる画像のまとまり */
export type ContentPart = Token | { type: 'gallery'; urls: string[] };

/**
 * 続いている画像（間が空白・改行だけのもの）を1つの gallery にまとめる（タイムラインで小さいサムネイルを縦に1枚ずつ並べる）。
 * 間の空白・改行は消す。1枚だけの画像も gallery にする
 */
export function groupImages(tokens: Token[]): ContentPart[] {
	const out: ContentPart[] = [];
	for (const t of tokens) {
		if (t.type !== 'image') {
			out.push(t);
			continue;
		}
		const last = out.at(-1);
		const beforeLast = out.at(-2);
		if (last?.type === 'gallery') {
			last.urls.push(t.url);
		} else if (last?.type === 'text' && !last.text.trim() && beforeLast?.type === 'gallery') {
			out.pop();
			beforeLast.urls.push(t.url);
		} else {
			out.push({ type: 'gallery', urls: [t.url] });
		}
	}
	return out;
}

/**
 * カスタム絵文字（NIP-30）の読み上げ名。「:kusa_wa:」はコロンごと読まれて聞き取りにくいので「絵文字 kusa wa」にする。
 * 画像の alt は「:kusa_wa:」のまま（本文をコピーしたときにショートコードで残るように）にして、aria-label でこれを付ける
 */
export function emojiLabel(shortcode: string): string {
	const words = shortcode.replace(/[_-]+/g, ' ').trim();
	return t.note.emojiName(words || shortcode);
}

/**
 * 画像・動画の読み上げ名。説明（imeta の alt）があればそれを使い、複数あるときは何枚目かを添える。
 * 説明が無いときは「画像 2枚目（全3枚）」のように（1つだけなら「画像」「動画」）。n は 1 から
 */
export function mediaName(type: 'image' | 'video', n: number, total: number, alt?: string): string {
	const word = type === 'image' ? t.note.mediaImage : t.note.mediaVideo;
	const video = type === 'video';
	const pos = total > 1 ? t.note.mediaPos(word, n, total, video) : word;
	if (!alt) return pos;
	return total > 1 ? t.note.mediaAltPos(alt, word, n, total, video) : alt;
}

/** 本文に画像・動画・音声があるか（表示のとき Media・AudioPlayer で出すものと同じ判定。プロフィールの「メディア」タブで使う） */
export function hasMedia(event: NostrEvent): boolean {
	return tokenize(event).some((t) => t.type === 'image' || t.type === 'video' || t.type === 'audio');
}

/**
 * ハッシュタグがカラーコード（#RRGGBB）なら、その色（#付き）を返す。
 * nostter と同じく16進6桁だけを色とみなす（3桁・8桁は色見本を出さない）。
 */
export function hashtagColor(tag: string): string | undefined {
	return /^[0-9a-fA-F]{6}$/.test(tag) ? `#${tag}` : undefined;
}

/** 名前などの短い文字列のカスタム絵文字だけ置き換える（sets はショートコード → 絵文字セットのアドレス） */
export function emojify(
	text: string,
	emojis: Record<string, string>,
	sets: Record<string, string> = {}
): Token[] {
	const tokens: Token[] = [];
	let last = 0;
	for (const m of text.matchAll(/:([a-zA-Z0-9_-]+):/g)) {
		const url = own(emojis, m[1]);
		if (!url) continue;
		const index = m.index ?? 0;
		if (index > last) tokens.push({ type: 'text', text: text.slice(last, index) });
		tokens.push({ type: 'emoji', shortcode: m[1], url, address: own(sets, m[1]) });
		last = index + m[0].length;
	}
	if (last < text.length) tokens.push({ type: 'text', text: text.slice(last) });
	return tokens;
}

/**
 * 一覧で1行に出す本文の抜粋。nostr: の参照（引用元の nevent・npub など）は除き、
 * 空白・改行は1つの空白にまとめる
 */
export function previewText(event: NostrEvent): string {
	return resolveTagRefs(event.content, event.tags)
		.replace(/nostr:[a-z]+1[02-9ac-hj-np-z]+/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}
