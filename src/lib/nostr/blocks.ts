/**
 * 投稿欄の「ブロック」の書き方（2026-12-03 試作）：画像・引用・貼った記事などを、文の間に挟む。
 *
 * 本文（draft.text）の中に、見えない印（私用領域の文字）で「ここに画像・引用」を書いておく。
 * 印は必ず1行をまるごと使い（印だけの行＝「並び」）、同じ行に並んだ印は横に並べる。
 * 投稿欄は、文の部分ごとに入力欄を出し、並びの行は画像・カードで出す。送るときに印を URL・nostr: に置き換える。
 *
 *   印： + 種類（m 添付・q 引用・r 貼った URL や ID をそのまま）+ 中身 + 
 */

export const MARK_OPEN = '';
export const MARK_CLOSE = '';
/** 操作のあとのカーソルの位置を探すための印（すぐ消す） */
const CARET = '';

export type BlockItem =
	| { kind: 'm'; key: string; id: number }
	| { kind: 'q'; key: string; id: string }
	| { kind: 'r'; key: string; text: string };

export type BlockUnit =
	| { type: 'text'; key: string; start: number; end: number; text: string }
	| { type: 'row'; key: string; start: number; end: number; items: BlockItem[] };

const MARK_RE = /([mqr])([^\n]*)/g;
const ROW_LINE = /^(?:[mqr][^\n]*)+$/;

export function mediaMark(id: number): string {
	return `${MARK_OPEN}m${id}${MARK_CLOSE}`;
}
export function quoteMark(id: string): string {
	return `${MARK_OPEN}q${id}${MARK_CLOSE}`;
}
export function rawMark(text: string): string {
	return `${MARK_OPEN}r${text.replace(/[-\n]/g, '')}${MARK_CLOSE}`;
}

/** 印を全部消した本文（URL のプレビュー・絵文字のプレビューを作るとき） */
export function withoutMarks(text: string): string {
	return text.replace(MARK_RE, '');
}

export function hasMarks(text: string): boolean {
	return text.includes(MARK_OPEN);
}

function itemsOf(line: string): BlockItem[] {
	const out: BlockItem[] = [];
	for (const m of line.matchAll(MARK_RE)) {
		const key = m[0];
		if (m[1] === 'm') out.push({ kind: 'm', key, id: Number(m[2]) });
		else if (m[1] === 'q') out.push({ kind: 'q', key, id: m[2] });
		else out.push({ kind: 'r', key, text: m[2] });
	}
	return out;
}

/**
 * 本文を、文の部分と並びの行に分ける。文の部分の key は直前の並びの最後の印（先頭は「top」）なので、
 * 文を打っているあいだは変わらない（入力欄を作り直さない）
 */
export function parseBlocks(text: string): BlockUnit[] {
	const units: BlockUnit[] = [];
	const lines = text.split('\n');
	let pos = 0;
	let textLines: string[] = [];
	let textStart = 0;
	let prevKey = 'top';
	const flush = () => {
		if (textLines.length === 0) return;
		const t = textLines.join('\n');
		units.push({ type: 'text', key: `t:${prevKey}`, start: textStart, end: textStart + t.length, text: t });
		textLines = [];
	};
	for (const line of lines) {
		if (line && ROW_LINE.test(line)) {
			flush();
			const items = itemsOf(line);
			units.push({ type: 'row', key: `r:${items[0].key}`, start: pos, end: pos + line.length, items });
			prevKey = items[items.length - 1].key;
		} else {
			if (textLines.length === 0) textStart = pos;
			textLines.push(line);
		}
		pos += line.length + 1;
	}
	flush();
	if (units.length === 0) units.push({ type: 'text', key: 't:top', start: 0, end: 0, text: '' });
	return units;
}

/** 印が行の途中にあれば行を分け、続いた並びの行を1行にまとめる。CARET の位置を返す（無ければ -1） */
export function normalize(text: string): { text: string; caret: number } {
	let s = text
		.replace(/([^\n])(?=)/g, '$1\n')
		.replace(/(?=[^\n])/g, `${MARK_CLOSE}\n`);
	// 並びの行が続いたら1行に
	const lines = s.split('\n');
	const out: string[] = [];
	for (const line of lines) {
		const prev = out[out.length - 1];
		if (prev !== undefined && prev && line && ROW_LINE.test(prev) && ROW_LINE.test(line.replace(CARET, ''))) {
			out[out.length - 1] = prev + line;
		} else out.push(line);
	}
	s = out.join('\n');
	const caret = s.indexOf(CARET);
	if (caret >= 0) s = s.replace(CARET, '');
	return { text: s, caret };
}

/**
 * pos に文（印を含んでよい）を入れる。印のまわりは改行で区切る。入れたもののすぐ後ろにカーソル
 * （印で終わり、その後ろに文が無ければ、並びのすぐ下の空の行）
 */
export function insertAt(text: string, pos: number, insertion: string): { text: string; caret: number } {
	const r = normalize(text.slice(0, pos) + insertion + CARET + text.slice(pos));
	return r;
}

/** 並び（行）の i 番目の前に印を入れる */
export function insertIntoRow(text: string, row: BlockUnit & { type: 'row' }, index: number, marks: string): string {
	const before = row.items
		.slice(0, index)
		.map((it) => it.key)
		.join('');
	const after = row.items
		.slice(index)
		.map((it) => it.key)
		.join('');
	return text.slice(0, row.start) + before + marks + after + text.slice(row.end);
}

/** 並びの i 番目の前で分けて、間に空の行（文の欄）を入れる。i が 0 なら上、最後なら下に空の行 */
export function splitRow(text: string, row: BlockUnit & { type: 'row' }, index: number): { text: string; caret: number } {
	const before = row.items
		.slice(0, index)
		.map((it) => it.key)
		.join('');
	const after = row.items
		.slice(index)
		.map((it) => it.key)
		.join('');
	const mid = [before, CARET, after].filter((x) => x !== '').join('\n');
	const s = text.slice(0, row.start) + mid + text.slice(row.end);
	// 分けた行どうしは、間に空の行があるのでまとまらない
	const caret = s.indexOf(CARET);
	return { text: s.replace(CARET, ''), caret };
}

/** 印を1つ外す（並びが空になったらその行も消す） */
export function removeMark(text: string, key: string): string {
	const i = text.indexOf(key);
	if (i < 0) return text;
	const lineStart = text.lastIndexOf('\n', i - 1) + 1;
	const nl = text.indexOf('\n', i);
	const lineEnd = nl < 0 ? text.length : nl;
	const line = text.slice(lineStart, i) + text.slice(i + key.length, lineEnd);
	if (line) return text.slice(0, lineStart) + line + text.slice(lineEnd);
	// 並びが空になった：行ごと消す（前後の改行は1つにする）
	if (lineStart === 0) return text.slice(nl < 0 ? lineEnd : lineEnd + 1);
	return normalize(text.slice(0, lineStart - 1) + text.slice(lineEnd)).text;
}

/** 空の行を1つ消す（start はその行の先頭）。前後の並びがつながる */
export function removeEmptyLine(text: string, start: number): string {
	if (text[start] !== '\n' && start < text.length) return text;
	const s = start === 0 ? text.slice(1) : text.slice(0, start - 1) + text.slice(start);
	return normalize(s).text;
}

/** 印を文字に戻す（貼った URL・ID）。その場所に元の文字が入り、前後の文とつながる */
export function unwrapRaw(text: string, key: string, raw: string): { text: string; caret: number } {
	const i = text.indexOf(key);
	if (i < 0) return { text, caret: -1 };
	const s = text.slice(0, i) + raw + CARET + text.slice(i + key.length);
	// 並びの行にほかの印が残っていれば、normalize で分かれる
	return normalize(s);
}

/** 並び（行）を、上（d=-1）・下（d=1）の文の部分の向こうへ動かす */
export function moveRow(text: string, units: BlockUnit[], rowIndex: number, d: -1 | 1): string {
	const row = units[rowIndex];
	const other = units[rowIndex + d];
	if (!row || row.type !== 'row' || !other) return text;
	const rowText = text.slice(row.start, row.end);
	const otherText = text.slice(other.start, other.end);
	const [a, b] = d < 0 ? [other, row] : [row, other];
	const swapped = d < 0 ? `${rowText}\n${otherText}` : `${otherText}\n${rowText}`;
	return normalize(text.slice(0, a.start) + swapped + text.slice(b.end)).text;
}

/** 印を全部外す（シンプルな書き方に戻すとき）。貼った URL・ID は文字に戻す。添付・引用は最後に付く */
export function stripMarks(text: string): string {
	const lines: string[] = [];
	for (const line of text.split('\n')) {
		if (!line || !ROW_LINE.test(line)) {
			lines.push(line);
			continue;
		}
		// 並びの行：貼った URL・ID だけを1行ずつ残し、何も残らなければ行ごと消す
		for (const it of itemsOf(line)) if (it.kind === 'r') lines.push(it.text);
	}
	return lines
		.join('\n')
		.replace(/[ \t]+$/gm, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** 送る本文：印を URL・nostr: に置き換える。並びの中の印は改行で区切る */
export function expandMarks(text: string, resolve: (item: BlockItem) => string | undefined): string {
	return text
		.split('\n')
		.map((line) => {
			if (!line || !ROW_LINE.test(line)) return line;
			return itemsOf(line)
				.map((it) => resolve(it))
				.filter((x): x is string => !!x)
				.join('\n');
		})
		.join('\n');
}

/** 本文にある印の key（添付・引用が消えたかを見る） */
export function markKeys(text: string): BlockItem[] {
	return itemsOf(text.replace(/\n/g, ''));
}

// ---- 貼り付け ----

const PASTE_RE =
	/(?<![/:.]|(?<!\\)\w)(?:nostr:)?((?:nevent1|note1|naddr1)[02-9ac-hj-np-z]+)|(https?:\/\/[^\s<>"'`]+)/gi;

export type PastedPart = { type: 'text'; text: string } | { type: 'quote'; bech: string } | { type: 'raw'; text: string };

/**
 * 貼った文を分ける：投稿の ID（note・nevent）は引用、記事などの ID（naddr）と画像・動画の URL は
 * そのままの文字を挟む部品に。ほかは文のまま
 */
export function splitPasted(pasted: string, isMediaUrl: (url: string) => boolean): PastedPart[] {
	const parts: PastedPart[] = [];
	let last = 0;
	for (const m of pasted.matchAll(PASTE_RE)) {
		const i = m.index ?? 0;
		let part: PastedPart | null = null;
		let raw = m[0];
		if (m[1]) {
			const bech = m[1].toLowerCase();
			part = bech.startsWith('naddr1') ? { type: 'raw', text: `nostr:${bech}` } : { type: 'quote', bech };
		} else if (m[2]) {
			raw = m[2].replace(/[)\].,!?、。）」]+$/, '');
			if (isMediaUrl(raw)) part = { type: 'raw', text: raw };
		}
		if (!part) continue;
		if (i > last) parts.push({ type: 'text', text: pasted.slice(last, i) });
		parts.push(part);
		last = i + raw.length;
	}
	if (last < pasted.length) parts.push({ type: 'text', text: pasted.slice(last) });
	return parts;
}
