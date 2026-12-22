// NIP-19 の ID（npub・nprofile・note・nevent・naddr）の読み書き。
// 検索欄に入れた文字・URL のパス（/nevent1… など、ほかのクライアントと同じ形）から開くものを決める。
// ここは nostr-tools だけを使う（リレーにはつながない）
import * as nip19 from 'nostr-tools/nip19';

export type Pointer =
	| { type: 'profile'; pubkey: string; relays: string[] }
	| { type: 'event'; id: string; relays: string[]; author?: string; kind?: number }
	| { type: 'address'; kind: number; pubkey: string; identifier: string; relays: string[] };

/** 検索欄などに入れたもの。hex は 16 進 64 桁（イベントIDか公開鍵か分からない） */
export type InputTarget = Pointer | { type: 'hex'; hex: string };

const BECH32_CHARS = '[02-9ac-hj-np-z]';
/** 文字列の中の ID（URL の一部や nostr: 付きでも拾う） */
const ENTITY_IN_TEXT = new RegExp(`(?:npub|nprofile|note|nevent|naddr)1${BECH32_CHARS}{6,}`);
const NSEC_IN_TEXT = new RegExp(`nsec1${BECH32_CHARS}{6,}`);
/** パス全体が ID のとき（/nevent1… の nevent1… の部分） */
export const ENTITY_SEGMENT = new RegExp(`^(?:npub|nprofile|note|nevent|naddr)1${BECH32_CHARS}{6,}$`);

/** ID に書かれたリレーのうち、読む数（いくつでも書けるので。引用などで足すときは、さらに relays.ts の capHints で絞る） */
const POINTER_RELAYS = 10;
const hintsOf = (relays: string[] | undefined) => (relays ?? []).slice(0, POINTER_RELAYS);

/** npub / nprofile / note / nevent / naddr（nostr: 付きも可）を読む。読めなければ undefined */
export function decodePointer(input: string): Pointer | undefined {
	const s = input.trim().replace(/^nostr:/, '');
	try {
		const d = nip19.decode(s);
		switch (d.type) {
			case 'npub':
				return { type: 'profile', pubkey: d.data, relays: [] };
			case 'nprofile':
				return { type: 'profile', pubkey: d.data.pubkey, relays: hintsOf(d.data.relays) };
			case 'note':
				return { type: 'event', id: d.data, relays: [] };
			case 'nevent':
				return {
					type: 'event',
					id: d.data.id,
					relays: hintsOf(d.data.relays),
					author: d.data.author,
					kind: d.data.kind
				};
			case 'naddr':
				return {
					type: 'address',
					kind: d.data.kind,
					pubkey: d.data.pubkey,
					identifier: d.data.identifier,
					relays: hintsOf(d.data.relays)
				};
		}
	} catch {
		// 読めないものは無視
	}
	return undefined;
}

/**
 * 検索欄に入れたものが ID なら、それを読む。ふつうの検索の言葉なら undefined。
 * - nostr: 付き・njump.me などの URL・大文字の bech32（QR コードから読んだもの）も読む
 * - 空白を含むもの（文章）は、ID を含んでいても検索の言葉として扱う
 * - 秘密鍵（nsec）は ID として読まない。ふつうの検索の言葉として扱う（テスト用アカウントの nsec を文字列で探せるように）
 */
export function parseInput(input: string): InputTarget | undefined {
	const s = input.trim();
	if (!s || /\s/.test(s)) return undefined;
	const lower = s.toLowerCase();
	const hex = /^(?:nostr:)?([0-9a-f]{64})$/.exec(lower);
	if (hex) return { type: 'hex', hex: hex[1] };
	const m = ENTITY_IN_TEXT.exec(lower);
	return m ? decodePointer(m[0]) : undefined;
}

/** 文字列に秘密鍵（nsec1…）が含まれているか（大文字・URL や文の中のものも） */
export function hasNsec(input: string): boolean {
	return NSEC_IN_TEXT.test(input.toLowerCase());
}

/** URL のパス（/npub1… など）から開くものを読む。ID でなければ undefined */
export function pointerFromPath(pathname: string): Pointer | undefined {
	let segment = pathname.replace(/^\/+|\/+$/g, '');
	try {
		segment = decodeURIComponent(segment);
	} catch {
		return undefined;
	}
	segment = segment.replace(/^nostr:/, '').toLowerCase();
	return ENTITY_SEGMENT.test(segment) ? decodePointer(segment) : undefined;
}

const wss = (relays: string[] | undefined) =>
	[...new Set((relays ?? []).filter((r) => r.startsWith('wss://')))].slice(0, 2);

/** 開いたものの URL のパス（ほかのクライアントと同じく /npub1… /nevent1… /naddr1…） */
export function pathOfPointer(p: Pointer): string {
	switch (p.type) {
		case 'profile':
			return `/${nip19.npubEncode(p.pubkey)}`;
		case 'event':
			return `/${nip19.neventEncode({ id: p.id, relays: wss(p.relays), author: p.author, kind: p.kind })}`;
		case 'address':
			return `/${nip19.naddrEncode({
				kind: p.kind,
				pubkey: p.pubkey,
				identifier: p.identifier,
				relays: wss(p.relays)
			})}`;
	}
}

/** npub を短くした形（先頭12文字：npub10elfcs4）。名前の無い人の表示に使う */
export function shortNpub(pubkey: string): string {
	try {
		return nip19.npubEncode(pubkey).slice(0, 12);
	} catch {
		return pubkey.slice(0, 8);
	}
}
