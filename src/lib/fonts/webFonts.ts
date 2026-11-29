// アプリの文字（大きさ・書体）の設定のうち、画面に依存しない部分。
// 書体は「端末の標準」か Google Fonts の日本語対応の書体。候補の一覧は /api/fonts（src/routes/api/fonts）から取る。
// Service Worker（src/service-worker）もここの FONT_CACHE を使うので、DOM には触れない。

/** 文字の大きさ（px。1px ずつ変えられる） */
export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 22;
export const FONT_SIZE_DEFAULT = 15;

/** Google Fonts の書体 */
export interface WebFont {
	family: string;
	/** 使える太さ（斜体でないもの）。本文の 400 と太字の 700 を読み込むのに使う */
	weights: number[];
}

/** 書体のファイル（fonts.gstatic.com）を Service Worker が入れておく Cache Storage の名前 */
export const FONT_CACHE = 'okra-fonts';
export const FONT_FILE_ORIGIN = 'https://fonts.gstatic.com';

export function clampFontSize(n: unknown): number {
	const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : FONT_SIZE_DEFAULT;
	return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, v));
}

/** 書体名として使ってよいか（CSS と URL に入れるので、英数字・空白・ハイフンだけ） */
export function validFamily(name: unknown): name is string {
	return typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/.test(name);
}

/** 端末に保存していた書体の設定を確かめる（おかしければ null＝端末の標準） */
export function validWebFont(v: unknown): WebFont | null {
	if (!v || typeof v !== 'object') return null;
	const { family, weights } = v as { family?: unknown; weights?: unknown };
	if (!validFamily(family)) return null;
	const w = Array.isArray(weights)
		? weights.filter((n): n is number => Number.isInteger(n) && n >= 100 && n <= 900)
		: [];
	return { family, weights: w };
}

/**
 * 書体の CSS の URL。本文（400）と太字（700）のうち、その書体にあるものだけ取得する。
 * 太さが分からないとき（一覧から選んでいない）は、書体の既定の太さだけ
 */
export function fontCssUrl(font: WebFont): string {
	const want = [400, 700].filter((w) => font.weights.includes(w));
	const family = font.family.replace(/ /g, '+');
	const axis = want.length > 0 ? `:wght@${want.join(';')}` : '';
	return `https://fonts.googleapis.com/css2?family=${family}${axis}&display=swap`;
}

/** 候補の一覧で、書体名の横に出す見本の文字 */
export const SAMPLE_TEXT = 'あア亜Aa';

/** 見本の文字の分だけの書体の CSS の URL（Google Fonts の text=。1書体 2KB ほど） */
export function sampleCssUrl(family: string): string {
	return `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}&text=${encodeURIComponent(SAMPLE_TEXT)}`;
}

/**
 * 見本用の書体名。見本の書体は見本の文字しか入っていないので、本当の書体名のまま入れると、
 * 同じ書体をアプリ全体や見本に使ったときに、ほかの字が出なくなることがある。別の名前にして分ける
 */
export function sampleFamily(family: string): string {
	return `okra-sample-${family.replace(/ /g, '-')}`;
}

/** Google Fonts の CSS の font-family を、見本用の名前に書き換える */
export function renameToSample(css: string, family: string): string {
	return css.replace(/font-family:\s*(['"]?)[^;'"]+\1\s*;/g, `font-family: '${sampleFamily(family)}';`);
}

/** CSS の font-family に入れる書体名 */
export function fontFamilyCss(family: string): string {
	return `"${family}"`;
}

/**
 * Google Fonts の書体の一覧（fonts.google.com/metadata/fonts の JSON）から、日本語に対応した書体だけを取り出す。
 * よく使われている順に並べる
 */
export function japaneseFonts(metadata: unknown): WebFont[] {
	const list = (metadata as { familyMetadataList?: unknown })?.familyMetadataList;
	if (!Array.isArray(list)) return [];
	const out: (WebFont & { rank: number })[] = [];
	for (const item of list) {
		const { family, subsets, fonts, popularity } = (item ?? {}) as {
			family?: unknown;
			subsets?: unknown;
			fonts?: unknown;
			popularity?: unknown;
		};
		if (!validFamily(family) || !Array.isArray(subsets) || !subsets.includes('japanese')) continue;
		const weights =
			fonts && typeof fonts === 'object'
				? Object.keys(fonts)
						.filter((k) => /^\d{3}$/.test(k))
						.map(Number)
						.sort((a, b) => a - b)
				: [];
		out.push({ family, weights, rank: typeof popularity === 'number' ? popularity : Infinity });
	}
	return out.sort((a, b) => a.rank - b.rank).map(({ family, weights }) => ({ family, weights }));
}

/** Google Fonts の書体の一覧の JSON を読む（先頭に )]}' が付いていても読めるようにする） */
export function parseMetadata(text: string): unknown {
	const start = text.indexOf('{');
	return JSON.parse(start > 0 ? text.slice(start) : text);
}

/** 書体名で候補を絞る（大文字・小文字と空白を区別しない） */
export function searchFonts(list: WebFont[], query: string): WebFont[] {
	const q = query.toLowerCase().replace(/\s+/g, '');
	if (!q) return list;
	return list.filter((f) => f.family.toLowerCase().replace(/\s+/g, '').includes(q));
}
