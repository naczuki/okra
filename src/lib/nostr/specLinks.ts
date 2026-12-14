// 本文の「NIP-01」「kind:1」などを、GitHub の仕様書（nostr-protocol/nips）へのリンクにする。
// nostter は「NIP-01」（大文字・ハイフンあり）だけ。okra は「nip05」「NIP-1」「kind 1」「kind1」「kind：1」も拾う（2026-12-02 決定）。
// URL・nostr:・ハッシュタグは content.ts / markdown.ts が先に取るので、ここに来るのはそれ以外の文字だけ。
// ここでは ` ` で囲んだコードと :shortcode: の中を外す。
import { nipOfKind } from './kindNips';
import mergedNips from './mergedNips.json';
import registryKinds from './registryKinds.json';
import { t } from '../i18n';

export interface SpecLink {
	/** 本文に書かれていたままの文字 */
	text: string;
	url: string;
	/** 読み上げ名・ツールチップ */
	label: string;
}

const NIPS_BASE = 'https://github.com/nostr-protocol/nips/blob/master/';
// kind の一覧（nostr-protocol/registry-of-kinds の schema.yaml から作られた GitHub Pages のページ）。
// 2026-12-13 に nips の README から kind の表が消え、こちらを見るようにと書かれた。
// 末尾に #kind-N を付けるとその kind の説明が開く。一覧に無い番号を付けても何も起きないので、そのときは先頭を開く（2026-12-14 B案）
export const KIND_LIST_URL = 'https://nostr-protocol.github.io/registry-of-kinds/';

// 一覧にある kind の番号と名前。ビルドのたびに schema.yaml から作り直す（scripts/update-kinds.mjs、prebuild）。取れなかったときは前回のまま
const REGISTRY_KINDS: Record<string, string> = registryKinds;

// nips の本体（master）にある NIP の番号。ビルドのたびに README の一覧から作り直す（scripts/update-nips.mjs、prebuild）。
// ここに無い番号（提案中のドラフトなど。例 NIP-5D）は本体のページが 404 になるので、タイトルにその番号を含む PR の一覧につなぐ。
// 取れなかったときは前回の一覧のまま。古くても、あとから本体に入った NIP は PR 一覧からマージ済みの PR をたどれる。
const MERGED_NIPS = new Set<string>(mergedNips);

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
		: kindListLink(text, kind);
}

/** NIP の無い kind：一覧にあればその kind の説明、無ければ一覧の先頭 */
function kindListLink(text: string, kind: number): SpecLink {
	const name = REGISTRY_KINDS[String(kind)];
	return name !== undefined
		? { text, url: `${KIND_LIST_URL}#kind-${kind}`, label: t.note.specKindList(kind, name) }
		: { text, url: KIND_LIST_URL, label: t.note.specKindUnlisted(kind) };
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
