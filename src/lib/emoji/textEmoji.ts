// 文字から作るカスタム絵文字の、描画に依存しない部分（字の並べ方・見た目・ショートコード）。
// 並べ方は streets（https://github.com/eyemono-moe/streets、MIT）の絵文字メーカーに合わせた。
// 描画（canvas）は render.ts。

import { toRomaji } from './romaji';
import { t } from '../i18n';

/** 絵文字の高さ。表示は大きくても 32px なので、高解像度の画面（3倍）でも足りる大きさにする */
export const EMOJI_HEIGHT = 128;
/** 横長（2〜3倍）の幅。1行の横長（line）は字に合わせるので上限なし */
export const MIN_WIDE = EMOJI_HEIGHT * 2;
export const MAX_WIDE = EMOJI_HEIGHT * 3;

/** これより多い字は、自動では1行の横長（line）にする */
export const MAX_AUTO_WRAP = 12;
/** 絵文字にできる字数（空白は数えない） */
export const MAX_CHARS = 30;
/** 打った行のとおりに並べるときの行数 */
export const MAX_LINES = 3;

/** いつも出す3つの書体（gothic・rounded・serif）と、「他」の一覧の書体（EXTRA_FONTS の id） */
export type FontId = string;
/** 書体の行にいつも出す3つ */
export const MAIN_FONTS: readonly FontId[] = ['gothic', 'rounded', 'serif'];
/** square＝正方形、wide＝横長（高さの2〜3倍）、line＝1行で高さいっぱい（幅は字に合わせる） */
export type Shape = 'square' | 'wide' | 'line';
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
	/** 「他」の一覧で並べる分け方。いつもの3つには無い */
	group?: FontGroup;
}

export type FontGroup = 'gothic' | 'rounded' | 'serif' | 'hand' | 'deco';
export const FONT_GROUPS: readonly { id: FontGroup; label: string }[] = [
	{ id: 'gothic', label: t.emoji.fontGroupGothic },
	{ id: 'rounded', label: t.emoji.fontGroupRounded },
	{ id: 'serif', label: t.emoji.fontGroupSerif },
	{ id: 'hand', label: t.emoji.fontGroupHand },
	{ id: 'deco', label: t.emoji.fontGroupDeco }
];

/** 「他」の一覧の書体（Google Fonts の日本語書体）。名前は書体名のまま。太さはその書体でいちばん太いもの */
const EXTRA: readonly [FontGroup, string, number][] = [
	['gothic', 'Zen Kaku Gothic New', 900],
	['gothic', 'Dela Gothic One', 400],
	['gothic', 'RocknRoll One', 400],
	['gothic', 'Mochiy Pop One', 400],
	['gothic', 'DotGothic16', 400],
	['rounded', 'Zen Maru Gothic', 900],
	['rounded', 'Kiwi Maru', 500],
	['rounded', 'Kosugi Maru', 400],
	['rounded', 'Potta One', 400],
	['rounded', 'Hachi Maru Pop', 400],
	['rounded', 'Darumadrop One', 400],
	['serif', 'Shippori Mincho B1', 800],
	['serif', 'Zen Antique', 400],
	['serif', 'Kaisei Decol', 700],
	['serif', 'New Tegomin', 400],
	['serif', 'Yuji Syuku', 400],
	['serif', 'Yuji Boku', 400],
	['hand', 'Yusei Magic', 400],
	['hand', 'Klee One', 600],
	['hand', 'Zen Kurenaido', 400],
	['hand', 'Yomogi', 400],
	['hand', 'Slackside One', 400],
	['deco', 'Rampart One', 400],
	['deco', 'Train One', 400],
	['deco', 'Reggae One', 400],
	['deco', 'Stick', 400],
	['deco', 'Chokokutai', 400]
];

/** 書体名から id（保存する値）を作る。例：'Dela Gothic One' → 'dela-gothic-one' */
function fontIdOf(family: string): FontId {
	return family.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export const FONTS: Record<FontId, FontInfo> = {
	gothic: {
		label: t.emoji.fontGothic,
		family: 'Noto Sans JP',
		alias: 'okra-emoji-gothic',
		weight: 900,
		fallback: 'sans-serif'
	},
	rounded: {
		label: t.emoji.fontRounded,
		family: 'M PLUS Rounded 1c',
		alias: 'okra-emoji-rounded',
		weight: 800,
		// 丸ゴシックに無い漢字はゴシックで描く
		fallback: '"okra-emoji-gothic", sans-serif'
	},
	serif: {
		label: t.emoji.fontSerif,
		family: 'Noto Serif JP',
		alias: 'okra-emoji-serif',
		weight: 900,
		fallback: 'serif'
	},
	...Object.fromEntries(
		EXTRA.map(([group, family, weight]) => [
			fontIdOf(family),
			{
				label: family,
				family,
				alias: `okra-emoji-${fontIdOf(family)}`,
				weight,
				// 書体に無い字（漢字など）はゴシックで描く
				fallback: '"okra-emoji-gothic", sans-serif',
				group
			} satisfies FontInfo
		])
	)
};

/** 「他」の一覧に出す書体の id */
export const EXTRA_FONTS: readonly FontId[] = EXTRA.map(([, family]) => fontIdOf(family));

/** Google Fonts の CSS の URL（書体ごと。字ごとに分かれていて、使う字の分だけ読み込まれる） */
export function fontCssUrl(font: FontId): string {
	const f = FONTS[font];
	const name = f.family.replace(/ /g, '+');
	const weight = f.weight === 400 ? '' : `:wght@${f.weight}`;
	return `https://fonts.googleapis.com/css2?family=${name}${weight}&display=swap`;
}

/**
 * 「他」の一覧の見本用の CSS の URL。text= でこの字の分だけの小さな書体にする
 * （字ごとに分かれた書体を27種ぶん読むと重いため）
 */
export function sampleCssUrl(font: FontId, chars: string): string {
	return `${fontCssUrl(font)}&text=${encodeURIComponent(chars)}`;
}

/** 見本用の書体の、ページの中での名前 */
export function sampleAlias(font: FontId): string {
	return `okra-emoji-sample-${font}`;
}

/** canvas の font に入れる文字列。sample なら見本用の書体（sampleAlias）で描く */
export function fontString(font: FontId, px: number, sample = false): string {
	const f = FONTS[font];
	return `${f.weight} ${px}px "${sample ? sampleAlias(font) : f.alias}", ${f.fallback}`;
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
	/** 縁取りの色（#rrggbb）。文字色に合わせてプリセットごとに決めておく */
	outline: string;
	outlineWidth: number;
	font: FontId;
}

/**
 * プリセット。名前は食べ物や物など、色と雰囲気が思い浮かぶものにする（id は保存した設定と合わせるため、名前を変えても変えない）。
 * 色は原色寄りにし、P型・D型・T型の色覚のシミュレーションでもお互いを見分けられる組み合わせにした
 * （赤は朱色寄り、緑は青寄りにして、赤と緑が同じに見えないようにする）。白い縁の2つは、明るい背景でも縁が細い色の線に負けないよう太めにする。書体と縁の色も変えて、色以外でも区別できるようにする
 */
export const PRESETS: readonly Preset[] = [
	{ id: 'gold', label: t.emoji.presetGold, color: '#ffd500', outline: '#5a3a00', outlineWidth: 7, font: 'rounded' },
	{ id: 'soda', label: t.emoji.presetSoda, color: '#1a73ff', outline: '#ffffff', outlineWidth: 6, font: 'rounded' },
	{ id: 'strawberry', label: t.emoji.presetStrawberry, color: '#ff8cc6', outline: '#7a1f4a', outlineWidth: 6, font: 'rounded' },
	{ id: 'extra', label: t.emoji.presetStamp, color: '#e03c00', outline: '#ffffff', outlineWidth: 9, font: 'serif' },
	{ id: 'melon', label: t.emoji.presetMatcha, color: '#00875f', outline: '#ffffff', outlineWidth: 9, font: 'gothic' },
	{ id: 'game', label: t.emoji.presetConstruction, color: '#1b1b1f', outline: '#ffd500', outlineWidth: 7, font: 'gothic' }
];

export function styleOfPreset(p: Preset): EmojiStyle {
	return { color: p.color, outline: p.outline, outlineWidth: p.outlineWidth, font: p.font };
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
	if (typeof v.font !== 'string' || !Object.hasOwn(FONTS, v.font)) return undefined;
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
 * 12字より多いときは、1行で高さいっぱいに並べ、幅を字に合わせる。
 */
export function autoLayout(text: string): TextLayout {
	const chars = visibleChars(text);
	if (chars.length > MAX_AUTO_WRAP) {
		return { lines: [chars.join('')], shape: 'line', fit: 'stretch', align: 'center' };
	}
	const stretch = { fit: 'stretch', align: 'center' } as const;
	if (chars.length <= 2) return { ...stretch, lines: [chars.join('')], shape: 'square' };
	if (chars.length === 3) return { lines: halves(chars), shape: 'square', fit: 'keep', align: 'left' };
	if (chars.length === 4) return { ...stretch, lines: halves(chars), shape: 'square' };
	if (chars.length <= 6) return { ...stretch, lines: [chars.join('')], shape: 'wide' };
	return { ...stretch, lines: halves(chars), shape: 'wide' };
}

/**
 * 自動で改行するときは字数で決め、しないときは打った行のとおりに並べる。
 * 打った行のときは、行の中の空白も1字として残す（「え　／らい」で「え」が横に伸びないように）。
 * 1行の字数が行数より2字以上多ければ横長にする。
 */
export function layoutOf(text: string, autoBreak: boolean): TextLayout {
	if (autoBreak) return autoLayout(text);
	const lines = text
		.split('\n')
		.map((l) => l.replace(/[\r\t]/g, ''))
		.filter((l) => l.trim() !== '')
		.slice(0, MAX_LINES);
	const longest = Math.max(1, ...lines.map((l) => graphemes(l).length));
	return {
		lines,
		shape: longest <= lines.length + 1 ? 'square' : 'wide',
		fit: 'stretch',
		align: 'center'
	};
}

/** 形を選び直す。1行の横長にするときは、行をつなげて1行にする */
export function withShape(layout: TextLayout, shape: Shape): TextLayout {
	if (shape !== 'line') return { ...layout, shape };
	return { ...layout, shape, lines: [layout.lines.join('')] };
}

/** 絵文字にできない入力なら、その理由。行数は打った行のとおりに並べるときだけ数える */
export function textProblem(text: string, autoBreak: boolean): string | undefined {
	const count = visibleChars(text).length;
	if (count === 0) return t.emoji.needText;
	if (count > MAX_CHARS) return t.emoji.textTooLong(MAX_CHARS, count);
	if (!autoBreak) {
		const lines = text.split('\n').filter((l) => l.trim() !== '').length;
		if (lines > MAX_LINES) return t.emoji.tooManyLines(MAX_LINES, lines);
	}
	return undefined;
}

/**
 * 画像の幅。正方形は高さと同じ、横長は1字あたり（高さ÷行数）で、高さの2〜3倍。
 * 1行の横長（line）は、インクの縦横の比を保って高さいっぱいにした幅（正方形より狭くはしない）。
 * line のときは inks（行ごとのインクの大きさ）と余白に要る spec が要る。
 */
export function widthOf(
	lines: string[],
	shape: Shape,
	inks?: InkSize[],
	spec?: Pick<EmojiSpec, 'outline' | 'outlineWidth'>
): number {
	if (shape === 'square') return EMOJI_HEIGHT;
	if (shape === 'line') {
		const ink = inks?.find((r) => r.w > 0 && r.h > 0);
		if (!ink) return EMOJI_HEIGHT;
		const pad = spec ? paddingOf(spec) : 2;
		const scale = (EMOJI_HEIGHT - pad * 2) / ink.h;
		return Math.max(EMOJI_HEIGHT, Math.round(ink.w * scale + pad * 2));
	}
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

/**
 * 名前を付けないときのショートコード。かな・カナはローマ字に、英数字はそのままにした文字（えらい → erai）。
 * 漢字など読みを決められない字が入っていたら、見た目のハッシュ6桁（見た目が同じなら同じ名前）
 */
export async function defaultShortcode(spec: EmojiSpec): Promise<string> {
	return toRomaji(spec.lines.join('').replace(/\s/g, '')) ?? (await specHash(spec));
}
