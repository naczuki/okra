import type { CustomEmoji, NostrEvent } from '../nostr/types';
import { neventOf } from '../nostr/nip19';
import { customEmojis, session } from '../nostr/session.svelte';
import type { ChannelInfo } from '../nostr/channels.svelte';
import { displayName, eventCache, inboxRelays, profiles, putEvent, requestProfile } from '../nostr/cache.svelte';
import { fetchEvents, publish, relayHint, withClientTag } from '../nostr/client';
import { buildPost, channelRelaysOf, type ChannelPostRef, type ComposerOutput, type PostRef } from '../nostr/post';
import { sha256Hex, uploadFile, type UploadResult } from '../nostr/upload';
import {
	composeOutput,
	usableEmojis,
	type ComposerEmoji,
	type MentionCandidate,
	type UploadedMedia
} from '../nostr/compose';
import { mutedPubkeys } from '../nostr/mutes.svelte';
import { compressImage, type ProcessedImage } from '../media/image';
import { compressVideo } from '../media/video';
import { auth } from './auth.svelte';
import { settings } from './settings.svelte';
import { errorText, toast } from './ui.svelte';

export { EHAGAKI_BASE, EHAGAKI_MODULE } from './ehagakiAssets';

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

/** 今の文脈（返信先・引用元・チャンネル）。okra の投稿画面が表示と投稿の組み立てに使う */
class ComposerTarget {
	reply = $state.raw<NostrEvent | null>(null);
	quotes = $state.raw<NostrEvent[]>([]);
	channel = $state.raw<ChannelInfo | null>(null);

	setAll(next: { reply: NostrEvent | null; quotes: NostrEvent[]; channel: ChannelInfo | null }) {
		this.reply = next.reply;
		this.quotes = next.quotes;
		this.channel = next.channel;
	}
}

export const target = new ComposerTarget();

/** 添付した画像・動画（okra の投稿画面）。選んだらすぐ縮めてアップロードする */
export interface Attachment {
	id: number;
	name: string;
	kind: 'image' | 'video';
	/** 選んだファイルの表示用（Object URL） */
	preview: string;
	status: 'processing' | 'uploading' | 'done' | 'error';
	/** 縮めている途中の進み具合（0〜1。動画だけ） */
	progress?: number;
	error?: string;
	/** アップロードが済んだら、imeta に入れる値 */
	media?: UploadedMedia;
}

/** okra の投稿画面の入力。閉じても残し、投稿できたら消す（eHagaki も閉じても入力が残っていた） */
export const draft = $state({
	text: '',
	contentWarning: false,
	contentWarningReason: '',
	media: [] as Attachment[],
	/** 候補・ピッカーから入れたカスタム絵文字（本文に書いた名前 → 絵文字） */
	emojis: {} as Record<string, ComposerEmoji>,
	/** 候補から入れたメンション（本文に書いた名前 → 公開鍵）。送るときに nostr:npub… にする */
	mentions: {} as Record<string, string>,
	sending: false,
	/** 入力欄にフォーカスを移す合図（開くたびに増やす） */
	focusRequest: 0
});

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

async function apply(
	context: ComposerContext,
	label: string,
	next: { reply: NostrEvent | null; quotes: NostrEvent[]; channel: ChannelInfo | null }
) {
	target.setAll(next);
	composer.open = true;
	composer.label = label;
	if (settings.newComposer) {
		// okra の投稿画面（eHagaki を読み込まない）。入力欄にフォーカスを移す
		draft.focusRequest++;
		return;
	}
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
		channel ? `#${channel.name} に投稿` : '',
		{ reply: null, quotes: [], channel: channel ?? null }
	);
}

export function openReply(event: NostrEvent, channel?: ChannelInfo) {
	void apply(
		{
			reply: neventOf(event),
			quotes: null,
			channel: channel ? channelContext(channel) : null,
			...preload([event])
		},
		`${displayName(event.pubkey)} へのリプライ`,
		{ reply: event, quotes: [], channel: channel ?? null }
	);
}

export function openQuote(event: NostrEvent) {
	void apply(
		{ reply: null, quotes: [neventOf(event)], channel: null, ...preload([event]) },
		`${displayName(event.pubkey)} の投稿を引用`,
		{ reply: null, quotes: [event], channel: null }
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
	// 届いたらほかのリレーの返事は待たない（ID が同じなら中身も同じ）
	const found = await fetchEvents(
		{ ids: [reply.eventId] },
		{ relays, withDefault: true, timeout: 6000, done: (got) => got.has(reply.eventId) }
	);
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

// ---- okra の投稿画面（eHagaki の代わり。設定の「新しい投稿画面」で切り替える） ----

const attachmentControllers = new Map<number, AbortController>();
let attachmentSeq = 0;

function postRefOf(event: NostrEvent): PostRef {
	contextEvents.set(event.id, event);
	const hint = relayHint(event.id);
	return { eventId: event.id, relayHints: hint ? [hint] : [], authorPubkey: event.pubkey };
}

/** チャンネルの参照（eHagaki に渡していたものと同じ：kind:40 の ID・そのヒント・チャンネルのリレー） */
function channelRefOf(channel: ChannelInfo): ChannelPostRef {
	const hint = relayHint(channel.createEvent.id);
	return {
		eventId: channel.createEvent.id,
		relayHints: hint ? [hint] : [],
		channelRelays: channel.relays.filter((r) => r.startsWith('wss://'))
	};
}

function updateAttachment(id: number, patch: Partial<Attachment>) {
	const a = draft.media.find((m) => m.id === id);
	if (a) Object.assign(a, patch);
}

/** 縮めて、設定のアップロード先に送る。imeta の値は eHagaki と同じく、アップロード先の応答を優先して足りない分を補う */
async function processAttachment(id: number, file: File, signal: AbortSignal) {
	try {
		// ox は縮める前のファイルの SHA-256（NIP-94）
		const ox = await sha256Hex(file).catch(() => undefined);
		// 動画は大きさ（dim）を入れない（eHagaki も画像だけ入れていた）
		const processed: ProcessedImage = file.type.startsWith('video/')
			? {
					file: await compressVideo(file, settings.videoQuality, {
						signal,
						onProgress: (progress) => updateAttachment(id, { progress })
					})
				}
			: await compressImage(file, settings.imageQuality, signal);
		if (signal.aborted) return;
		updateAttachment(id, { status: 'uploading' });
		const result = await uploadFile(processed.file, settings.uploadServer, { signal });
		if (signal.aborted) return;
		const r = result.imeta;
		updateAttachment(id, {
			status: 'done',
			media: {
				url: result.url,
				m: r.m || processed.file.type,
				x: r.x,
				ox: r.ox || ox,
				size: r.size || String(processed.file.size),
				dim: r.dim || (processed.width && processed.height ? `${processed.width}x${processed.height}` : undefined),
				blurhash: r.blurhash,
				alt: r.alt
			}
		});
	} catch (e) {
		if (signal.aborted) return;
		updateAttachment(id, { status: 'error', error: errorText(e) });
		toast(`アップロードに失敗しました：${errorText(e)}`, true);
	} finally {
		attachmentControllers.delete(id);
	}
}

/** 画像・動画を添付する */
export function addFiles(files: Iterable<File>) {
	for (const file of files) {
		const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : null;
		if (!kind) {
			toast(`画像か動画を選んでください（${file.name}）`, true);
			continue;
		}
		const id = ++attachmentSeq;
		const controller = new AbortController();
		attachmentControllers.set(id, controller);
		draft.media.push({ id, name: file.name, kind, preview: URL.createObjectURL(file), status: 'processing' });
		void processAttachment(id, file, controller.signal);
	}
}

/** 添付をやめる（縮めている・アップロードしている途中なら止める） */
export function removeAttachment(id: number) {
	attachmentControllers.get(id)?.abort();
	attachmentControllers.delete(id);
	const i = draft.media.findIndex((m) => m.id === id);
	if (i < 0) return;
	URL.revokeObjectURL(draft.media[i].preview);
	draft.media.splice(i, 1);
}

export function removeQuote(id: string) {
	target.quotes = target.quotes.filter((q) => q.id !== id);
}

/** 入力を消す（投稿できたとき・ログアウトしたとき） */
export function resetDraft() {
	for (const a of [...draft.media]) removeAttachment(a.id);
	draft.text = '';
	draft.contentWarning = false;
	draft.contentWarningReason = '';
	draft.emojis = {};
	draft.mentions = {};
}

/** 投稿に使えるカスタム絵文字（自分の絵文字リストと、そこから参照している絵文字セット） */
export function composerEmojis(): ComposerEmoji[] {
	return usableEmojis(customEmojis());
}

/** 投稿ボタン。組み立て・署名・送信は eHagaki のときと同じ submitComposerPost */
export async function submitDraft(): Promise<void> {
	if (draft.sending) return;
	if (draft.media.some((m) => m.status !== 'done' || !m.media)) {
		toast('アップロードが終わっていない画像があります', true);
		return;
	}
	draft.sending = true;
	try {
		const output = composeOutput({
			text: draft.text,
			media: draft.media.map((m) => m.media!),
			contentWarning: { enabled: draft.contentWarning, reason: draft.contentWarningReason },
			emojis: draft.emojis,
			mentions: draft.mentions,
			catalog: composerEmojis(),
			context: {
				reply: target.reply ? postRefOf(target.reply) : null,
				quotes: target.quotes.map(postRefOf),
				channel: target.channel ? channelRefOf(target.channel) : null
			}
		});
		await submitComposerPost(output, { signal: new AbortController().signal });
		toast('投稿しました');
		resetDraft();
		// eHagaki のときと同じく、返信先・引用は外す（チャンネルはそのまま）
		target.reply = null;
		target.quotes = [];
		closeComposer();
	} catch {
		// 失敗は submitComposerPost が理由つきで知らせる。入力はそのまま残す
	} finally {
		draft.sending = false;
	}
}

// ---- メンションの候補 ----

let followProfilesRequested = false;

/** フォローしている人のプロフィールを取りに行く（名前で探せるように。メンションの候補を初めて出すときに一度だけ） */
export function requestFollowProfiles() {
	if (followProfilesRequested) return;
	followProfilesRequested = true;
	for (const pk of session.follows) requestProfile(pk);
}

/**
 * メンションの候補にする人。リプライ先の作者と、そのリプライに出てくる人・引用元の作者を先に（rank 0）、
 * 次にフォローしている人（rank 1）、ほかに手元にプロフィールがある人（rank 2）。自分とミュートしている人は除く
 */
export function mentionCandidates(): MentionCandidate[] {
	const out: MentionCandidate[] = [];
	const seen = new Set<string>();
	const push = (pubkey: string, rank: number) => {
		if (!pubkey || seen.has(pubkey) || pubkey === auth.pubkey || mutedPubkeys.has(pubkey)) return;
		seen.add(pubkey);
		const p = profiles.get(pubkey);
		out.push({ pubkey, displayName: p?.display_name ?? '', name: p?.name ?? '', nip05: p?.nip05 ?? '', rank });
	};
	if (target.reply) {
		push(target.reply.pubkey, 0);
		for (const t of target.reply.tags) if (t[0] === 'p' && /^[0-9a-f]{64}$/.test(t[1] ?? '')) push(t[1], 0);
	}
	for (const q of target.quotes) push(q.pubkey, 0);
	for (const pk of session.follows) push(pk, 1);
	for (const pk of profiles.keys()) push(pk, 2);
	return out;
}
