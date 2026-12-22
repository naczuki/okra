// 長文記事（NIP-23 kind:30023）の Markdown を HTML にする。
// - NIP-23 は「Markdown に HTML を混ぜない」ので、生の HTML はそのまま文字として出す
// - nostr: のリンク（NIP-27）はアプリ内で開けるリンクにする
// - 本文中の nostr:note / nevent / naddr は、段落の途中にあってもその位置で引用カードにする（まとめたーと同じ）。
//   段落はその前後で分ける。リスト・引用・表などの中にあるものはリンクのまま
// - 「NIP-01」「kind:1」は GitHub の仕様書へのリンク（札）にする（specLinks.ts）。コード・リンクの文字の中はそのまま
// - 通信量を抑えるモードでは、画像をタップで読み込むボタンにする
// できた HTML は、表示する前に sanitize.ts の DOMPurify でもう一度消毒する。
import { Marked, type Token, type Tokens, type TokensList } from 'marked';
import * as nip19 from 'nostr-tools/nip19';
import { isSafeUrl } from './tags';
import { t } from '../i18n';
import { findSpec, SPEC_AT_START_RE, specAriaLabel, specFromMatch, type SpecLink } from './specLinks';

export type MdBlock = { type: 'html'; html: string } | { type: 'embed'; ref: string };

export interface MarkdownOptions {
	/** 通信量を抑えるモード */
	dataSaver: boolean;
}

const NOSTR_RE = /^nostr:((?:npub1|nprofile1|note1|nevent1|naddr1)[02-9ac-hj-np-z]+)/;
const EMBEDDABLE_RE = /^(?:note1|nevent1|naddr1)/;

interface SpecToken {
	type: 'spec';
	raw: string;
	link: SpecLink;
}

/** 仕様書へのリンクの HTML（NoteContent の札と同じ形） */
function specHtml(link: SpecLink): string {
	return `<a class="spec-link" href="${escapeHtml(link.url)}" title="${escapeHtml(link.label)}" aria-label="${escapeHtml(specAriaLabel(link))}">${escapeHtml(link.text)}</a>`;
}

interface NostrToken {
	type: 'nostr';
	raw: string;
	bech32: string;
}

export function escapeHtml(s: string): string {
	return s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/** nostr: の参照をリンクにする。表示はアプリ内で開き、href は njump（アプリの外で開いたとき用） */
function nostrLink(bech32: string, label?: string): string {
	let decoded: ReturnType<typeof nip19.decode>;
	try {
		decoded = nip19.decode(bech32);
	} catch {
		return escapeHtml(label ?? `nostr:${bech32}`);
	}
	const href = `https://njump.me/${bech32}`;
	const attrs = `href="${href}" data-nostr="${bech32}"`;
	switch (decoded.type) {
		case 'npub':
		case 'nprofile': {
			const pubkey = decoded.type === 'npub' ? decoded.data : decoded.data.pubkey;
			const text = label ?? `@${bech32.slice(0, 12)}…`;
			return `<a ${attrs} data-pubkey="${pubkey}" class="md-mention">${text}</a>`;
		}
		case 'note':
		case 'nevent':
			// アイコンは MarkdownBody の CSS で付ける（md-ref-note など）
			return `<a ${attrs} class="md-ref md-ref-note">${label ?? t.note.mdNote}</a>`;
		case 'naddr':
			return decoded.data.kind === 30023
				? `<a ${attrs} class="md-ref md-ref-article">${label ?? t.note.mdArticle}</a>`
				: `<a ${attrs} class="md-ref md-ref-link">${label ?? t.note.mdLink}</a>`;
		default:
			return escapeHtml(label ?? `nostr:${bech32}`);
	}
}

function createMarked(opts: MarkdownOptions): Marked {
	const md = new Marked({ gfm: true, breaks: true });
	md.use({
		extensions: [
			{
				name: 'nostr',
				level: 'inline',
				start(src: string) {
					const i = src.indexOf('nostr:');
					return i < 0 ? undefined : i;
				},
				tokenizer(src: string): NostrToken | undefined {
					const m = NOSTR_RE.exec(src);
					if (m) return { type: 'nostr', raw: m[0], bech32: m[1] };
					return undefined;
				},
				renderer(token) {
					return nostrLink((token as unknown as NostrToken).bech32);
				}
			},
			{
				name: 'spec',
				level: 'inline',
				start(src: string) {
					const i = findSpec(src);
					return i < 0 ? undefined : i;
				},
				tokenizer(src: string): SpecToken | undefined {
					// リンクの文字（[NIP-01](https://…)）の中ではリンクを重ねない
					if (this.lexer.state.inLink) return undefined;
					const m = SPEC_AT_START_RE.exec(src);
					if (m) return { type: 'spec', raw: m[0], link: specFromMatch(m) };
					return undefined;
				},
				renderer(token) {
					return specHtml((token as unknown as SpecToken).link);
				}
			}
		],
		renderer: {
			// NIP-23：HTML は扱わない（文字として表示）
			html({ text }) {
				return escapeHtml(text);
			},
			link({ href, tokens }) {
				const m = /^nostr:(.+)$/.exec(href);
				if (m) return nostrLink(m[1], this.parser.parseInline(tokens));
				// http(s)・mailto 以外のリンクは外して文字だけ出す
				if (!/^(https?|mailto):/i.test(href)) return this.parser.parseInline(tokens);
				return false;
			},
			image({ href, text }) {
				if (!isSafeUrl(href)) return escapeHtml(text);
				if (opts.dataSaver) {
					return `<button type="button" class="md-image-placeholder" data-src="${escapeHtml(href)}" data-alt="${escapeHtml(text)}">${t.note.loadImage}</button>`;
				}
				return false;
			}
		}
	});
	return md;
}

/** 段落の中のこのトークンが、カードにする nostr:note / nevent / naddr なら、その bech32 */
function embeddableRef(token: Token | NostrToken): string | undefined {
	if (token.type === 'nostr' && EMBEDDABLE_RE.test((token as NostrToken).bech32)) {
		return (token as NostrToken).bech32;
	}
	if (token.type === 'link') {
		// [nostr:nevent1…](nostr:nevent1…) のように、文字がそのまま参照になっているリンク
		const link = token as Tokens.Link;
		const m = /^nostr:(.+)$/.exec(link.href);
		if (m && EMBEDDABLE_RE.test(m[1]) && (link.text === link.href || link.text === m[1])) return m[1];
	}
	return undefined;
}

const isBlank = (t: Token) => t.type === 'br' || (t.type === 'text' && !t.raw.trim());

/** 前後の空白・改行だけのトークンを落とし、端の文字の空白も削る */
function trimInline(tokens: Token[]): Token[] {
	let start = 0;
	let end = tokens.length;
	while (start < end && isBlank(tokens[start])) start++;
	while (end > start && isBlank(tokens[end - 1])) end--;
	const out = tokens.slice(start, end);
	const trimText = (i: number, fn: (s: string) => string) => {
		const t = out[i];
		if (t?.type === 'text' && !('tokens' in t && t.tokens)) {
			out[i] = { ...t, raw: fn(t.raw), text: fn((t as Tokens.Text).text) } as Tokens.Text;
		}
	};
	trimText(0, (x) => x.trimStart());
	trimText(out.length - 1, (x) => x.trimEnd());
	return out;
}

/** 段落を、カードにする参照の前後で分ける。参照がなければ undefined */
function splitParagraph(token: Token): (Token | { ref: string })[] | undefined {
	if (token.type !== 'paragraph') return undefined;
	const inline = (token as Tokens.Paragraph).tokens;
	if (!inline.some((t) => embeddableRef(t))) return undefined;
	const out: (Token | { ref: string })[] = [];
	let run: Token[] = [];
	const flushRun = () => {
		const tokens = trimInline(run);
		run = [];
		if (tokens.length === 0) return;
		const raw = tokens.map((t) => t.raw).join('');
		out.push({ type: 'paragraph', raw, text: raw, tokens } as Tokens.Paragraph);
	};
	for (const t of inline) {
		const ref = embeddableRef(t);
		if (ref) {
			flushRun();
			out.push({ ref });
		} else {
			run.push(t);
		}
	}
	flushRun();
	return out;
}

/**
 * Markdown を、HTML のかたまりと引用カードの列にする。
 * 「>」を何千も重ねた本文などは marked が例外（Maximum call stack size exceeded）を投げるので、
 * そのときは整形せずに文字のまま出す（2026-12-22）
 */
export function markdownToBlocks(content: string, opts: MarkdownOptions): MdBlock[] {
	try {
		return parseBlocks(content, opts);
	} catch {
		return [{ type: 'html', html: `<p>${escapeHtml(content).replace(/\r?\n/g, '<br>')}</p>` }];
	}
}

function parseBlocks(content: string, opts: MarkdownOptions): MdBlock[] {
	const md = createMarked(opts);
	const tokens = md.lexer(content);
	const blocks: MdBlock[] = [];
	let chunk: Token[] = [];
	const flush = () => {
		if (chunk.length === 0) return;
		// 参照形式のリンク（[text][id]）の定義はかたまりごとに引き継ぐ
		const list = Object.assign(chunk, { links: tokens.links }) as TokensList;
		const html = md.parser(list);
		if (html.trim()) blocks.push({ type: 'html', html });
		chunk = [];
	};
	for (const token of tokens) {
		const parts = splitParagraph(token);
		if (!parts) {
			chunk.push(token);
			continue;
		}
		for (const part of parts) {
			if ('ref' in part) {
				flush();
				blocks.push({ type: 'embed', ref: part.ref });
			} else {
				chunk.push(part);
			}
		}
	}
	flush();
	return blocks;
}

/** 要約を作るのに読む長さ。記号を落とす正規表現は、細工した長い本文だと長さの2乗の時間がかかるので、先頭だけ読む */
const EXCERPT_SOURCE = 4000;

/** カードに出す要約用に、Markdown の記号を落とした先頭の文章 */
export function plainExcerpt(content: string, max = 120): string {
	let head = content.slice(0, EXCERPT_SOURCE).replace(/```[\s\S]*?```/g, ' ');
	// 切ったところがコードの途中なら、そのコードも落とす
	if (content.length > EXCERPT_SOURCE) head = head.replace(/```[\s\S]*$/, ' ');
	const text = head
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/nostr:[a-z0-9]+/g, ' ')
		.replace(/https?:\/\/\S+/g, ' ')
		.replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
		.replace(/[*_~`|]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return text.length > max ? `${text.slice(0, max)}…` : text;
}
