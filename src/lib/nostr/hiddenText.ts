/**
 * 見えない文字に埋め込まれた文（nokakoi の「セクシー餃子」）を取り出す。
 *
 * nokakoi は、隠したい文を UTF-8 のバイト列にして、1バイトずつ U+E00F0＋バイト値 の文字
 * （U+E00F0〜U+E01EF。ほとんどが異体字セレクタ補助で、どのクライアントでも何も表示されない）に置き換え、
 * 見える1文字（既定は 🥟）の後ろに付けて送る。取り出すときはその逆をする。
 * 取り出した文の中にさらに埋め込んであることもある（入れ子。nokakoi のツールでは「スーパーセクシー餃子」）。
 */

/** 埋め込みに使う文字が続いている部分 */
const HIDDEN_RUN = /[\u{E00F0}-\u{E01EF}]+/gu;
const HIDDEN_CHAR = /[\u{E00F0}-\u{E01EF}]/u;
const OFFSET = 0xe00f0;

/** 入れ子を開ける深さの上限（nokakoi のリアクションの処理と同じ10段） */
export const MAX_HIDDEN_DEPTH = 10;

/**
 * visible は埋め込みを付けてある見える1文字。
 * 前に文字が無いとき・空白や幅ゼロのスペース（U+200B）など見えない文字のときは空（表示では EMPTY_MARK を出す）
 */
/** 埋め込みを付けてある文字が見えないときに、代わりに出す印（押す所がわかるように。2026-11-26 にユーザーから頼まれて 🥟 から変えた） */
export const EMPTY_MARK = '［］';

export type HiddenPart = { type: 'text'; text: string } | { type: 'hidden'; visible: string; text: string };

export function hasHiddenText(text: string): boolean {
	return HIDDEN_CHAR.test(text);
}

/** 埋め込みの文字列を文に戻す。UTF-8 として読めなければ undefined */
export function decodeHidden(run: string): string | undefined {
	const bytes: number[] = [];
	for (const ch of run) bytes.push((ch.codePointAt(0) ?? 0) - OFFSET);
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
	} catch {
		return undefined;
	}
}

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined;

/** 文字列の最後の1文字（書記素。絵文字の組み合わせや肌の色も1つ） */
function lastGrapheme(text: string): string {
	if (!text) return '';
	if (segmenter) {
		let last = '';
		for (const s of segmenter.segment(text)) last = s.segment;
		return last;
	}
	return Array.from(text).at(-1) ?? '';
}

/** 空白・改行と、幅ゼロのスペースなど表示されない文字（Unicode の Cf） */
const INVISIBLE = /^[\s\p{Cf}]+$/u;

/**
 * 文字列を、ふつうの文字と埋め込みのある部分に分ける。
 * 埋め込みの直前の1文字を見える文字（visible）として部分に含める。見えない文字なら外して visible を空にする
 * （空白・改行はそのまま文字として残す）。読めない埋め込みは消す
 */
export function splitHidden(text: string): HiddenPart[] {
	const parts: HiddenPart[] = [];
	const pushText = (t: string) => {
		if (!t) return;
		const prev = parts.at(-1);
		if (prev?.type === 'text') prev.text += t;
		else parts.push({ type: 'text', text: t });
	};
	let last = 0;
	for (const m of text.matchAll(HIDDEN_RUN)) {
		const index = m.index ?? 0;
		let before = text.slice(last, index);
		last = index + m[0].length;
		const decoded = decodeHidden(m[0]);
		if (decoded === undefined) {
			pushText(before);
			continue;
		}
		let visible = lastGrapheme(before);
		if (/^\s+$/.test(visible)) visible = '';
		else before = before.slice(0, before.length - visible.length);
		if (INVISIBLE.test(visible)) visible = '';
		pushText(before);
		parts.push({ type: 'hidden', visible, text: decoded });
	}
	pushText(text.slice(last));
	return parts;
}

/** 埋め込みを外して、見える文字だけにする（ボタンの中など、押して開けない所で出すとき。見えない文字の所は EMPTY_MARK） */
export function visibleOnly(parts: HiddenPart[]): string {
	return parts.map((p) => (p.type === 'text' ? p.text : p.visible || EMPTY_MARK)).join('');
}

/** 埋め込みの文をつなげたもの（入れ子の中の埋め込みは開けずに見える文字だけ）。押して開けない所で title に出す */
export function hiddenSummary(parts: HiddenPart[]): string {
	return parts.flatMap((p) => (p.type === 'hidden' ? [visibleOnly(splitHidden(p.text))] : [])).join(' / ');
}
