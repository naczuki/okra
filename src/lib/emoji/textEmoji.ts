// 文字から作るカスタム絵文字の、描画に依存しない部分（字の並べ方・見た目・ショートコード）。
// 並べ方とプリセットは streets（https://github.com/eyemono-moe/streets、MIT）の絵文字メーカーに合わせた。
// 描画（canvas）は render.ts。

/** 絵文字の高さ。表示は大きくても 32px なので、高解像度の画面（3倍）でも足りる大きさにする */
export const EMOJI_HEIGHT = 128;
/** 横長の幅（高さの2〜3倍） */
export const MIN_WIDE = EMOJI_HEIGHT * 2;
export const MAX_WIDE = EMOJI_HEIGHT * 3;

/** 絵文字にできる字数と行数 */
export const MAX_CHARS = 12;
export const MAX_LINES = 3;

export type FontId = 'gothic' | 'rounded' | 'serif';
export type Shape = 'square' | 'wide';
export type Fit = 'stretch' | 'keep';
export type Align = 'left' | 'center' | 'right';

/** 行と、その並べ方 */
export interface TextLayout {
	lines: string[];
	shape: Shape;
	fit: Fit;
	align: Align;
}

/** 色・縁取り・書体。並べ方は含まない */
export interface EmojiStyle {
	/** #rrggbb */
	color: string;
	/** auto は文字色から決める。null は縁取りなし */
	outline: 'auto' | string | null;
	/** 縁取りの太さ（px） */
	outlineWidth: number;
	font: FontId;
}

export type EmojiSpec = EmojiStyle & TextLayout;

// ---- 書体 ----

export interface FontInfo {
	label: string;
	/** Google Fonts の書体名 */
	family: string;
	/**
	 * ページの中で使う書体名。Google Fonts の名前のまま読み込むと、アプリ本体の書体の指定
	 * （'Noto Sans JP' など）まで極太の書体に置き換わってしまうので、絵文字用の別の名前を付ける
	 */
	alias: string;
	weight: number;
	/** 書体が読み込めなかったときや、書体に無い字のときに使う書体 */
	fallback: string;
}

export const FONTS: Record<FontId, FontInfo> = {
	gothic: {
		label: 'ゴシック',
		family: 'Noto Sans JP',
		alias: 'okra-emoji-gothic',
		weight: 900,
		fallback: 'sans-serif'
	},
	rounded: {
		label: '丸ゴシック',
		family: 'M PLUS Rounded 1c',
		alias: 'okra-emoji-rounded',
		weight: 800,
		// 丸ゴシックに無い漢字はゴシックで描く
		fallback: '"okra-emoji-gothic", sans-serif'
	},
	serif: {
		label: '明朝',
		family: 'Noto Serif JP',
		alias: 'okra-emoji-serif',
		weight: 900,
		fallback: 'serif'
	}
};

/** canvas の font に入れる文字列 */
export function fontString(font: FontId, px: number): string {
	const f = FONTS[font];
	return `${f.weight} ${px}px "${f.alias}", ${f.fallback}`;
}

/** Google Fonts の CSS に書かれた書体名を、絵文字用の名前（alias）に書き換える */
export function renameFontFamilies(css: string): string {
	return css.replace(/font-family:\s*(['"]?)([^;'"]+)\1\s*;/g, (whole, _q, name: string) => {
		const f = Object.values(FONTS).find((x) => x.family === name.trim());
		return f ? `font-family: '${f.alias}';` : whole;
	});
}

// ---- プリセット ----

export interface Preset {
	id: string;
	label: string;
	color: string;
	outlineWidth: number;
	font: FontId;
}

/** プリセットの縁取りは、どれも文字色から自動で決める（streets と同じ組み合わせ） */
export const PRESETS: readonly Preset[] = [
	{ id: 'neon', label: 'ネオン', color: '#3ee0f0', outlineWidth: 7, font: 'rounded' },
	{ id: 'alert', label: '警告', color: '#e5383b', outlineWidth: 6, font: 'gothic' },
	{ id: 'sumi', label: '墨', color: '#222226', outlineWidth: 5, font: 'serif' },
	{ id: 'pop', label: 'ポップ', color: '#ffd43b', outlineWidth: 7, font: 'rounded' },
	{ id: 'clear', label: 'くっきり', color: '#ffffff', outlineWidth: 7, font: 'gothic' },
	{ id: 'yuru', label: 'ゆる', color: '#ff8fb8', outlineWidth: 6, font: 'rounded' }
];

export function styleOfPreset(p: Preset): EmojiStyle {
	return { color: p.color, outline: 'auto', outlineWidth: p.outlineWidth, font: p.font };
}

export function sameStyle(a: EmojiStyle, b: EmojiStyle): boolean {
	return (
		a.color.toLowerCase() === b.color.toLowerCase() &&
		(a.outline ?? '').toLowerCase() === (b.outline ?? '').toLowerCase() &&
		a.outlineWidth === b.outlineWidth &&
		a.font === b.font
	);
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** 保存してあった見た目を確かめる（壊れていたら undefined） */
export function validStyle(s: unknown): EmojiStyle | undefined {
	if (!s || typeof s !== 'object') return undefined;
	const v = s as Record<string, unknown>;
	if (typeof v.color !== 'string' || !HEX_RE.test(v.color)) return undefined;
	const outline =
		v.outline === 'auto' || v.outline === null
			? v.outline
			: typeof v.outline === 'string' && HEX_RE.test(v.outline)
				? v.outline
				: undefined;
	if (outline === undefined) return undefined;
	if (typeof v.outlineWidth !== 'number' || !(v.outlineWidth >= 1 && v.outlineWidth <= 12)) {
		return undefined;
	}
	if (v.font !== 'gothic' && v.font !== 'rounded' && v.font !== 'serif') return undefined;
	return { color: v.color, outline, outlineWidth: Math.round(v.outlineWidth), font: v.font };
}

/** WCAG の相対輝度 */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const s = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 明るい文字には暗い縁、暗い文字には白い縁（明るい背景でも暗い背景でも読めるように） */
export function autoOutline(color: string): string {
	return luminance(color) > 0.35 ? '#1b1b1f' : '#ffffff';
}

/** 実際に描く縁取りの色（なしなら null） */
export function resolveOutline(style: EmojiStyle): string | null {
	return style.outline === 'auto' ? autoOutline(style.color) : style.outline;
}

// ---- 字の並べ方 ----

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });

/** 見た目の1字ずつに分ける（絵文字の組み合わせを途中で割らない） */
export function graphemes(text: string): string[] {
	return Array.from(segmenter.segment(text), (s) => s.segment);
}

/** 空白を除いた字 */
export function visibleChars(text: string): string[] {
	return graphemes(text.replace(/\s/g, ''));
}

function halves(chars: string[]): string[] {
	const per = Math.ceil(chars.length / 2);
	return [chars.slice(0, per).join(''), chars.slice(per).join('')];
}

/**
 * 字数だけで並べ方を決める（打った改行は使わない）。リアクションは小さく出るので、
 * 行を増やすより横に伸ばす。3字は「えら／い」の「い」を横に伸ばさないよう、字の形を保って左に寄せる。
 */
export function autoLayout(text: string): TextLayout {
	const chars = visibleChars(text).slice(0, MAX_CHARS);
	const stretch = { fit: 'stretch', align: 'center' } as const;
	if (chars.length <= 2) return { ...stretch, lines: [chars.join('')], shape: 'square' };
	if (chars.length === 3) return { lines: halves(chars), shape: 'square', fit: 'keep', align: 'left' };
	if (chars.length === 4) return { ...stretch, lines: halves(chars), shape: 'square' };
	if (chars.length <= 6) return { ...stretch, lines: [chars.join('')], shape: 'wide' };
	return { ...stretch, lines: halves(chars), shape: 'wide' };
}

/**
 * 自動で改行するときは字数で決め、しないときは打った行のとおりに並べる。
 * 打った行のときは、1行の字数が行数より2字以上多ければ横長にする。
 */
export function layoutOf(text: string, autoBreak: boolean): TextLayout {
	if (autoBreak) return autoLayout(text);
	const lines = text
		.split('\n')
		.map((l) => l.replace(/\s/g, ''))
		.filter((l) => l !== '')
		.slice(0, MAX_LINES);
	const longest = Math.max(1, ...lines.map((l) => graphemes(l).length));
	return {
		lines,
		shape: longest <= lines.length + 1 ? 'square' : 'wide',
		fit: 'stretch',
		align: 'center'
	};
}

/** 絵文字にできない入力なら、その理由。行数は打った行のとおりに並べるときだけ数える */
export function textProblem(text: string, autoBreak: boolean): string | undefined {
	const count = visibleChars(text).length;
	if (count === 0) return '文字を入れてください';
	if (count > MAX_CHARS) return `${MAX_CHARS}字までです（今は${count}字）`;
	if (!autoBreak) {
		const lines = text.split('\n').filter((l) => l.trim() !== '').length;
		if (lines > MAX_LINES) return `${MAX_LINES}行までです（今は${lines}行）`;
	}
	return undefined;
}

/** 画像の幅。正方形は高さと同じ、横長は1字あたり（高さ÷行数）で、高さの2〜3倍 */
export function widthOf(lines: string[], shape: Shape): number {
	if (shape === 'square') return EMOJI_HEIGHT;
	const longest = Math.max(1, ...lines.map((l) => graphemes(l).length));
	const perChar = EMOJI_HEIGHT / Math.max(1, lines.length);
	return Math.min(MAX_WIDE, Math.max(MIN_WIDE, Math.round(longest * perChar)));
}

/** 字の周りの余白（縁取りが切れないように） */
export function paddingOf(spec: Pick<EmojiSpec, 'outline' | 'outlineWidth'>): number {
	return (spec.outline ? spec.outlineWidth : 0) + 2;
}

/** 1行の、インク（実際に塗られる部分）の大きさ */
export interface InkSize {
	w: number;
	h: number;
}

/** 1行を描く位置：インクの左上を (x, y) に置き、横 sx 倍・縦 sy 倍にする */
export interface RowPlacement {
	x: number;
	y: number;
	sx: number;
	sy: number;
}

/**
 * 行ごとのインクの大きさから、枠に収める位置と倍率を決める。
 * 伸ばすときは行ごとに縦横を別々に枠いっぱいへ、保つときは全部の行を同じ倍率で縦の真ん中に置く。
 * インクの無い行（w か h が 0）は null。
 */
export function placeRows(
	inks: InkSize[],
	spec: Pick<EmojiSpec, 'fit' | 'align' | 'outline' | 'outlineWidth'>,
	width: number,
	height = EMOJI_HEIGHT
): (RowPlacement | null)[] {
	const pad = paddingOf(spec);
	const drawn = inks.filter((r) => r.w > 0 && r.h > 0);
	const count = Math.max(1, drawn.length);
	const cellW = width - pad * 2;
	const cellH = (height - pad * 2) / count;
	const stretch = spec.fit === 'stretch';
	const common = Math.min(...drawn.map((r) => Math.min(cellW / r.w, cellH / r.h)));
	let i = 0;
	return inks.map((r) => {
		if (!(r.w > 0 && r.h > 0)) return null;
		const sx = stretch ? cellW / r.w : common;
		const sy = stretch ? cellH / r.h : common;
		const drawnW = r.w * sx;
		const drawnH = r.h * sy;
		const x =
			stretch || spec.align === 'center'
				? pad + (cellW - drawnW) / 2
				: spec.align === 'left'
					? pad
					: pad + cellW - drawnW;
		const blockH = stretch ? cellH * count : drawnH * count;
		const y = pad + (height - pad * 2 - blockH) / 2 + i * (stretch ? cellH : drawnH);
		i++;
		return { x, y, sx, sy };
	});
}

// ---- ショートコード ----

/** 見た目が同じなら同じになる文字列（色は小文字、伸ばすときの揃えは中央、縁なしなら太さ0） */
export function specKey(spec: EmojiSpec): string {
	const outline = spec.outline ? spec.outline.toLowerCase() : 'none';
	const width = spec.outline ? spec.outlineWidth : 0;
	const align = spec.fit === 'stretch' ? 'center' : spec.align;
	return [
		'v1',
		spec.font,
		spec.shape,
		spec.fit,
		align,
		spec.color.toLowerCase(),
		outline,
		width,
		spec.lines.join('\n')
	].join('|');
}

/** 見た目のハッシュ（16進6桁） */
async function specHash(spec: EmojiSpec): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(specKey(spec)));
	const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
	return hex.slice(0, 6);
}

/** 名前を付けないときのショートコード（okra_ ＋ 見た目のハッシュ6桁）。見た目が同じなら同じ名前になる */
export async function defaultShortcode(spec: EmojiSpec): Promise<string> {
	return `okra_${await specHash(spec)}`;
}

/**
 * アプリ名が「のすまど。」だったころのショートコード（nosmado_ ＋ 同じハッシュ）。
 * そのころに作った同じ見た目の絵文字が自分の絵文字にあれば、作り直さずにそれを使うために探す
 */
export async function legacyShortcode(spec: EmojiSpec): Promise<string> {
	return `nosmado_${await specHash(spec)}`;
}
