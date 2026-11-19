import { decodePointer, type Pointer } from './nip19';
import { emojiTags } from './tags';
import type { NostrEvent } from './types';

export type Token =
	| { type: 'text'; text: string }
	| { type: 'link'; url: string }
	| { type: 'image'; url: string }
	| { type: 'video'; url: string }
	| { type: 'nostr'; raw: string; pointer: Pointer }
	| { type: 'emoji'; shortcode: string; url: string }
	| { type: 'hashtag'; tag: string };

const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp)$/i;
const VIDEO_EXT = /\.(?:mp4|webm|mov|m4v|ogv)$/i;

const PATTERN =
	/(https?:\/\/[^\s<>"'`]+)|(nostr:(?:npub1|nprofile1|note1|nevent1|naddr1)[02-9ac-hj-np-z]+)|(:[a-zA-Z0-9_-]+:)|((?<=^|\s)#[^\s#!"$%&'()*+,./:;<=>?@[\\\]^`{|}~]+)/g;

/** imeta タグの url -> MIME タイプ */
function imetaTypes(event: NostrEvent): Map<string, string> {
	const map = new Map<string, string>();
	for (const t of event.tags) {
		if (t[0] !== 'imeta') continue;
		const fields = Object.fromEntries(
			t.slice(1).map((f) => {
				const i = f.indexOf(' ');
				return [f.slice(0, i), f.slice(i + 1)];
			})
		);
		if (fields.url && fields.m) map.set(fields.url, fields.m);
	}
	return map;
}

function trimUrl(url: string): string {
	// 文末の句読点や閉じかっこはURLに含めない
	return url.replace(/[)\].,!?、。）」]+$/, '');
}

function mediaType(url: string, imeta: Map<string, string>): 'image' | 'video' | undefined {
	const m = imeta.get(url);
	if (m?.startsWith('image/')) return 'image';
	if (m?.startsWith('video/')) return 'video';
	try {
		const path = new URL(url).pathname;
		if (IMAGE_EXT.test(path)) return 'image';
		if (VIDEO_EXT.test(path)) return 'video';
	} catch {
		return undefined;
	}
	return undefined;
}

export function tokenize(event: NostrEvent, extraEmojis: Record<string, string> = {}): Token[] {
	const content = event.content;
	const emojis: Record<string, string> = { ...extraEmojis };
	for (const e of emojiTags(event)) emojis[e.shortcode] = e.url;
	const imeta = imetaTypes(event);

	const tokens: Token[] = [];
	let last = 0;
	const pushText = (text: string) => {
		if (!text) return;
		const prev = tokens.at(-1);
		if (prev?.type === 'text') prev.text += text;
		else tokens.push({ type: 'text', text });
	};

	for (const m of content.matchAll(PATTERN)) {
		const index = m.index ?? 0;
		pushText(content.slice(last, index));
		let consumed = m[0];
		if (m[1]) {
			const url = trimUrl(m[1]);
			consumed = url;
			const media = mediaType(url, imeta);
			tokens.push(media ? { type: media, url } : { type: 'link', url });
		} else if (m[2]) {
			const pointer = decodePointer(m[2]);
			if (pointer) tokens.push({ type: 'nostr', raw: m[2], pointer });
			else pushText(m[2]);
		} else if (m[3]) {
			const code = m[3].slice(1, -1);
			if (emojis[code]) tokens.push({ type: 'emoji', shortcode: code, url: emojis[code] });
			else pushText(m[3]);
		} else if (m[4]) {
			tokens.push({ type: 'hashtag', tag: m[4].slice(1) });
		}
		last = index + consumed.length;
	}
	pushText(content.slice(last));
	return tokens;
}

/** 名前などの短い文字列のカスタム絵文字だけ置き換える */
export function emojify(text: string, emojis: Record<string, string>): Token[] {
	const tokens: Token[] = [];
	let last = 0;
	for (const m of text.matchAll(/:([a-zA-Z0-9_-]+):/g)) {
		const url = emojis[m[1]];
		if (!url) continue;
		const index = m.index ?? 0;
		if (index > last) tokens.push({ type: 'text', text: text.slice(last, index) });
		tokens.push({ type: 'emoji', shortcode: m[1], url });
		last = index + m[0].length;
	}
	if (last < text.length) tokens.push({ type: 'text', text: text.slice(last) });
	return tokens;
}
