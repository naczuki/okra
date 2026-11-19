// 長文記事（NIP-23 kind:30023）の Markdown を HTML にする。
// - NIP-23 は「Markdown に HTML を混ぜない」ので、生の HTML はそのまま文字として出す
// - nostr: のリンク（NIP-27）はアプリ内で開けるリンクにする
// - 1段落が nostr:note / nevent / naddr だけのときは、引用カードとして差し込む
// - 通信量を抑えるモードでは、画像をタップで読み込むボタンにする
// できた HTML は、表示する前に sanitize.ts の DOMPurify でもう一度消毒する。
import { Marked, type Token, type Tokens, type TokensList } from 'marked';
import * as nip19 from 'nostr-tools/nip19';
import { isSafeUrl } from './tags';

export type MdBlock = { type: 'html'; html: string } | { type: 'embed'; ref: string };

export interface MarkdownOptions {
	/** 通信量を抑えるモード */
	dataSaver: boolean;
}

const NOSTR_RE = /^nostr:((?:npub1|nprofile1|note1|nevent1|naddr1)[02-9ac-hj-np-z]+)/;
const EMBEDDABLE_RE = /^(?:note1|nevent1|naddr1)/;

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
			return `<a ${attrs} class="md-ref">${label ?? '📝 投稿'}</a>`;
		case 'naddr':
			return `<a ${attrs} class="md-ref">${label ?? (decoded.data.kind === 30023 ? '📄 記事' : '🔗 リンク')}</a>`;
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
					return `<button type="button" class="md-image-placeholder" data-src="${escapeHtml(href)}" data-alt="${escapeHtml(text)}">🖼 画像を読み込む</button>`;
				}
				return false;
			}
		}
	});
	return md;
}

/** 段落が nostr:note / nevent / naddr だけなら、その bech32 */
function standaloneRef(token: Token): string | undefined {
	if (token.type !== 'paragraph') return undefined;
	const inner = (token as Tokens.Paragraph).tokens.filter(
		(t) => !(t.type === 'text' && !t.raw.trim()) && t.type !== 'br'
	);
	if (inner.length !== 1) return undefined;
	const only = inner[0] as Token | NostrToken;
	if (only.type === 'nostr' && EMBEDDABLE_RE.test((only as NostrToken).bech32)) {
		return (only as NostrToken).bech32;
	}
	if (only.type === 'link') {
		const link = only as Tokens.Link;
		const m = /^nostr:(.+)$/.exec(link.href);
		if (m && EMBEDDABLE_RE.test(m[1]) && (link.text === link.href || link.text === m[1])) return m[1];
	}
	return undefined;
}

/** Markdown を、HTML のかたまりと引用カードの列にする */
export function markdownToBlocks(content: string, opts: MarkdownOptions): MdBlock[] {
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
		const ref = standaloneRef(token);
		if (ref) {
			flush();
			blocks.push({ type: 'embed', ref });
		} else {
			chunk.push(token);
		}
	}
	flush();
	return blocks;
}

/** カードに出す要約用に、Markdown の記号を落とした先頭の文章 */
export function plainExcerpt(content: string, max = 120): string {
	const text = content
		.replace(/```[\s\S]*?```/g, ' ')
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
