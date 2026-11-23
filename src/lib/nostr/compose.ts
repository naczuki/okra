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

export interface ComposeInput {
	text: string;
	media: UploadedMedia[];
	contentWarning: ContentWarning;
	context: ComposerOutput['context'];
}

/** 入力から buildPost に渡すものを作る。タグの順は eHagaki と同じ（t → content-warning → imeta） */
export function composeOutput(input: ComposeInput): ComposerOutput {
	const tTags = hashtagTags(input.text);
	const tags = [
		...tTags,
		...contentWarningTags(tTags, input.contentWarning),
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
