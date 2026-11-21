import type { CustomEmoji, NostrEvent } from '../nostr/types';
import { neventOf } from '../nostr/nip19';
import type { ChannelInfo } from '../nostr/channels.svelte';
import { displayName, eventCache, inboxRelays, profiles, putEvent } from '../nostr/cache.svelte';
import { fetchEvents, publish, withClientTag } from '../nostr/client';
import { buildPost, channelRelaysOf, type ComposerOutput } from '../nostr/post';
import { uploadFile, type UploadResult } from '../nostr/upload';
import { auth } from './auth.svelte';
import { settings } from './settings.svelte';
import { errorText, toast } from './ui.svelte';

/**
 * eHagaki Host-owned Composer Lite の配信元（GitHub Pages の公開配布物）。
 * 入力欄・カスタム絵文字の入力・画像と動画の圧縮は eHagaki、投稿の組み立て・署名・送信とアップロードは okra
 * （2026-11-21 に Full から替えた。投稿に client タグ「okra」を付けるため）
 */
export const EHAGAKI_BASE = 'https://lokuyow.github.io/ehagaki/web-component/host-owned/';
export const EHAGAKI_MODULE = `${EHAGAKI_BASE}ehagaki-composer.js`;

interface ChannelContext {
	reference: string;
	relays?: string[];
	name?: string | null;
	about?: string | null;
	picture?: string | null;
}

interface ComposerContext {
	content?: string | null;
	reply?: string | null;
	quotes?: string[] | null;
	channel?: ChannelContext | null;
	preloadedEvents?: Record<string, NostrEvent>;
	preloadedProfiles?: Record<string, { displayName: string | null; picture: string | null }>;
}

/** eHagaki が圧縮したファイルと一緒に渡す情報 */
export interface UploadMetadata {
	originalName: string;
	originalSize: number;
	originalType: string;
	processedName: string;
	processedSize: number;
	processedType: string;
	ox?: string;
	width?: number;
	height?: number;
	blurhash?: string;
}

export interface HostOwnedConfig {
	submit(output: ComposerOutput, opts: { signal: AbortSignal; shortcutId?: string }): Promise<{ eventId: string } | void>;
	uploadMedia?(file: File, metadata: UploadMetadata, opts: { signal: AbortSignal }): Promise<UploadResult>;
	contentWarningEnabled?: boolean;
	hashtagPinEnabled?: boolean;
}

/** setCustomEmojis に渡す絵文字（setAddress は絵文字セットのアドレス＝emoji タグの4つ目） */
interface CatalogEmoji {
	shortcode: string;
	url: string;
	setAddress?: string;
}

/** 使う範囲だけの型（WEB_COMPONENT.md の公開API。Host-owned Composer Lite） */
export interface EHagakiComposerElement extends HTMLElement {
	assetBase: string;
	configureHostOwned(config: HostOwnedConfig): void;
	setCustomEmojis(catalog: CatalogEmoji[]): Promise<void>;
	whenReady(): Promise<void>;
	setSettings(settings: Record<string, unknown>): Promise<readonly string[]>;
	setContext(context: ComposerContext): Promise<void>;
	focusEditor(): Promise<void>;
}

export const composer = $state({
	open: false,
	/** eHagaki を読み込む（初期表示を軽くするため、使うときか少し後まで読み込まない） */
	wanted: false,
	ready: false,
	error: '',
	/** 今の文脈の説明（「〇〇へのリプライ」など） */
	label: ''
});

let element: EHagakiComposerElement | null = null;

export function setComposerElement(el: EHagakiComposerElement | null) {
	element = el;
	if (!el) composer.ready = false;
}

export function getComposerElement() {
	return composer.ready ? element : null;
}

/** eHagaki の準備ができるまで待つ（画像アップロードなど、投稿画面を開かずに使うとき） */
export function ensureComposer(timeoutMs = 30_000): Promise<EHagakiComposerElement> {
	composer.wanted = true;
	return new Promise((resolve, reject) => {
		const started = Date.now();
		const check = () => {
			const el = getComposerElement();
			if (el) return resolve(el);
			if (composer.error) return reject(new Error(composer.error));
			if (Date.now() - started > timeoutMs) {
				return reject(new Error('投稿画面（eHagaki）の準備が終わりませんでした'));
			}
			setTimeout(check, 200);
		};
		check();
	});
}

/** 手が空いたときに先に読み込んでおく */
export function prefetchComposer(delayMs = 6000) {
	setTimeout(() => {
		const go = () => (composer.wanted = true);
		if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 5000 });
		else go();
	}, delayMs);
}

/** 返信先・引用元として渡した投稿（投稿を組み立てるときに返信先の kind・スレッドを見るため） */
const contextEvents = new Map<string, NostrEvent>();

function preload(events: NostrEvent[]): Pick<ComposerContext, 'preloadedEvents' | 'preloadedProfiles'> {
	const preloadedEvents: Record<string, NostrEvent> = {};
	const preloadedProfiles: Record<string, { displayName: string | null; picture: string | null }> = {};
	for (const e of events) {
		contextEvents.set(e.id, e);
		preloadedEvents[e.id] = e;
		const p = profiles.get(e.pubkey);
		preloadedProfiles[e.pubkey] = { displayName: displayName(e.pubkey), picture: p?.picture ?? null };
	}
	return { preloadedEvents, preloadedProfiles };
}

function channelContext(channel: ChannelInfo): ChannelContext {
	return {
		reference: neventOf(channel.createEvent),
		relays: channel.relays.filter((r) => r.startsWith('wss://')),
		name: channel.name || null,
		about: channel.about || null,
		picture: channel.picture ?? null
	};
}

async function apply(context: ComposerContext, label: string) {
	composer.open = true;
	composer.label = label;
	if (!composer.ready) {
		try {
			await ensureComposer();
		} catch (e) {
			composer.error = e instanceof Error ? e.message : String(e);
			return;
		}
	}
	if (!element) return;
	try {
		await element.setContext(context);
		await element.focusEditor();
	} catch (e) {
		composer.error = e instanceof Error ? e.message : String(e);
	}
}

/** 新規投稿（チャンネルのタブからならそのチャンネルへ） */
export function openNewPost(channel?: ChannelInfo) {
	void apply(
		{ reply: null, quotes: null, channel: channel ? channelContext(channel) : null },
		channel ? `#${channel.name} に投稿` : ''
	);
}

export function openReply(target: NostrEvent, channel?: ChannelInfo) {
	void apply(
		{
			reply: neventOf(target),
			quotes: null,
			channel: channel ? channelContext(channel) : null,
			...preload([target])
		},
		`${displayName(target.pubkey)} へのリプライ`
	);
}

export function openQuote(target: NostrEvent) {
	void apply(
		{ reply: null, quotes: [neventOf(target)], channel: null, ...preload([target]) },
		`${displayName(target.pubkey)} の投稿を引用`
	);
}

export function closeComposer() {
	composer.open = false;
}

// ---- Host-owned Composer Lite の handler（投稿・アップロード） ----

/** 返信先の投稿：渡したもの、手元にあるもの、無ければリレーに聞く */
async function replyTargetOf(output: ComposerOutput): Promise<NostrEvent | undefined> {
	const reply = output.context.reply;
	if (!reply) return undefined;
	const known = contextEvents.get(reply.eventId) ?? eventCache.get(reply.eventId);
	if (known) return known;
	const relays = reply.relayHints.filter((r) => r.startsWith('wss://'));
	const found = await fetchEvents({ ids: [reply.eventId] }, { relays, withDefault: true, timeout: 6000 });
	return found.find((e) => e.id === reply.eventId);
}

/**
 * 投稿ボタンが押されたとき（eHagaki の submit）。kind・参照のタグを決めて client タグを足し、署名して送る。
 * 送り先は自分の書き込みリレーに、チャンネルのリレーと、宛先（p タグ）の人の読み込みリレーを足す（eHagaki と同じ）
 */
export async function submitComposerPost(
	output: ComposerOutput,
	{ signal }: { signal: AbortSignal }
): Promise<{ eventId: string }> {
	try {
		const params = buildPost(output, { replyTarget: await replyTargetOf(output) });
		params.tags = withClientTag(params.tags);
		const recipients = params.tags.filter((t) => t[0] === 'p' && t[1] && t[1] !== auth.pubkey).map((t) => t[1]);
		const relays = [...channelRelaysOf(output), ...(await inboxRelays(recipients).catch(() => []))];
		if (signal.aborted) throw signal.reason;
		const event = await publish(params, { relays });
		putEvent(event);
		return { eventId: event.id };
	} catch (e) {
		if (!signal.aborted) toast(`投稿に失敗しました：${errorText(e)}`, true);
		throw e;
	}
}

/** 画像・動画が選ばれたとき（eHagaki が圧縮したあと）。設定のアップロード先に送る */
export async function uploadComposerMedia(
	file: File,
	_metadata: UploadMetadata,
	{ signal }: { signal: AbortSignal }
): Promise<UploadResult> {
	try {
		return await uploadFile(file, settings.uploadServer, { signal });
	} catch (e) {
		if (!signal.aborted) toast(`アップロードに失敗しました：${errorText(e)}`, true);
		throw e;
	}
}

/** eHagaki の setCustomEmojis が受け付ける絵文字だけにする（1つでも不正なものがあると全体が拒否されるため） */
const LITE_SHORTCODE = /^[\p{L}\p{N}_+-]{1,64}$/u;

export function emojiCatalog(emojis: CustomEmoji[]): CatalogEmoji[] {
	const out: CatalogEmoji[] = [];
	for (const e of emojis) {
		if (!LITE_SHORTCODE.test(e.shortcode) || !/^https?:\/\//.test(e.url)) continue;
		try {
			new URL(e.url);
		} catch {
			continue;
		}
		out.push({ shortcode: e.shortcode, url: e.url, ...(e.address ? { setAddress: e.address } : {}) });
	}
	return out;
}
