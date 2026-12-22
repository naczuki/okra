// NIP-57 ザップ：LNURL-pay の問い合わせ、ザップリクエストの送信、受領書の取得と検証
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { trimOldest } from './bounded';
import { missingProfiles, profiles, putProfileEvent, requestProfile } from './cache.svelte';
import { fetchEvents, fetchLatest, readRelays, signEvent, streamEventsWithStats, subscribe } from './client';
import { mergeEvents, reactionKey, SUMMARY_TIMEOUT } from './reactions.svelte';
import { parseRelayList } from './relays';
import { isAddressable } from './tags';
import type { NostrEvent } from './types';
import {
	bolt11Msats,
	callbackUrl,
	encodeLnurl,
	isValidZapReceipt,
	parsePayInfo,
	parseZapReceipt,
	payUrlOf,
	zapRequestParams,
	type PayInfo,
	type ZapReceiptInfo
} from './zap';
import { settings } from '../stores/settings.svelte';
import { t } from '../i18n';

// ---- LNURL-pay の最初の応答（URL ごとに覚える） ----

export type PayState =
	| { status: 'loading' }
	| { status: 'ok'; info: PayInfo }
	| { status: 'error'; message: string };

export const payStates = new SvelteMap<string, PayState>();
const payPromises = new Map<string, Promise<PayInfo>>();

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), timeoutMs);
	// 本文を読み終わるまで時間切れを効かせる（ヘッダーだけ返して本文が止まるサーバーを、いつまでも待たないように）
	let res: Response;
	let text: string;
	try {
		res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
		text = await res.text();
	} catch {
		throw new Error(
			ctrl.signal.aborted
				? t.errors.walletNoAnswer
				: t.errors.walletUnreachable
		);
	} finally {
		clearTimeout(timer);
	}
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		throw new Error(t.errors.walletBadResponse(res.status));
	}
	// LUD-01：HTTP の状態コードには意味がないので見ずに、中身の JSON で判断する。
	// エラーは {"status":"ERROR","reason":…}（LUD-06）
	const j = json as { status?: unknown; reason?: unknown };
	if (j?.status === 'ERROR') {
		throw new Error(t.errors.walletError(typeof j.reason === 'string' ? j.reason : undefined));
	}
	return json;
}

/** LNURL-pay の URL に問い合わせる。retry なら前の失敗を忘れて聞き直す */
export function fetchPayInfo(url: string, opts: { retry?: boolean } = {}): Promise<PayInfo> {
	const state = payStates.get(url);
	if (opts.retry && state?.status === 'error') payPromises.delete(url);
	const hit = payPromises.get(url);
	if (hit) return hit;
	payStates.set(url, { status: 'loading' });
	const p = fetchJson(url, 10_000).then((json) => parsePayInfo(url, json));
	payPromises.set(url, p);
	p.then(
		(info) => payStates.set(url, { status: 'ok', info }),
		(e: unknown) => payStates.set(url, { status: 'error', message: e instanceof Error ? e.message : String(e) })
	);
	return p;
}

// ---- 受領書（kind:9735）の検証（NIP-57 Appendix F） ----

const receiptCache = new Map<string, ZapReceiptInfo>();
/** 覚えておく受領書の数（超えたら古く入れたものから忘れる。忘れても読み直すだけ） */
const RECEIPTS_MAX = 5_000;

export function receiptInfo(event: NostrEvent): ZapReceiptInfo {
	let info = receiptCache.get(event.id);
	if (!info) {
		info = parseZapReceipt(event);
		receiptCache.set(event.id, info);
		trimOldest(receiptCache, RECEIPTS_MAX);
	}
	return info;
}

/**
 * ok＝正しい受領書、bad＝発行者か金額が合わない、
 * pending＝確かめている途中、unknown＝受け取り手の LNURL サーバーに問い合わせられず確かめられない
 */
export type ZapVerdict = 'ok' | 'bad' | 'pending' | 'unknown';

export function zapVerdict(event: NostrEvent): ZapVerdict {
	const { recipient } = receiptInfo(event);
	if (!recipient) return 'bad';
	const profile = profiles.get(recipient);
	if (!profile) return missingProfiles.has(recipient) ? 'unknown' : 'pending';
	const url = payUrlOf(profile);
	if (!url) return 'unknown';
	const state = payStates.get(url);
	if (!state || state.status === 'loading') return 'pending';
	if (state.status === 'error') return 'unknown';
	return isValidZapReceipt(event, state.info.nostrPubkey) ? 'ok' : 'bad';
}

/** 検証に要るもの（受け取り手のプロフィールと LNURL-pay の応答）を取りに行く。$effect の中で呼ぶ */
export function requestZapVerification(event: NostrEvent) {
	const { recipient } = receiptInfo(event);
	if (!recipient) return;
	requestProfile(recipient);
	const url = payUrlOf(profiles.get(recipient));
	if (url && !payStates.has(url)) verifyPayInfo(url, 0);
}

/**
 * 検証のための問い合わせ。失敗したら間をあけて何度か聞き直す（つながりの悪いときに一度失敗しただけで、
 * リロードするまでその人宛ての zap の通知が出なかった。2026-12-07）
 */
const VERIFY_RETRY_MS = [15_000, 60_000, 5 * 60_000];

function verifyPayInfo(url: string, attempt: number) {
	fetchPayInfo(url, { retry: attempt > 0 }).catch(() => {
		const wait = VERIFY_RETRY_MS[attempt];
		if (wait === undefined) return;
		setTimeout(() => {
			// その間にほかで聞き直して分かっていれば、それでよい
			if (payStates.get(url)?.status === 'error') verifyPayInfo(url, attempt + 1);
		}, wait);
	});
}

// ---- 投稿へのザップ（▽ の一覧で、開いたときだけ取る） ----

/** キー（reactionKey）-> そのイベントへのザップの受領書 */
export const zapReceipts = new SvelteMap<string, NostrEvent[]>();
const zapsRequested = new Set<string>();
/** 受領書を取り終えたキー（検証は別。取っている間は「読み込み中…」を出す） */
export const zapsLoaded = new SvelteSet<string>();

/** ▽ を開いたときに受領書を取る（届いた分から出す。打ち切ったら次に開いたときに取り直す） */
export async function loadZaps(event: NostrEvent) {
	const key = reactionKey(event);
	if (zapsRequested.has(key)) return;
	zapsRequested.add(key);
	zapsLoaded.delete(key);
	const filters: { kinds: number[]; '#e'?: string[]; '#a'?: string[] }[] = [
		{ kinds: [9735], '#e': [event.id] }
	];
	if (isAddressable(event)) filters.push({ kinds: [9735], '#a': [key] });
	const { timedOut, unanswered } = await streamEventsWithStats(filters, (batch) => mergeEvents(zapReceipts, key, batch), {
		timeout: SUMMARY_TIMEOUT
	});
	if (!zapReceipts.has(key)) zapReceipts.set(key, []);
	zapsLoaded.add(key);
	if (timedOut || unanswered.length > 0) zapsRequested.delete(key);
}

// ---- ザップを送る ----

/** 受け取り手のプロフィール（kind:0）。手元に無ければ取りに行く */
async function ensureProfile(pubkey: string, relay?: string) {
	const cached = profiles.get(pubkey);
	if (cached) return cached;
	const event = await fetchLatest(
		{ kinds: [0], authors: [pubkey] },
		{ relays: [...settings.indexRelays, ...(relay ? [relay] : [])], withDefault: true, timeout: 6000 }
	);
	if (event) putProfileEvent(event);
	return profiles.get(pubkey);
}

/** 受け取り手の読み込みリレー（NIP-65）。受領書はそこにも届くようにする */
async function readRelaysOf(pubkey: string): Promise<string[]> {
	const event = await fetchLatest(
		{ kinds: [10002], authors: [pubkey] },
		{ relays: settings.indexRelays, withDefault: true, timeout: 4000 }
	);
	return parseRelayList(event)
		.filter((r) => r.read)
		.map((r) => r.url);
}

export interface ZapPlan {
	recipient: string;
	target?: NostrEvent;
	pay: PayInfo;
	/** 受け取り手の lnurl（bech32） */
	lnurl: string;
	/** 受領書を届けてもらうリレー（自分の読み込みリレー＋相手の読み込みリレー） */
	relays: string[];
}

/** ザップの画面を開いたときの準備：受け取り手の LNURL-pay と、受領書を届けてもらうリレー */
export async function prepareZap(recipient: string, target?: NostrEvent, relay?: string): Promise<ZapPlan> {
	const profile = await ensureProfile(recipient, relay);
	const url = payUrlOf(profile);
	if (!url) throw new Error(t.errors.noLightningAddress);
	const [pay, theirs] = await Promise.all([fetchPayInfo(url, { retry: true }), readRelaysOf(recipient).catch(() => [])]);
	const wss = (rs: string[]) => rs.filter((r) => /^wss:\/\//i.test(r));
	const relays = [...new Set([...wss(readRelays()).slice(0, 5), ...wss(theirs).slice(0, 4)])];
	if (relays.length === 0) relays.push(...wss(settings.fallbackRelays).slice(0, 4));
	return { recipient, target, pay, lnurl: encodeLnurl(url), relays };
}

/**
 * 請求書（bolt11）をもらう。ザップに対応していればザップリクエスト（kind:9734）を署名して付ける
 * （リレーには送らない。NIP-57 Appendix A・B）。
 * 請求書の金額が指定した額と違えば、払わずに止める（LUD-06 の手順7）
 */
export async function requestInvoice(
	plan: ZapPlan,
	msats: number,
	comment: string
): Promise<{ invoice: string; request?: NostrEvent }> {
	const { pay } = plan;
	if (!Number.isInteger(msats) || msats < pay.minSendable || msats > pay.maxSendable) {
		throw new Error(t.errors.amountOutOfRange);
	}
	let url: string;
	let request: NostrEvent | undefined;
	if (pay.allowsNostr) {
		request = await signEvent(
			zapRequestParams({
				recipient: plan.recipient,
				target: plan.target,
				msats,
				comment,
				relays: plan.relays,
				lnurl: plan.lnurl
			})
		);
		url = callbackUrl(pay.callback, {
			amount: String(msats),
			nostr: JSON.stringify(request),
			lnurl: plan.lnurl
		});
	} else {
		url = callbackUrl(pay.callback, {
			amount: String(msats),
			...(comment && pay.commentAllowed > 0 ? { comment: comment.slice(0, pay.commentAllowed) } : {})
		});
	}
	const json = (await fetchJson(url, 15_000)) as { pr?: unknown };
	const invoice = typeof json?.pr === 'string' ? json.pr.trim() : '';
	if (!invoice) throw new Error(t.errors.noLnCode);
	if (bolt11Msats(invoice) !== msats) {
		throw new Error(t.errors.lnCodeAmountMismatch);
	}
	return { invoice, request };
}

/** 自分が払った請求書の受領書（kind:9735）が届いたら知らせる。戻り値で購読をやめる */
export function watchZapReceipt(plan: ZapPlan, invoice: string, onReceipt: (event: NostrEvent) => void): () => void {
	const since = Math.floor(Date.now() / 1000) - 120;
	const target = invoice.toLowerCase();
	const sub = subscribe(
		{ kinds: [9735], '#p': [plan.recipient], since },
		(event) => {
			const bolt11 = event.tags.find((t) => t[0] === 'bolt11')?.[1]?.toLowerCase();
			if (bolt11 !== target || !isValidZapReceipt(event, plan.pay.nostrPubkey)) return;
			const key = plan.target ? reactionKey(plan.target) : undefined;
			if (key && zapReceipts.has(key)) mergeEvents(zapReceipts, key, [event]);
			onReceipt(event);
		},
		{ relays: plan.relays, withDefault: true }
	);
	return () => sub.close();
}

export function hasWebLN(): boolean {
	return typeof window !== 'undefined' && !!window.webln;
}

/** WebLN（Alby などの拡張機能）で払う */
export async function payWithWebLN(invoice: string): Promise<void> {
	const webln = window.webln;
	if (!webln) throw new Error(t.errors.noWebLN);
	await webln.enable();
	await webln.sendPayment(invoice);
}
