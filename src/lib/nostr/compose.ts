import type { ComposerOutput } from './post';

/**
 * okra の投稿画面（eHagaki の代わり）で、入力から `ComposerOutput`（buildPost に渡すもの）を作る。
 * 本文・ハッシュタグ・CW・imeta の作り方は eHagaki（Host-owned Composer Lite）に合わせる
 * （2026-11-17 公開の配布物の hostOwnedComposer.ts・hashtagManager.ts・imetaTag.ts・editorDocumentUtils.ts で確認）。
 * 返信・引用・チャンネルの e/p/q タグは、今までどおり buildPost が決める
 */

/** ハッシュタグ：行頭か空白（全角スペースを含む）のあとの #…（eHagaki と同じ式） */
const HASHTAG = /(?:^|[\s　])#([^\s　#]+)/g;

/** 本文のハッシュタグ（出てきた順。同じものは1つ） */
export function hashtagsOf(text: string): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const m of text.matchAll(HASHTAG)) {
		const tag = m[1];
		if (!tag || seen.has(tag)) continue;
		seen.add(tag);
		out.push(tag);
	}
	return out;
}

/** ハッシュタグの t タグ（NIP-24 のとおり小文字）。大文字小文字だけ違うものは1つにする */
export function hashtagTags(text: string): string[][] {
	const out: string[][] = [];
	const seen = new Set<string>();
	for (const tag of hashtagsOf(text)) {
		const lower = tag.toLowerCase();
		if (seen.has(lower)) continue;
		seen.add(lower);
		out.push(['t', lower]);
	}
	return out;
}

export interface ContentWarning {
	enabled: boolean;
	reason: string;
}

/**
 * CW（NIP-36）。eHagaki と同じく、CW をオンにしたときか、ハッシュタグに #nsfw があるときに content-warning を付ける。
 * CW をオンにして #nsfw が無ければ、t タグの nsfw も足す
 */
export function contentWarningTags(tTags: string[][], cw: ContentWarning): string[][] {
	const nsfw = tTags.some((t) => t[0] === 't' && t[1] === 'nsfw');
	if (!cw.enabled && !nsfw) return [];
	const reason = cw.reason.trim();
	const out = [reason ? ['content-warning', reason] : ['content-warning']];
	if (cw.enabled && !nsfw) out.push(['t', 'nsfw']);
	return out;
}

/** 添付した画像・動画（アップロードが済んだもの）。値は imeta（NIP-92）に入れる */
export interface UploadedMedia {
	url: string;
	m: string;
	x?: string;
	ox?: string;
	size?: string;
	dim?: string;
	blurhash?: string;
	alt?: string;
}

/** imeta の項目の並び（eHagaki が使う nostr-tools の NIP-94 のテンプレートと同じ順） */
const IMETA_ORDER = ['m', 'x', 'ox', 'size', 'dim', 'blurhash', 'alt'] as const;

export function imetaTag(media: UploadedMedia): string[] {
	const tag = ['imeta', `url ${media.url}`];
	for (const key of IMETA_ORDER) {
		const value = media[key]?.trim();
		if (value) tag.push(`${key} ${value}`);
	}
	return tag;
}

/**
 * 本文。添付の URL は1行に1つずつ、本文のあとに並べる
 * （eHagaki は画像を入力欄の中の1行として置き、行を改行でつないでいた）
 */
export function composeContent(text: string, urls: string[]): string {
	const body = text.replace(/\s+$/, '');
	return [...(body ? [body] : []), ...urls].join('\n');
}

// ---- カスタム絵文字（NIP-30） ----

/** 投稿で使えるカスタム絵文字（address は絵文字セット kind:30030 のアドレス。emoji タグの4つ目） */
export interface ComposerEmoji {
	shortcode: string;
	url: string;
	address?: string;
}

/** ショートコードに使える文字（eHagaki の setCustomEmojis が受け付けるものと同じ） */
const SHORTCODE = /^[\p{L}\p{N}_+-]{1,64}$/u;
/** 本文の中の :shortcode: */
const EMOJI_IN_TEXT = /:([\p{L}\p{N}_+-]{1,64}):/gu;

function isHttpUrl(url: string): boolean {
	try {
		const { protocol } = new URL(url);
		return protocol === 'https:' || protocol === 'http:';
	} catch {
		return false;
	}
}

/** 自分の絵文字のうち、投稿に使えるもの（ショートコードと URL が正しいもの） */
export function usableEmojis(emojis: readonly ComposerEmoji[]): ComposerEmoji[] {
	return emojis.filter((e) => SHORTCODE.test(e.shortcode) && isHttpUrl(e.url));
}

function sameEmoji(a: ComposerEmoji, b: ComposerEmoji): boolean {
	return a.url === b.url && (a.address ?? '') === (b.address ?? '');
}

/** 本文に :name: があるか */
function usedInText(text: string, name: string): boolean {
	return text.includes(`:${name}:`);
}

/**
 * 絵文字を入れるときに本文に書く名前。eHagaki と同じく、同じ名前の違う絵文字がもう本文にあれば _2・_3… を付ける。
 * chosen は「本文に書いた名前 → 選んだ絵文字」
 */
export function emojiAlias(emoji: ComposerEmoji, chosen: Readonly<Record<string, ComposerEmoji>>, text: string): string {
	const free = (name: string) => {
		const other = chosen[name];
		return !other || sameEmoji(other, emoji) || !usedInText(text, name);
	};
	if (free(emoji.shortcode)) return emoji.shortcode;
	for (let n = 2; ; n++) {
		const name = `${emoji.shortcode}_${n}`;
		// 64 文字を超えるときは付けられないので、元の名前で上書きする
		if (name.length > 64) return emoji.shortcode;
		if (free(name)) return name;
	}
}

/**
 * 本文の :name: に当たる絵文字。選んで入れたもの（chosen）を先に、無ければ自分の絵文字の同じショートコード（最初のもの）。
 * 名前 → 絵文字（本文に出てくる順）
 */
export function resolveEmojis(
	text: string,
	chosen: Readonly<Record<string, ComposerEmoji>>,
	catalog: readonly ComposerEmoji[]
): Map<string, ComposerEmoji> {
	const out = new Map<string, ComposerEmoji>();
	for (const m of text.matchAll(EMOJI_IN_TEXT)) {
		const name = m[1];
		if (out.has(name)) continue;
		const emoji = chosen[name] ?? catalog.find((e) => e.shortcode === name);
		if (emoji) out.set(name, emoji);
	}
	return out;
}

/** emoji タグ（NIP-30）。セットの絵文字は4つ目にセットのアドレス（eHagaki と同じ） */
export function emojiTags(resolved: ReadonlyMap<string, ComposerEmoji>): string[][] {
	return [...resolved].map(([name, e]) => ['emoji', name, e.url, ...(e.address ? [e.address] : [])]);
}

/** プレビュー用に、本文を文字と絵文字に分ける */
export type PreviewToken = { type: 'text'; text: string } | { type: 'emoji'; name: string; emoji: ComposerEmoji };

export function previewTokens(text: string, resolved: ReadonlyMap<string, ComposerEmoji>): PreviewToken[] {
	const out: PreviewToken[] = [];
	let last = 0;
	for (const m of text.matchAll(EMOJI_IN_TEXT)) {
		const emoji = resolved.get(m[1]);
		if (!emoji) continue;
		const index = m.index ?? 0;
		if (index > last) out.push({ type: 'text', text: text.slice(last, index) });
		out.push({ type: 'emoji', name: m[1], emoji });
		last = index + m[0].length;
	}
	if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
	return out;
}

/** 全角の英数字・記号（！〜～）を半角にする。1文字は1文字のままなので、位置は変わらない */
export function toHalfWidth(text: string): string {
	return text.replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

/**
 * カーソルの直前が :xx（入力中のショートコード）なら、その位置と文字。eHagaki と同じく、
 * :: や /: のあと（完成した :name: のすぐあとは除く）と、URL の中では候補を出さない。
 * 日本語のキーボードで打った全角の「：」や英数字も、半角と同じに扱う（query は半角にしたもの）
 */
export function emojiQueryAt(text: string, caret: number): { start: number; query: string } | null {
	const before = toHalfWidth(text.slice(0, caret));
	const m = /:([\p{L}\p{N}_+-]{1,64})$/u.exec(before);
	if (!m) return null;
	const start = m.index;
	const prev = before.slice(0, start);
	const prevChar = prev.at(-1);
	if (prevChar === '/') return null;
	if (prevChar === ':' && !/:[\p{L}\p{N}_+-]{1,64}:$/u.test(prev)) return null;
	const lastSpace = Math.max(prev.lastIndexOf(' '), prev.lastIndexOf('\n'), prev.lastIndexOf('\t'), prev.lastIndexOf('\u3000'));
	if (/^[a-z][a-z0-9+.-]*:\/\/\S*$/i.test(before.slice(lastSpace + 1))) return null;
	return { start, query: m[1] };
}

/** 候補（ショートコードの小文字の部分一致。前方一致を先に。eHagaki と同じく 30 件まで） */
export function searchEmojis(catalog: readonly ComposerEmoji[], query: string, limit = 30): ComposerEmoji[] {
	const q = query.toLowerCase();
	const prefix: ComposerEmoji[] = [];
	const rest: ComposerEmoji[] = [];
	for (const e of catalog) {
		const s = e.shortcode.toLowerCase();
		if (s.startsWith(q)) prefix.push(e);
		else if (s.includes(q)) rest.push(e);
	}
	return [...prefix, ...rest].slice(0, limit);
}

/** 本文の from〜to を :name: に置き換える。カーソルは絵文字のすぐあと */
export function insertEmojiText(text: string, from: number, to: number, name: string): { text: string; caret: number } {
	const inserted = `:${name}:`;
	return { text: text.slice(0, from) + inserted + text.slice(to), caret: from + inserted.length };
}

export interface ComposeInput {
	text: string;
	media: UploadedMedia[];
	contentWarning: ContentWarning;
	context: ComposerOutput['context'];
	/** 選んで入れた絵文字（本文に書いた名前 → 絵文字） */
	emojis?: Readonly<Record<string, ComposerEmoji>>;
	/** 自分の絵文字（手で打ったショートコードにも使う） */
	catalog?: readonly ComposerEmoji[];
}

/** 入力から buildPost に渡すものを作る。タグの順は eHagaki と同じ（t → content-warning → emoji → imeta） */
export function composeOutput(input: ComposeInput): ComposerOutput {
	const tTags = hashtagTags(input.text);
	const tags = [
		...tTags,
		...contentWarningTags(tTags, input.contentWarning),
		...emojiTags(resolveEmojis(input.text, input.emojis ?? {}, input.catalog ?? [])),
		...input.media.filter((m) => m.url && m.m).map(imetaTag)
	];
	return {
		content: composeContent(
			input.text,
			input.media.map((m) => m.url)
		),
		tags,
		context: input.context
	};
}
