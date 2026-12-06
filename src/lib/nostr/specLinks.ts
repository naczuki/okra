// 本文の「NIP-01」「kind:1」などを、GitHub の仕様書（nostr-protocol/nips）へのリンクにする。
// nostter は「NIP-01」（大文字・ハイフンあり）だけ。okra は「nip05」「NIP-1」「kind 1」「kind1」「kind：1」も拾う（2026-12-02 決定）。
// URL・nostr:・ハッシュタグは content.ts / markdown.ts が先に取るので、ここに来るのはそれ以外の文字だけ。
// ここでは ` ` で囲んだコードと :shortcode: の中を外す。
import { nipOfKind } from './kindNips';
import { t } from '../i18n';

export interface SpecLink {
	/** 本文に書かれていたままの文字 */
	text: string;
	url: string;
	/** 読み上げ名・ツールチップ */
	label: string;
}

const NIPS_BASE = 'https://github.com/nostr-protocol/nips/blob/master/';
export const KIND_TABLE_URL = 'https://github.com/nostr-protocol/nips#event-kinds';

// nips の本体（master）にある NIP の番号。README の NIP の一覧（取り消し線の「unrecommended」も含む）から作った（2026-12-06）。
// ここに無い番号（提案中のドラフトなど。例 NIP-5D）は本体のページが 404 になるので、タイトルにその番号を含む PR の一覧につなぐ。
// 新しい NIP がマージされたら、README の一覧を見てここに足す（足し忘れても PR 一覧から開けるので壊れはしない）。
const MERGED_NIPS = new Set(
	(
		'01 02 03 04 05 06 07 08 09 10 11 13 14 15 17 18 19 21 22 23 24 25 26 27 28 29 30 31 32 34 35 36 37 38 39 40 ' +
		'42 43 44 45 46 47 48 49 50 51 52 53 54 55 56 57 58 59 5A 60 61 62 64 65 66 67 68 69 70 71 72 73 75 77 78 7D ' +
		'84 85 86 87 88 89 90 92 94 96 98 99 A0 A3 A4 B0 B7 BE C0 C7 CC CD EE F4'
	).split(' ')
);

/** 本体に無い NIP 番号のときの行き先：タイトルにその番号を含む nips の PR の一覧 */
export function nipPullsUrl(id: string): string {
	return `https://github.com/nostr-protocol/nips/pulls?q=is%3Apr+NIP-${id}+in%3Atitle`;
}

// NIP の番号は 2 文字（01〜99、5A・7D・A0 など）。1 桁の数字は 0 を足す。kind は 0〜65535（5 桁まで）
const SPEC = String.raw`(?<![0-9A-Za-z_])(?:(NIP-?)([0-9]{2}|[0-9][A-F]|[A-F][0-9A-F]|[0-9])|(kind)[ \u3000]?[:：]?[ \u3000]?([0-9]{1,5}))(?![0-9A-Za-z_])`;
/** 先頭の ` ` で囲んだコード・:shortcode: は飛ばす（リンクにしない） */
const SCAN_RE = new RegExp('(`[^`\\n]*`|:[a-zA-Z0-9_-]+:)|' + SPEC, 'giu');
/** 文字列の先頭が NIP・kind の表記なら取る（Markdown の inline 拡張用） */
export const SPEC_AT_START_RE = new RegExp('^' + SPEC.replace('(?<![0-9A-Za-z_])', ''), 'iu');
/** 文字列の中で最初に NIP・kind の表記が始まる位置を探す（Markdown の inline 拡張の start 用） */
const SPEC_FIND_RE = new RegExp(SPEC, 'iu');

function linkOf(text: string, nipPrefix: string | undefined, nipId: string | undefined, kindStr: string | undefined): SpecLink {
	if (nipPrefix !== undefined && nipId !== undefined) {
		const id = nipId.length === 1 ? `0${nipId}` : nipId.toUpperCase();
		return MERGED_NIPS.has(id)
			? { text, url: `${NIPS_BASE}${id}.md`, label: t.note.specNip(id) }
			: { text, url: nipPullsUrl(id), label: t.note.specNipDraft(id) };
	}
	const kind = Number(kindStr);
	const nip = nipOfKind(kind);
	return nip
		? { text, url: `${NIPS_BASE}${nip}.md`, label: t.note.specKind(nip, kind) }
		: { text, url: KIND_TABLE_URL, label: t.note.specKindTable(kind) };
}

/** 正規表現の一致から SpecLink を作る（グループの並びは SPEC と同じ） */
export function specFromMatch(m: RegExpMatchArray, offset = 0): SpecLink {
	return linkOf(m[0], m[1 + offset], m[2 + offset], m[4 + offset]);
}

/** 文字を、そのままの文字と仕様書へのリンクに分ける */
export function splitSpecs(text: string): (string | SpecLink)[] {
	const out: (string | SpecLink)[] = [];
	let last = 0;
	for (const m of text.matchAll(SCAN_RE)) {
		if (m[1]) continue; // コード・:shortcode:
		const index = m.index ?? 0;
		if (index > last) out.push(text.slice(last, index));
		out.push(specFromMatch(m, 1));
		last = index + m[0].length;
	}
	if (last < text.length) out.push(text.slice(last));
	return out;
}

/** 文字の中で、NIP・kind の表記が始まる最初の位置（無ければ -1） */
export function findSpec(text: string): number {
	return text.search(SPEC_FIND_RE);
}

/** 読み上げ名。画面の文字（例 nip05）が名前に含まれるように、違うときは前に付ける */
export function specAriaLabel(link: SpecLink): string {
	return link.label.startsWith(link.text) ? link.label : `${link.text}、${link.label}`;
}
