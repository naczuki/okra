import { getToken } from 'nostr-tools/nip98';
import { signEvent } from './client';
import type { NostrEvent } from './types';
import { isHttpUrl, type UploadServer } from './uploadServers';
import { t } from '../i18n';

export { DEFAULT_UPLOAD_SERVER, isHttpUrl, NIP96_PRESETS, type UploadProtocol, type UploadServer } from './uploadServers';

/**
 * 画像・動画のアップロード（投稿画面と、絵文字メーカー）。
 * 前は eHagaki（Full）がアップロードしていたが、Host-owned Composer Lite にしたので okra が送る。
 * 方式は NIP-96（NIP-98 の認証）と Blossom（BUD-02・BUD-11 の認証）。どちらも eHagaki と同じ作り方にする
 */
export interface UploadResult {
	url: string;
	/** imeta に入れる値（下の IMETA_KEYS の項目だけ） */
	imeta: Record<string, string>;
}

/** アップロード先の応答から imeta に入れる項目（前に使っていた eHagaki Lite が受け付けていたものと同じ） */
const IMETA_KEYS = ['alt', 'blurhash', 'dim', 'm', 'ox', 'size', 'x'] as const;

function pickImeta(values: Record<string, string | undefined>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const key of IMETA_KEYS) {
		const v = values[key];
		if (typeof v === 'string' && v) out[key] = v;
	}
	return out;
}

/** NIP-94 のタグの配列を「名前 → 最初の値」にする */
function tagMap(tags: unknown): Record<string, string> {
	const out: Record<string, string> = {};
	if (!Array.isArray(tags)) return out;
	for (const t of tags) {
		if (!Array.isArray(t) || typeof t[0] !== 'string' || typeof t[1] !== 'string') continue;
		if (!(t[0] in out)) out[t[0]] = t[1];
	}
	return out;
}

/** NIP-96 のアップロードの応答（JSON）から URL と imeta を取り出す。URL が無ければ undefined */
export function parseNip96Response(json: unknown): UploadResult | undefined {
	if (!json || typeof json !== 'object') return undefined;
	const tags = tagMap((json as { nip94_event?: { tags?: unknown } }).nip94_event?.tags);
	if (!tags.url || !isHttpUrl(tags.url)) return undefined;
	return { url: tags.url, imeta: pickImeta(tags) };
}

/** Blossom の Blob Descriptor（BUD-02）から URL と imeta を取り出す。URL が無ければ undefined */
export function parseBlobDescriptor(json: unknown, fallbackType: string): UploadResult | undefined {
	if (!json || typeof json !== 'object') return undefined;
	const d = json as { url?: unknown; sha256?: unknown; size?: unknown; type?: unknown; nip94?: unknown };
	if (typeof d.url !== 'string' || !isHttpUrl(d.url)) return undefined;
	const nip94 = tagMap(d.nip94);
	return {
		url: d.url,
		imeta: pickImeta({
			...nip94,
			m: typeof d.type === 'string' && d.type ? d.type : nip94.m || fallbackType || undefined,
			x: typeof d.sha256 === 'string' ? d.sha256 : nip94.x,
			size: typeof d.size === 'number' ? String(d.size) : nip94.size
		})
	};
}

function base64(bytes: Uint8Array): string {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

/**
 * Blossom の Authorization ヘッダー。BUD-11 のとおり Base64url（パディングなし）。
 * blossom.primal.net だけはふつうの Base64 にする（eHagaki と同じ。そうしないと受け付けないため）
 */
export function blossomAuthorization(event: NostrEvent, serverUrl: string): string {
	const b64 = base64(new TextEncoder().encode(JSON.stringify(event)));
	let origin = '';
	try {
		origin = new URL(serverUrl).origin;
	} catch {
		// URL は呼ぶ前に確かめている
	}
	if (origin === 'https://blossom.primal.net') return `Nostr ${b64}`;
	return `Nostr ${b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export async function sha256Hex(file: Blob): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 失敗したときの説明（X-Reason や JSON の message は表示にだけ使う） */
async function failure(res: Response): Promise<Error> {
	let reason = res.headers.get('X-Reason') ?? '';
	if (!reason) {
		try {
			const json = (await res.clone().json()) as { message?: unknown };
			if (typeof json?.message === 'string') reason = json.message;
		} catch {
			// JSON でなければ状態コードだけ出す
		}
	}
	return new Error(t.composer.errorUploadRejected(res.status, reason));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener(
			'abort',
			() => {
				clearTimeout(timer);
				reject(signal.reason);
			},
			{ once: true }
		);
	});
}

/** /.well-known/nostr/nip96.json の内容から送り先（api_url）を決める。delegated_to_url なら、その先を読む URL を返す */
export function nip96Discovery(json: unknown): { apiUrl?: string; delegatedTo?: string } {
	if (!json || typeof json !== 'object') return {};
	const j = json as { api_url?: unknown; delegated_to_url?: unknown };
	if (typeof j.api_url === 'string' && j.api_url && isHttpUrl(j.api_url)) return { apiUrl: j.api_url };
	if (typeof j.delegated_to_url === 'string' && isHttpUrl(j.delegated_to_url)) return { delegatedTo: j.delegated_to_url };
	return {};
}

const apiUrlCache = new Map<string, string>();

/**
 * NIP-96 の送り先。設定の URL のサーバーの /.well-known/nostr/nip96.json を読み、api_url に送る（NIP-96 の手順）。
 * 例：share.yabu.me は api_url が https://yabu.me/api/v2/media（eHagaki もそこに送っていた）。
 * delegated_to_url は1回だけたどる。読めなければ設定の URL にそのまま送る
 */
export async function resolveNip96ApiUrl(configured: string, signal?: AbortSignal): Promise<string> {
	const cached = apiUrlCache.get(configured);
	if (cached) return cached;
	let base = new URL(configured).origin;
	for (let hop = 0; hop < 2; hop++) {
		let info: { apiUrl?: string; delegatedTo?: string } = {};
		try {
			const res = await fetch(`${base}/.well-known/nostr/nip96.json`, {
				signal,
				credentials: 'omit',
				referrerPolicy: 'no-referrer'
			});
			if (res.ok) info = nip96Discovery(await res.json());
		} catch (e) {
			if (signal?.aborted) throw e;
		}
		if (info.apiUrl) {
			apiUrlCache.set(configured, info.apiUrl);
			return info.apiUrl;
		}
		if (!info.delegatedTo) break;
		base = new URL(info.delegatedTo).origin;
	}
	return configured;
}

/**
 * NIP-98 の認証イベントを1回ごとに違う ID にするための値。
 * u・method・時刻（秒）だけだと、複数枚を同時に送ったとき全部同じ ID になり、使い回しを断るサーバー
 * （share.yabu.me・nostrcheck.me）では1枚以外が 401「Auth event already used」になる（2026-12-28 に確認）。
 * ファイルのハッシュの payload は、NIP-96（base64）と NIP-98（hex）で書き方が違い、同じファイルを2枚送ると
 * また同じ ID になるので使わない
 */
function randomNonce(): string {
	return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function uploadNip96(file: File, configuredUrl: string, signal?: AbortSignal): Promise<UploadResult> {
	const apiUrl = await resolveNip96ApiUrl(configuredUrl, signal);
	// NIP-98 の u タグは、実際に送る URL と同じにする
	const auth = await getToken(apiUrl, 'POST', (t) => signEvent({ ...t, tags: [...t.tags, ['nonce', randomNonce()]] }) as never, true);
	const form = new FormData();
	form.append('file', file);
	form.append('size', String(file.size));
	if (file.type) form.append('content_type', file.type);
	// 縮めるのは okra が済ませているので、サーバーには作り直さずそのまま置いてもらう（NIP-96 の no_transform）。
	// 付けないと share.yabu.me は動画を縦横比に関係なく 640x480 に作り直し、正方形や縦長の動画が引き伸ばされる。
	// eHagaki も既定で no_transform に "true" を送っている（Lokuyow/ehagaki の 2026-11-27 のソースの
	// Nip96UploadAdapter.ts の buildNip96FormData と fileUtils.ts の prepareMetadataList で確認）
	form.append('no_transform', 'true');
	const res = await fetch(apiUrl, {
		method: 'POST',
		headers: { Authorization: auth },
		body: form,
		signal,
		credentials: 'omit',
		referrerPolicy: 'no-referrer'
	});
	if (!res.ok) throw await failure(res);
	const json = (await res.json().catch(() => null)) as { status?: unknown; message?: unknown; processing_url?: unknown };
	if (json?.status === 'error') {
		throw new Error(t.composer.errorUploadFailed(typeof json.message === 'string' ? json.message : undefined));
	}
	const done = parseNip96Response(json);
	if (done) return done;
	// NIP-96 の Delayed Processing。URL が後から分かるサーバーは、processing_url を見て待つ（2分まで）
	if (typeof json?.processing_url === 'string' && isHttpUrl(json.processing_url)) {
		const started = Date.now();
		while (Date.now() - started < 120_000) {
			await sleep(2000, signal);
			const poll = await fetch(json.processing_url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
			if (poll.status === 404) continue;
			if (!poll.ok) throw await failure(poll);
			const body = (await poll.json().catch(() => null)) as { status?: unknown; message?: unknown };
			if (body?.status === 'error') {
				throw new Error(t.composer.errorUploadProcessing(typeof body.message === 'string' ? body.message : undefined));
			}
			const result = parseNip96Response(body);
			if (result) return result;
		}
		throw new Error(t.composer.errorUploadProcessingTimeout);
	}
	throw new Error(t.composer.errorUploadNoUrl);
}

async function uploadBlossom(file: File, serverUrl: string, signal?: AbortSignal): Promise<UploadResult> {
	const base = serverUrl.replace(/\/+$/, '');
	const sha256 = await sha256Hex(file);
	const now = Math.floor(Date.now() / 1000);
	const auth = await signEvent({
		kind: 24242,
		content: 'Upload Blob',
		tags: [
			['t', 'upload'],
			['x', sha256],
			['expiration', String(now + 300)]
		],
		created_at: now
	});
	const res = await fetch(`${base}/upload`, {
		method: 'PUT',
		headers: {
			Authorization: blossomAuthorization(auth, base),
			'Content-Type': file.type || 'application/octet-stream'
		},
		body: file,
		signal,
		credentials: 'omit',
		referrerPolicy: 'no-referrer'
	});
	if (!res.ok) throw await failure(res);
	const result = parseBlobDescriptor(await res.json().catch(() => null), file.type);
	if (!result) throw new Error(t.composer.errorUploadNoUrl);
	// BUD-02：サーバーはファイルを変えてはいけないので、ハッシュが違えば受け取った内容が違う
	if (result.imeta.x && result.imeta.x !== sha256) throw new Error(t.composer.errorUploadMismatch);
	return result;
}

/** ファイルを1つアップロードする */
export async function uploadFile(
	file: File,
	server: UploadServer,
	opts: { signal?: AbortSignal } = {}
): Promise<UploadResult> {
	if (!isHttpUrl(server.url)) throw new Error(t.composer.errorUploadBadServer);
	return server.protocol === 'blossom'
		? uploadBlossom(file, server.url, opts.signal)
		: uploadNip96(file, server.url, opts.signal);
}
