// NIP-57 ザップと LNURL-pay（LUD-06・LUD-16）のうち、通信しない部分
import * as nip19 from 'nostr-tools/nip19';
import { addressOf, isAddressable } from './tags';
import type { EventParams, NostrEvent } from './types';

const HEX64 = /^[0-9a-f]{64}$/;

// ---- bech32（lnurl1… を読むため。BIP-173） ----

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

function polymod(values: number[]): number {
	const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
	let chk = 1;
	for (const v of values) {
		const top = chk >>> 25;
		chk = ((chk & 0x1ffffff) << 5) ^ v;
		for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
	}
	return chk >>> 0;
}

function hrpExpand(hrp: string): number[] {
	const out: number[] = [];
	for (const c of hrp) out.push(c.charCodeAt(0) >>> 5);
	out.push(0);
	for (const c of hrp) out.push(c.charCodeAt(0) & 31);
	return out;
}

/** bech32 を読む（長さの上限なし。LNURL は 90 文字を超えるため）。読めなければ undefined */
export function bech32Decode(input: string): { prefix: string; bytes: Uint8Array } | undefined {
	const s = input.trim();
	if (s !== s.toLowerCase() && s !== s.toUpperCase()) return undefined;
	const str = s.toLowerCase();
	const sep = str.lastIndexOf('1');
	if (sep < 1 || sep + 7 > str.length) return undefined;
	const prefix = str.slice(0, sep);
	const data: number[] = [];
	for (const c of str.slice(sep + 1)) {
		const v = CHARSET.indexOf(c);
		if (v < 0) return undefined;
		data.push(v);
	}
	if (polymod([...hrpExpand(prefix), ...data]) !== 1) return undefined;
	// 5ビットずつを8ビットずつに並べ直す
	const words = data.slice(0, -6);
	let acc = 0;
	let bits = 0;
	const bytes: number[] = [];
	for (const w of words) {
		acc = (acc << 5) | w;
		bits += 5;
		while (bits >= 8) {
			bits -= 8;
			bytes.push((acc >>> bits) & 0xff);
		}
	}
	if (bits >= 5 || ((acc << (8 - bits)) & 0xff) !== 0) return undefined;
	return { prefix, bytes: new Uint8Array(bytes) };
}

/** lnurl1… → URL（LUD-01）。https（と .onion の http）だけ */
export function decodeLnurl(lnurl: string): string | undefined {
	const d = bech32Decode(lnurl.replace(/^lightning:/i, ''));
	if (!d || d.prefix !== 'lnurl') return undefined;
	const url = new TextDecoder().decode(d.bytes);
	return isPayUrl(url) ? url : undefined;
}

/** URL → lnurl1…（ザップリクエストの lnurl タグ・パラメータ用） */
export function encodeLnurl(url: string): string {
	return nip19.encodeBytes('lnurl', new TextEncoder().encode(url));
}

function isPayUrl(url: string): boolean {
	try {
		const u = new URL(url);
		return u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname.endsWith('.onion'));
	} catch {
		return false;
	}
}

/**
 * ライトニングアドレス（LUD-16 の user@domain）→ https://domain/.well-known/lnurlp/user。
 * onion は扱わない（ブラウザから届かないため）
 */
export function lightningAddressUrl(address: string): string | undefined {
	const m = /^([a-z0-9_.+-]+)@([a-z0-9.-]+\.[a-z0-9-]+)$/i.exec(address.trim());
	if (!m || m[2].toLowerCase().endsWith('.onion')) return undefined;
	return `https://${m[2].toLowerCase()}/.well-known/lnurlp/${m[1]}`;
}

/** プロフィール（kind:0）の lud16 か lud06 から、LNURL-pay の URL を出す（lud16 を優先） */
export function payUrlOf(profile: { lud16?: string; lud06?: string } | undefined): string | undefined {
	if (!profile) return undefined;
	if (profile.lud16) {
		const url = profile.lud16.toLowerCase().startsWith('lnurl1')
			? decodeLnurl(profile.lud16)
			: lightningAddressUrl(profile.lud16);
		if (url) return url;
	}
	return profile.lud06 ? decodeLnurl(profile.lud06) : undefined;
}

// ---- LNURL-pay の最初の応答（LUD-06） ----

export interface PayInfo {
	url: string;
	callback: string;
	/** ミリサトシ */
	minSendable: number;
	maxSendable: number;
	/** LUD-12 のコメントの文字数（0 ならコメント不可） */
	commentAllowed: number;
	/** NIP-57 のザップに対応しているか（allowsNostr と正しい nostrPubkey の両方） */
	allowsNostr: boolean;
	/** 受領書（kind:9735）に署名する公開鍵 */
	nostrPubkey?: string;
}

/** LNURL-pay の応答を読む。おかしいときは理由つきで例外を投げる */
export function parsePayInfo(url: string, json: unknown): PayInfo {
	const j = (json ?? {}) as Record<string, unknown>;
	if (j.status === 'ERROR') {
		throw new Error(`ウォレットのサーバーがエラーを返しました：${typeof j.reason === 'string' ? j.reason : '理由不明'}`);
	}
	if (j.tag !== 'payRequest') throw new Error('ウォレットのサーバーの応答が LNURL-pay の形式ではありません');
	const callback = typeof j.callback === 'string' ? j.callback : '';
	if (!isPayUrl(callback)) throw new Error('ウォレットのサーバーの応答に callback の URL が含まれていません');
	const min = Number(j.minSendable);
	const max = Number(j.maxSendable);
	if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max < min) {
		throw new Error('ウォレットのサーバーが受け付ける金額の範囲を取得できませんでした');
	}
	const nostrPubkey = typeof j.nostrPubkey === 'string' && HEX64.test(j.nostrPubkey) ? j.nostrPubkey : undefined;
	const comment = Number(j.commentAllowed);
	return {
		url,
		callback,
		minSendable: Math.ceil(min),
		maxSendable: Math.floor(max),
		commentAllowed: Number.isFinite(comment) && comment > 0 ? Math.floor(comment) : 0,
		allowsNostr: j.allowsNostr === true && !!nostrPubkey,
		nostrPubkey
	};
}

/**
 * callback に金額などを付けた URL（LUD-06：callback に ? か & でつなぐ）。
 * 空白は「+」ではなく %20 にする（「+」を空白に戻さないサーバーだと、
 * ザップリクエストの JSON が変わって署名が合わなくなるため）
 */
export function callbackUrl(callback: string, params: Record<string, string>): string {
	const query = Object.entries(params)
		.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
		.join('&');
	const [base, hash] = callback.split('#', 2);
	const sep = base.includes('?') ? (base.endsWith('?') || base.endsWith('&') ? '' : '&') : '?';
	return `${base}${sep}${query}${hash !== undefined ? `#${hash}` : ''}`;
}

// ---- bolt11 の金額 ----

/** bolt11 の請求書の金額（ミリサトシ）。金額の無い請求書・読めないものは undefined */
export function bolt11Msats(invoice: string): number | undefined {
	const m = /^ln(?:bc|tb|bcrt|tbs|sb)(\d+)([munp]?)1[02-9ac-hj-np-z]+$/i.exec(invoice.trim());
	if (!m) return undefined;
	const n = BigInt(m[1]);
	// 1 BTC = 100,000,000,000 msat
	switch (m[2].toLowerCase()) {
		case '':
			return Number(n * 100_000_000_000n);
		case 'm':
			return Number(n * 100_000_000n);
		case 'u':
			return Number(n * 100_000n);
		case 'n':
			return Number(n * 100n);
		case 'p':
			// 1p = 0.1 msat。10 の倍数でなければ msat にできない（BOLT 11 でも不正）
			return n % 10n === 0n ? Number(n / 10n) : undefined;
	}
	return undefined;
}

// ---- ザップリクエスト（kind:9734） ----

/** ザップの受け取り手の指定（Appendix G の zap タグ） */
export interface ZapSplit {
	pubkey: string;
	relay?: string;
	weight?: number;
}

export function zapSplits(event: NostrEvent): ZapSplit[] {
	return event.tags
		.filter((t) => t[0] === 'zap' && HEX64.test(t[1] ?? ''))
		.map((t) => {
			const w = Number(t[3]);
			return {
				pubkey: t[1],
				relay: t[2] && /^wss?:\/\//i.test(t[2]) ? t[2] : undefined,
				weight: t[3] !== undefined && Number.isFinite(w) ? w : undefined
			};
		});
}

/**
 * ザップの受け取り手。zap タグがあればそちら（Appendix G の SHOULD）、無ければ作者。
 * 受け取り手が複数（分割）のときは split: true（今は送れない）
 */
export function zapRecipient(event: NostrEvent): { pubkey: string; relay?: string; split: boolean } {
	const splits = zapSplits(event);
	if (splits.length === 0) return { pubkey: event.pubkey, split: false };
	// 重みが一部だけ書かれているときは、重みの無い人は受け取らない（Appendix G）
	const someWeighted = splits.some((s) => s.weight !== undefined);
	const receivers = splits.filter((s) => (someWeighted ? (s.weight ?? 0) > 0 : true));
	const unique = [...new Map(receivers.map((s) => [s.pubkey, s])).values()];
	if (unique.length === 1) return { pubkey: unique[0].pubkey, relay: unique[0].relay, split: false };
	return { pubkey: event.pubkey, split: true };
}

export function zapRequestParams(opts: {
	recipient: string;
	target?: NostrEvent;
	msats: number;
	comment: string;
	relays: string[];
	lnurl: string;
}): EventParams {
	const tags: string[][] = [
		['relays', ...opts.relays],
		['amount', String(opts.msats)],
		['lnurl', opts.lnurl],
		['p', opts.recipient]
	];
	const t = opts.target;
	if (t) {
		tags.push(['e', t.id]);
		if (isAddressable(t)) tags.push(['a', addressOf(t)]);
		tags.push(['k', String(t.kind)]);
	}
	return { kind: 9734, content: opts.comment, tags };
}

// ---- 受領書（kind:9735） ----

export interface ZapReceiptInfo {
	/** ザップを送った人（P タグ、なければザップリクエストの作者） */
	sender: string;
	/** 受け取った人（p タグ） */
	recipient?: string;
	msats?: number;
	comment: string;
	eventId?: string;
	address?: string;
	bolt11?: string;
	request?: NostrEvent;
}

function parseRequest(desc: string | undefined): NostrEvent | undefined {
	if (!desc) return undefined;
	try {
		const req = JSON.parse(desc) as NostrEvent;
		return req && typeof req === 'object' && Array.isArray(req.tags) ? req : undefined;
	} catch {
		return undefined;
	}
}

export function parseZapReceipt(event: NostrEvent): ZapReceiptInfo {
	const tag = (name: string) => event.tags.find((t) => t[0] === name)?.[1];
	const request = parseRequest(tag('description'));
	const bolt11 = tag('bolt11');
	const amountTag = request?.tags.find((t) => t[0] === 'amount')?.[1];
	const fromInvoice = bolt11 ? bolt11Msats(bolt11) : undefined;
	const fromRequest = amountTag && /^\d+$/.test(amountTag) ? Number(amountTag) : undefined;
	return {
		sender: tag('P') ?? (typeof request?.pubkey === 'string' ? request.pubkey : event.pubkey),
		recipient: tag('p'),
		msats: fromInvoice ?? fromRequest,
		comment: typeof request?.content === 'string' ? request.content : '',
		eventId: tag('e'),
		address: tag('a'),
		bolt11,
		request
	};
}

/**
 * 受領書が正しいか（NIP-57 Appendix F の MUST の2つ）。
 * - 受領書の作者が、受け取り手の LNURL サーバーの nostrPubkey と同じ
 * - bolt11 の金額が、ザップリクエストの amount と同じ（amount があれば）
 * ザップリクエストの lnurl が受け取り手の lnurl と同じか（SHOULD）は見ない。
 * lud16 と lud06 のどちらから作ったかや、ドメインの大文字・小文字で URL の形が変わり、
 * 正しいザップまで隠してしまうため
 */
export function isValidZapReceipt(event: NostrEvent, nostrPubkey: string | undefined): boolean {
	if (event.kind !== 9735 || !nostrPubkey || event.pubkey !== nostrPubkey) return false;
	const info = parseZapReceipt(event);
	if (!info.bolt11 || !info.request || info.request.kind !== 9734) return false;
	const invoice = bolt11Msats(info.bolt11);
	const amountTag = info.request.tags.find((t) => t[0] === 'amount')?.[1];
	if (amountTag !== undefined && (invoice === undefined || String(invoice) !== amountTag)) return false;
	return true;
}

/**
 * ザップリクエスト（kind:9734）を受領書と同じ形にする。
 * 送った人＝作者、受け取った人＝p タグ、金額＝amount タグ（ミリサトシ）、コメント＝本文
 */
export function parseZapRequest(event: NostrEvent): ZapReceiptInfo {
	const tag = (name: string) => event.tags.find((t) => t[0] === name)?.[1];
	const amount = tag('amount');
	return {
		sender: event.pubkey,
		recipient: tag('p'),
		msats: amount && /^\d+$/.test(amount) ? Number(amount) : undefined,
		comment: event.content,
		eventId: tag('e'),
		address: tag('a'),
		request: event
	};
}
