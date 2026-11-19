import type { NostrEvent } from '../nostr/types';
import { neventOf } from '../nostr/nip19';
import type { ChannelInfo } from '../nostr/channels.svelte';
import { displayName, profiles } from '../nostr/cache.svelte';

/** eHagaki Full Web Component の配信元（GitHub Pages の公開配布物） */
export const EHAGAKI_BASE = 'https://lokuyow.github.io/ehagaki/web-component/';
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

export interface UploadResult {
	url: string;
	mimeType?: string;
	dim?: string;
	sha256?: string;
	blurhash?: string;
}

/** 使う範囲だけの型（WEB_COMPONENT.md の公開API） */
export interface EHagakiComposerElement extends HTMLElement {
	assetBase: string;
	autoLogin: boolean;
	whenReady(): Promise<void>;
	setSettings(settings: Record<string, unknown>): Promise<readonly string[]>;
	setContext(context: ComposerContext): Promise<void>;
	focusEditor(): Promise<void>;
	uploadFile?: (file: File, options?: { signal?: AbortSignal }) => Promise<UploadResult>;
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

function preload(events: NostrEvent[]): Pick<ComposerContext, 'preloadedEvents' | 'preloadedProfiles'> {
	const preloadedEvents: Record<string, NostrEvent> = {};
	const preloadedProfiles: Record<string, { displayName: string | null; picture: string | null }> = {};
	for (const e of events) {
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
