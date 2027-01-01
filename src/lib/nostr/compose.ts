import * as nip19 from 'nostr-tools/nip19';
import type { ComposerOutput } from './post';
import { HASHTAG_BEFORE, HASHTAG_RE } from './hashtag';
import { own } from '../own';

/**
 * okra の投稿画面（eHagaki の代わり）で、入力から `ComposerOutput`（buildPost に渡すもの）を作る。
 * 本文・ハッシュタグ・CW・imeta の作り方は eHagaki（Host-owned Composer Lite）に合わせる
 * （2026-11-17 公開の配布物の hostOwnedComposer.ts・hashtagManager.ts・imetaTag.ts・editorDocumentUtils.ts で確認）。
 * 返信・引用・チャンネルの e/p/q タグは、今までどおり buildPost が決める
 */

/** 本文のハッシュタグ（出てきた順。同じものは1つ）。切り方は表示と同じ（hashtag.ts） */
export function hashtagsOf(text: string): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const m of text.matchAll(HASHTAG_RE)) {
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

// ---- ハッシュタグの候補・固定（テレビ実況用、2026-12-09） ----

/**
 * カーソルの直前が #xx（入力中のハッシュタグ）なら、その位置（# の位置）と文字（# だけでもよい）。
 * 本文のハッシュタグと同じく、行頭・空白・開き括弧などのあとの # だけ（hashtag.ts）。全角の「＃」・英数字も半角と同じに扱う
 */
const QUERY_RE = new RegExp(String.raw`(?:^|[${HASHTAG_BEFORE}])#([^\s\u3000#]{0,64})$`, 'u');

export function hashtagQueryAt(text: string, caret: number): { start: number; query: string } | null {
	const before = toHalfWidth(text.slice(0, caret));
	const m = QUERY_RE.exec(before);
	if (!m) return null;
	return { start: before.length - m[1].length - 1, query: m[1] };
}

/** ハッシュタグの候補（最近使ったもの・TL で見かけたもの） */
export interface HashtagCandidate {
	tag: string;
	/** TL で直近に見かけた投稿の数（最近使ったものだけのときは undefined） */
	count?: number;
}

/** 候補を絞る（大文字小文字は区別しない。前方一致を先に。並びは渡した順） */
export function searchHashtags(candidates: readonly HashtagCandidate[], query: string, limit = 20): HashtagCandidate[] {
	const q = query.toLowerCase();
	const prefix: HashtagCandidate[] = [];
	const rest: HashtagCandidate[] = [];
	for (const c of candidates) {
		const s = c.tag.toLowerCase();
		if (s === q) continue;
		if (s.startsWith(q)) prefix.push(c);
		else if (s.includes(q)) rest.push(c);
	}
	return [...prefix, ...rest].slice(0, limit);
}

/** 本文の from〜to を #tag にして空白を1つ空ける。カーソルは空白のあと */
export function insertHashtagText(text: string, from: number, to: number, tag: string): { text: string; caret: number } {
	const after = text.slice(to);
	const inserted = `#${tag}` + (/^[\s\u3000]/.test(after) ? '' : ' ');
	return { text: text.slice(0, from) + inserted + after, caret: from + inserted.length + (inserted.endsWith(' ') ? 0 : 1) };
}

/**
 * 固定したハッシュタグを本文の最後に改行して付ける。本文にもうあるもの（大文字小文字は区別しない）は付けない。
 * 本文が空なら、タグだけにする
 */
export function withPinnedHashtags(text: string, pinned: readonly string[]): string {
	const have = new Set(hashtagsOf(text).map((t) => t.toLowerCase()));
	const add: string[] = [];
	for (const tag of pinned) {
		const lower = tag.toLowerCase();
		if (!tag || have.has(lower)) continue;
		have.add(lower);
		add.push(`#${tag}`);
	}
	if (add.length === 0) return text;
	const body = text.replace(/[\s\u3000]+$/u, '');
	return body ? `${body}\n${add.join(' ')}` : add.join(' ');
}

/**
 * 本文から #tag を取り除く（大文字小文字は区別しない。全部の箇所）。前の空白ごと消し、行頭なら後ろの空白を消す。タグだけの行は行ごと消す。
 * 固定した（ピンを付けた）タグは投稿のときに最後に付くので、本文からは外す（2026-12-09）
 */
export function removeHashtagText(text: string, tag: string): string {
	const target = `#${tag}`.toLowerCase();
	return text
		.split('\n')
		.map((line) => {
			// 語と空白に分けて、#tag の語とその前（行頭なら後ろ）の空白を消す
			const parts = line.split(/([ \t\u3000]+)/);
			for (let i = 0; i < parts.length; i += 2) {
				if (parts[i].toLowerCase() !== target) continue;
				if (i > 0) parts.splice(i - 1, 2);
				else parts.splice(0, 2);
				i -= 2;
			}
			const out = parts.join('');
			// タグだけの行だったら、行ごと消す
			return out === '' && line !== '' ? null : out;
		})
		.filter((line) => line !== null)
		.join('\n');
}

/**
 * ピンを外したタグを本文に戻す（最後に付ける）。本文にもうあれば何もしない。
 * 最後の行がハッシュタグだけなら同じ行に空白で続け、そうでなければ改行して付ける（2026-12-09）
 */
export function restoreHashtagText(text: string, tag: string): string {
	if (hashtagsOf(text).some((t) => t.toLowerCase() === tag.toLowerCase())) return text;
	const body = text.replace(/[\s\u3000]+$/u, '');
	if (!body) return `#${tag} `;
	const last = body.slice(body.lastIndexOf('\n') + 1);
	const tagsOnly = last.split(/[ \t\u3000]+/).every((w) => /^#[^\s\u3000#]+$/u.test(w));
	return `${body}${tagsOnly ? ' ' : '\n'}#${tag} `;
}

/** 固定・候補に使えるハッシュタグの名前にする（先頭の # と空白を取る。空白や # が中にあれば使えない） */
export function normalizeHashtag(input: string): string | null {
	const tag = toHalfWidth(input).trim().replace(/^#+/, '');
	if (!tag || /[\s\u3000#]/u.test(tag) || tag.length > 64) return null;
	return tag;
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

// ---- 並べる（画像・引用を本文の行のあいだに置く。2026-12-04） ----

/**
 * 本文の行のあいだに置いた画像・引用の場所。after は「空でない行を何行書いたあとか」（0 は先頭）。
 * ord は同じ場所に置いたものの並び（小さいほうが上）
 */
export interface Placement {
	after: number;
	ord: number;
}

/** 空でない行（空白だけの行も空とみなす）の数 */
export function countLines(text: string): number {
	return text.split('\n').filter((l) => l.trim() !== '').length;
}

/** 空でない行の中身（並べる画面で1行ずつ出す） */
export function textLines(text: string): string[] {
	return text.split('\n').filter((l) => l.trim() !== '');
}

/**
 * 本文の書き換えに合わせて、置いた場所をずらす。書き換えた所より下の行のあいだに置いたものは、
 * 増えた（減った）行の数だけ一緒に動く（同じ文の下にいる）。行が無くなって場所が無くなったものは最後に回す
 */
export function shiftPlacements(
	before: string,
	after: string,
	placements: Readonly<Record<string, Placement>>
): Record<string, Placement> {
	const keys = Object.keys(placements);
	if (before === after || keys.length === 0) return { ...placements };
	let prefix = 0;
	const max = Math.min(before.length, after.length);
	while (prefix < max && before[prefix] === after[prefix]) prefix++;
	let suffix = 0;
	while (suffix < max - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
	// 書き換えた所より後ろで始まる、空でない行の数（そのまま残る行）
	const tailStart = before.length - suffix;
	let kept = 0;
	let pos = 0;
	for (const line of before.split('\n')) {
		if (pos >= tailStart && line.trim() !== '') kept++;
		pos += line.length + 1;
	}
	const oldTotal = countLines(before);
	const newTotal = countLines(after);
	const delta = newTotal - oldTotal;
	const out: Record<string, Placement> = {};
	for (const key of keys) {
		const p = placements[key];
		// 次の行がそのまま残る行なら、その行についていく
		const moved = p.after >= oldTotal - kept ? p.after + delta : Math.min(p.after, newTotal);
		out[key] = { after: Math.max(0, moved), ord: p.ord };
	}
	return out;
}

/** 本文の行のあいだに入れるもの（uri は画像の URL か nostr:nevent…） */
export interface PlacedItem {
	after: number;
	ord: number;
	uri: string;
}

/**
 * 並べた本文。置いたものは、その行のすぐ下に1行ずつ入る。場所が無くなったもの（行が減った）は本文の最後に、
 * 置いていない添付の URL はそのあとに1行ずつ（composeContent と同じ）
 */
export function arrangeContent(text: string, placed: readonly PlacedItem[], tailUrls: readonly string[]): string {
	const body = text.replace(/\s+$/, '');
	const total = countLines(body);
	const sorted = [...placed].sort((a, b) => a.ord - b.ord);
	const at = (k: number) => sorted.filter((p) => p.after === k).map((p) => p.uri);
	const out: string[] = [...at(0)];
	let k = 0;
	if (body) {
		for (const line of body.split('\n')) {
			out.push(line);
			if (line.trim() === '') continue;
			k++;
			if (k < total) out.push(...at(k));
		}
	}
	const overflow = sorted.filter((p) => p.after >= total && (p.after > 0 || total > 0)).map((p) => p.uri);
	return [...out, ...overflow, ...tailUrls].join('\n');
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
		const other = own(chosen, name);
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
		const emoji = own(chosen, name) ?? catalog.find((e) => e.shortcode === name);
		if (emoji) out.set(name, emoji);
	}
	return out;
}

/** emoji タグ（NIP-30）。セットの絵文字は4つ目にセットのアドレス（eHagaki と同じ） */
export function emojiTags(resolved: ReadonlyMap<string, ComposerEmoji>): string[][] {
	return [...resolved].map(([name, e]) => ['emoji', name, e.url, ...(e.address ? [e.address] : [])]);
}

/** プレビュー用に、本文を文字と絵文字・メンションに分ける */
export type PreviewToken =
	| { type: 'text'; text: string }
	| { type: 'emoji'; name: string; emoji: ComposerEmoji }
	| { type: 'mention'; label: string; pubkey: string };

function emojiTokens(text: string, resolved: ReadonlyMap<string, ComposerEmoji>): PreviewToken[] {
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

export function previewTokens(
	text: string,
	resolved: ReadonlyMap<string, ComposerEmoji>,
	mentions: Readonly<Record<string, string>> = {}
): PreviewToken[] {
	const out: PreviewToken[] = [];
	let last = 0;
	for (const m of findMentions(text, mentions)) {
		if (m.index > last) out.push(...emojiTokens(text.slice(last, m.index), resolved));
		out.push({ type: 'mention', label: m.label, pubkey: m.pubkey });
		last = m.index + m.label.length + 1;
	}
	if (last < text.length) out.push(...emojiTokens(text.slice(last), resolved));
	return out;
}

/** 本文に、選んで入れたメンションがあるか */
export function hasMentions(text: string, mentions: Readonly<Record<string, string>>): boolean {
	return findMentions(text, mentions).length > 0;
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

// ---- メンション（NIP-27） ----

/** メンションの候補にする人（rank が小さいほど前。0＝リプライ先・引用元など、1＝フォロー、2＝ほか） */
export interface MentionCandidate {
	pubkey: string;
	displayName: string;
	name: string;
	nip05: string;
	rank: number;
}

/** @ の前に来てもよくない文字（メールアドレス・URL の中の @ では候補を出さない） */
const MENTION_BLOCKED_BEFORE = /[A-Za-z0-9._%+\-/]/;

/**
 * カーソルの直前が @xx（入力中のメンション）なら、その位置と文字（@ だけでもよい）。
 * 空白と @ は含めない。全角の「＠」・英数字も半角と同じに扱う
 */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
	const before = toHalfWidth(text.slice(0, caret));
	const m = /@([^\s\u3000@]{0,32})$/u.exec(before);
	if (!m) return null;
	const prev = before.slice(0, m.index).at(-1);
	if (prev && MENTION_BLOCKED_BEFORE.test(prev)) return null;
	return { start: m.index, query: m[1] };
}

/** 本文に書く名前（空白は1つにまとめ、@ は除く。長すぎるものは切る） */
export function mentionLabel(displayName: string, fallback: string): string {
	const label = displayName.replace(/@/g, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
	return label || fallback;
}

/** 本文に @label があるか（前の文字が @ の前に来てもよい文字のときだけ数える） */
function mentionUsedInText(text: string, label: string): boolean {
	const token = `@${label}`;
	for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1)) {
		const prev = text[i - 1];
		if (!prev || !MENTION_BLOCKED_BEFORE.test(prev)) return true;
	}
	return false;
}

/** メンションを入れるときの名前。同じ名前の別の人がもう本文にいれば _2・_3… を付ける */
export function mentionAlias(label: string, pubkey: string, chosen: Readonly<Record<string, string>>, text: string): string {
	const free = (name: string) => {
		const other = own(chosen, name);
		return !other || other === pubkey || !mentionUsedInText(text, name);
	};
	if (free(label)) return label;
	for (let n = 2; ; n++) if (free(`${label}_${n}`)) return `${label}_${n}`;
}

/** 本文の中の @label（選んで入れたもの）。長い名前を先に見て、短い名前が長い名前の一部に当たらないようにする */
function findMentions(text: string, chosen: Readonly<Record<string, string>>): { index: number; label: string; pubkey: string }[] {
	const labels = Object.keys(chosen).sort((a, b) => b.length - a.length);
	const out: { index: number; label: string; pubkey: string }[] = [];
	const taken = new Array<boolean>(text.length).fill(false);
	for (const label of labels) {
		const token = `@${label}`;
		for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1)) {
			const prev = text[i - 1];
			if (prev && MENTION_BLOCKED_BEFORE.test(prev)) continue;
			if (taken.slice(i, i + token.length).some(Boolean)) continue;
			taken.fill(true, i, i + token.length);
			out.push({ index: i, label, pubkey: chosen[label] });
		}
	}
	return out.sort((a, b) => a.index - b.index);
}

/**
 * 本文の @label を nostr:npub… にする（NIP-27）。すぐあとに英数字が続くときは、npub の続きと読まれないよう空白を入れる
 */
export function applyMentions(text: string, chosen: Readonly<Record<string, string>>): string {
	let out = '';
	let last = 0;
	for (const m of findMentions(text, chosen)) {
		out += text.slice(last, m.index) + `nostr:${nip19.npubEncode(m.pubkey)}`;
		last = m.index + m.label.length + 1;
		if (/^[A-Za-z0-9]/.test(text.slice(last))) out += ' ';
	}
	return out + text.slice(last);
}

/**
 * 検索欄の @label（選んで入れたユーザー）を取り出す。返す text は @label を除いて空白を詰めたもの、
 * pubkeys は出てきた順（重ならない）
 */
export function extractMentions(
	text: string,
	chosen: Readonly<Record<string, string>>
): { text: string; pubkeys: string[] } {
	let out = '';
	let last = 0;
	const pubkeys: string[] = [];
	for (const m of findMentions(text, chosen)) {
		out += text.slice(last, m.index) + ' ';
		last = m.index + m.label.length + 1;
		if (!pubkeys.includes(m.pubkey)) pubkeys.push(m.pubkey);
	}
	out += text.slice(last);
	return { text: out.replace(/[\s\u3000]+/g, ' ').trim(), pubkeys };
}

/** 候補を探す（表示名・名前の前方一致 → 部分一致 → nip05 → npub の順、同じなら rank の順）。query が空なら rank の順 */
export function searchMentions(candidates: readonly MentionCandidate[], query: string, limit = 20): MentionCandidate[] {
	const q = query.toLowerCase();
	const scored: { c: MentionCandidate; score: number; order: number }[] = [];
	candidates.forEach((c, order) => {
		let score: number;
		if (!q) score = 0;
		else {
			const names = [c.displayName, c.name].map((n) => n.toLowerCase()).filter(Boolean);
			if (names.some((n) => n.startsWith(q))) score = 0;
			else if (names.some((n) => n.includes(q))) score = 1;
			else if (c.nip05.toLowerCase().includes(q)) score = 2;
			else if (q.startsWith('npub1') ? nip19.npubEncode(c.pubkey).startsWith(q) : false) score = 3;
			else return;
		}
		scored.push({ c, score, order });
	});
	scored.sort((a, b) => a.score - b.score || a.c.rank - b.c.rank || a.order - b.order);
	return scored.slice(0, limit).map((s) => s.c);
}

/** 本文の @名前 を、ひと続きの文字として入れる（すぐあとに空白を付ける）。カーソルは空白のあと */
export function insertMentionText(text: string, from: number, to: number, label: string): { text: string; caret: number } {
	const inserted = `@${label} `;
	const rest = text.slice(to).replace(/^ /, '');
	return { text: text.slice(0, from) + inserted + rest, caret: from + inserted.length };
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
	/** 選んで入れたメンション（本文に書いた名前 → 公開鍵）。送るときに nostr:npub… にする */
	mentions?: Readonly<Record<string, string>>;
	/** 本文の行のあいだに置いた画像（URL）・引用（nostr:nevent…）。media の URL のうちここに無いものは最後に付く */
	placed?: readonly PlacedItem[];
}

/** 入力から buildPost に渡すものを作る。タグの順は eHagaki と同じ（t → content-warning → emoji → imeta） */
export function composeOutput(input: ComposeInput): ComposerOutput {
	// メンションの名前（表示名）に # や :x: が入っていても、ハッシュタグ・絵文字にしない
	const body = applyMentions(input.text, input.mentions ?? {});
	const tTags = hashtagTags(body);
	const tags = [
		...tTags,
		...contentWarningTags(tTags, input.contentWarning),
		...emojiTags(resolveEmojis(body, input.emojis ?? {}, input.catalog ?? [])),
		...input.media.filter((m) => m.url && m.m).map(imetaTag)
	];
	return {
		content: input.placed?.length
			? arrangeContent(
					body,
					input.placed,
					input.media.map((m) => m.url).filter((url) => !input.placed!.some((p) => p.uri === url))
				)
			: composeContent(
					body,
					input.media.map((m) => m.url)
				),
		tags,
		context: input.context
	};
}

// ---- 貼り付けた投稿の ID を引用にする ----

/** 引用欄に入れる投稿の参照（貼り付けた nevent / note から） */
export interface QuoteRef {
	/** イベント ID。naddr ならアドレス（kind:公開鍵:d） */
	id: string;
	relays: string[];
	author?: string;
	/** naddr（記事・絵文字セットなど、アドレス指定のイベント）から入れたとき */
	address?: { kind: number; pubkey: string; identifier: string };
}

/**
 * 投稿の ID（nostr:nevent1… / nostr:note1… / nostr:naddr1…。nostr: なしも）。
 * URL の一部（https://njump.me/nevent1… など）や単語の途中は除く。
 * JSON からコピーした本文では改行が \n の2文字になっているので、そのすぐあとの ID は拾う（\nnostr:nevent1…）
 */
const PASTED_REF = /(?<![/:.]|(?<!\\)\w)(?:nostr:)?((?:nevent1|note1|naddr1)[a-z0-9]+)/gi;

/** 本文に打った投稿の ID。nostr: が付いたものだけ（本文に ID をそのまま書きたいときもあるので）。URL の一部は除く */
const TYPED_REF = /(?<![/\w])nostr:((?:nevent1|note1|naddr1)[a-z0-9]+)/gi;

/** 投稿の ID（nevent1… / note1… / naddr1…）を引用欄に入れる形に。読めなければ undefined */
function quoteRefOf(bech: string): QuoteRef | undefined {
	try {
		const decoded = nip19.decode(bech.toLowerCase());
		if (decoded.type === 'note') return { id: decoded.data, relays: [] };
		if (decoded.type === 'nevent') {
			return {
				id: decoded.data.id,
				relays: (decoded.data.relays ?? []).filter((r) => r.startsWith('wss://')),
				...(decoded.data.author ? { author: decoded.data.author } : {})
			};
		}
		if (decoded.type === 'naddr') {
			const { kind, pubkey, identifier } = decoded.data;
			return {
				id: `${kind}:${pubkey}:${identifier}`,
				relays: (decoded.data.relays ?? []).filter((r) => r.startsWith('wss://')),
				author: pubkey,
				address: { kind, pubkey, identifier }
			};
		}
	} catch {
		// 打ちかけ・壊れた ID
	}
	return undefined;
}

/** 文から投稿の ID を抜き、そこに印（CUT）を残す。lines は、それぞれの ID が「残りの文の、空でない行を何行書いたあと」にあったか（Placement の after） */
function cutQuoteRefs(pasted: string): { rest: string; refs: QuoteRef[]; lines: number[] } {
	const refs: QuoteRef[] = [];
	const lines: number[] = [];
	let rest = '';
	let last = 0;
	for (const m of pasted.matchAll(PASTED_REF)) {
		const ref = quoteRefOf(m[1]);
		if (!ref) continue;
		rest += pasted.slice(last, m.index);
		const line = countLines(rest.replaceAll(CUT, ''));
		rest += CUT;
		last = m.index + m[0].length;
		if (refs.some((r) => r.id === ref.id)) continue;
		refs.push(ref);
		lines.push(line);
	}
	return { rest: rest + pasted.slice(last), refs, lines };
}

/**
 * before から after への書き換えで、投稿の ID とほかの文がまとめて入ったか。
 * スマホのキーボードのクリップボードから貼ると paste が起きず、打ったのと同じに見えるので、これで見分ける
 */
export function pastedWithQuoteRefs(before: string, after: string): boolean {
	const grown = after.length - before.length;
	if (grown <= 0) return false;
	let prefix = 0;
	while (prefix < before.length && before[prefix] === after[prefix]) prefix++;
	const inserted = after.slice(prefix, prefix + grown);
	const { text, refs } = extractQuoteRefs(inserted);
	return refs.length > 0 && text !== '';
}

/** ID のあった所の印。ID だけの行を行ごと消すのに使う */
const CUT = '\0';

/** 印を消し、行末の空白と続く空行を詰める。ID だけだった行は行ごと消す（空行が増えないように） */
function tidyRest(rest: string): string {
	return rest
		.replace(/^[ \t　]*(?:\0[ \t　]*)+\n/gm, '')
		.replaceAll(CUT, '')
		.replace(/[ \t　]+$/gm, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/**
 * 貼り付けた文から投稿の ID を取り出す。取り出した ID は文から消し、残りの文と、ID（出てきた順・同じものは1つ）を返す。
 * ID が無いときは refs が空で text はそのまま
 */
export function extractQuoteRefs(pasted: string): { text: string; refs: QuoteRef[] } {
	const { rest, refs } = cutQuoteRefs(pasted);
	return { text: refs.length === 0 ? pasted : tidyRest(rest), refs };
}

/**
 * 投稿の ID が入った文を、本文の start〜end に貼り付ける。ID は本文に入れずに refs で返し、
 * lines に、貼り付けたあとの本文の空でない行を何行書いたあとに置くか（Placement の after）を入れる。ID が無ければ null
 */
export function pasteQuoteRefs(
	text: string,
	start: number,
	end: number,
	pasted: string
): { text: string; caret: number; refs: QuoteRef[]; lines: number[] } | null {
	const { rest, refs, lines } = cutQuoteRefs(pasted);
	if (refs.length === 0) return null;
	const before = text.slice(0, start);
	const after = text.slice(end);
	let body = tidyRest(rest);
	if (body) {
		// 前後の文とのあいだにあった改行は残す（行がつながると、置く場所もずれる）
		if (/^[\s\0]*\n/.test(rest) && before && !before.endsWith('\n')) body = `\n${body}`;
		if (/\n[\s\0]*$/.test(rest) && after && !after.startsWith('\n')) body += '\n';
	}
	const above = countLines(before);
	// 行の途中に貼ったときは、貼った文の1行目が前の行の続きになる
	const joined = !!body && !body.startsWith('\n') && /\S[^\n]*$/.test(before);
	return {
		text: before + body + after,
		caret: start + body.length,
		refs,
		lines: lines.map((n) => above + (joined && n > 0 ? n - 1 : n))
	};
}

/**
 * 本文に打った（貼り付け以外で入った）nostr:nevent1… / nostr:note1… / nostr:naddr1… を取り出す（2026-12-14）。
 * スマホで ID を貼ってから前に nostr: と打ったときなど。打ちかけの ID は読めないのでそのまま。
 * 貼り付けと違って文全体は詰めず、ID とそのあとの空白だけを消す。ID だけの行は行ごと消す。カーソルの位置もずらす。
 * lines は、それぞれの ID が残りの本文の空でない行を何行書いたあとにあったか
 */
export function takeTypedQuoteRefs(text: string, caret: number): { text: string; caret: number; refs: QuoteRef[]; lines: number[] } {
	const refs: QuoteRef[] = [];
	const firstCuts: number[] = [];
	const cuts: [number, number][] = [];
	for (const m of text.matchAll(TYPED_REF)) {
		const ref = quoteRefOf(m[1]);
		if (!ref) continue;
		if (!refs.some((r) => r.id === ref.id)) {
			refs.push(ref);
			firstCuts.push(cuts.length);
		}
		let start = m.index;
		let end = start + m[0].length;
		while (end < text.length && /[ \t　]/.test(text[end])) end++;
		const lineStart = start === 0 || text[start - 1] === '\n';
		if (lineStart && text[end] === '\n') end++;
		else if (end === text.length || text[end] === '\n') {
			// 行の終わりにある ID：前の空白も消す
			while (start > 0 && /[ \t　]/.test(text[start - 1])) start--;
		}
		cuts.push([start, end]);
	}
	if (refs.length === 0) return { text, caret, refs, lines: [] };
	const cutLines: number[] = [];
	let out = '';
	let last = 0;
	let next = caret;
	for (const [start, end] of cuts) {
		out += text.slice(last, start);
		cutLines.push(countLines(out));
		last = end;
		if (caret >= end) next -= end - start;
		else if (caret > start) next -= caret - start;
	}
	out += text.slice(last);
	return { text: out, caret: Math.max(0, Math.min(next, out.length)), refs, lines: firstCuts.map((i) => cutLines[i]) };
}
