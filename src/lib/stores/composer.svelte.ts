/**
 * 投稿画面（ComposerForm.svelte）の状態と、投稿の組み立て・送信・添付のアップロード。
 * 2026-11-23 までは eHagaki（Host-owned Composer Lite）を埋め込んでいた。投稿の組み立て（buildPost）と
 * 送信（submitComposerPost）はそのころからのもの
 */
import { blockIfReadOnly } from './readOnly';
import type { NostrEvent } from '../nostr/types';
import { customEmojis, session } from '../nostr/session.svelte';
import type { ChannelInfo } from '../nostr/channels.svelte';
import {
	addressCache,
	displayName,
	eventCache,
	inboxRelays,
	missingAddresses,
	missingEvents,
	profiles,
	putEvent,
	requestAddress,
	requestEvent,
	requestProfile
} from '../nostr/cache.svelte';
import { fetchEvents, publish, relayHint, withClientTag, writeRelays } from '../nostr/client';
import { pollTags, POLL_KIND } from '../nostr/poll';
import { addMyPoll } from '../nostr/polls.svelte';
import {
	buildPost,
	channelRelaysOf,
	quoteUri,
	type Address,
	type ChannelPostRef,
	type ComposerOutput,
	type PostRef
} from '../nostr/post';
import { sha256Hex, uploadFile } from '../nostr/upload';
import {
	composeOutput,
	withPinnedHashtags,
	usableEmojis,
	type ComposerEmoji,
	type MentionCandidate,
	type QuoteRef,
	type UploadedMedia,
	countLines,
	shiftPlacements,
	textLines,
	type Placement,
	type PlacedItem
} from '../nostr/compose';
import { mutedPubkeys } from '../nostr/mutes.svelte';
import { compressImage, type ProcessedImage } from '../media/image';
import { compressVideo } from '../media/video';
import { convertToMp3 } from '../media/audio';
import { confirmAction } from './confirm.svelte';
import { isAudioFile, isMp3 } from '../media/audioCore';
import { auth } from './auth.svelte';
import { hashtagState, rememberHashtags } from './hashtags.svelte';
import { settings } from './settings.svelte';
import { errorText, toast } from './ui.svelte';
import { confirmNsec } from './nsecGuard';
import { t } from '../i18n';

export const composer = $state({
	open: false,
	/** 今の文脈の説明（「〇〇へのリプライ」など） */
	label: ''
});

/**
 * 引用欄の1件。投稿の「引用」から入れたものは event を持つ。
 * 本文に貼った nevent / note から入れたものは、ID・リレーヒント・作者だけで、中身は eventCache に届くのを待つ。
 * 貼った naddr（記事・絵文字セットなど）から入れたものは address を持ち、id はアドレス（kind:公開鍵:d）。中身は addressCache に届くのを待つ
 */
export interface QuoteItem {
	readonly id: string;
	readonly relays: readonly string[];
	readonly author?: string;
	readonly event?: NostrEvent;
	readonly address?: Address;
}

/** 引用欄の投稿（手元に無ければ undefined。取りに行っている途中か、見つからなかった） */
export function quoteEvent(q: QuoteItem): NostrEvent | undefined {
	if (q.event) return q.event;
	return q.address ? addressCache.get(q.id) : eventCache.get(q.id);
}

/**
 * プロフィール（kind:0）を指す naddr の引用なら、その人の公開鍵（lumilumi の引用など。d が空）。
 * 中身はイベントでなく、その人の今のプロフィールで見せる（TL の引用カードと同じ）
 */
export function quoteProfile(q: QuoteItem): string | undefined {
	return q.address?.kind === 0 ? q.address.pubkey : undefined;
}

/** 引用欄の投稿が見つからなかった（リレーに無い） */
export function quoteMissing(q: QuoteItem): boolean {
	return !quoteEvent(q) && (q.address ? missingAddresses.has(q.id) : missingEvents.has(q.id));
}

/** 今の文脈（返信先・引用元・チャンネル）。投稿画面が表示と投稿の組み立てに使う */
class ComposerTarget {
	reply = $state.raw<NostrEvent | null>(null);
	/** 引用（並べた順に本文の末尾に nostr:nevent… を足し、q タグを付ける） */
	quotes = $state.raw<QuoteItem[]>([]);
	channel = $state.raw<ChannelInfo | null>(null);

	setAll(next: { reply: NostrEvent | null; quotes: QuoteItem[]; channel: ChannelInfo | null }) {
		this.reply = next.reply;
		this.quotes = next.quotes;
		this.channel = next.channel;
	}
}

export const target = new ComposerTarget();

/** 添付した画像・動画・音声。選んだらすぐ縮めて（音声は mp3 に直して）アップロードする */
export interface Attachment {
	id: number;
	name: string;
	kind: 'image' | 'video' | 'audio';
	/** 選んだファイルの表示用（Object URL） */
	preview: string;
	status: 'processing' | 'uploading' | 'done' | 'error';
	/** 縮めている途中の進み具合（0〜1。動画と、mp3 に直している音声だけ） */
	progress?: number;
	/** 選んだファイルの大きさ（バイト） */
	originalSize: number;
	/** 縮めたあとの大きさ（バイト。縮めなかったときは元と同じ） */
	processedSize?: number;
	error?: string;
	/** アップロードが済んだら、imeta に入れる値 */
	media?: UploadedMedia;
	/**
	 * 自分で書いた説明（imeta の alt、NIP-92）。読み上げで使われる。アップロードの前後どちらでも書ける。
	 * undefined のときは、アップロード先が返した alt があればそれを使う
	 */
	alt?: string;
}

/** 投稿画面の入力。閉じても残し、投稿できたら消す（前に使っていた eHagaki も、閉じても入力が残っていた） */
export const draft = $state({
	text: '',
	contentWarning: false,
	contentWarningReason: '',
	media: [] as Attachment[],
	/** 候補・ピッカーから入れたカスタム絵文字（本文に書いた名前 → 絵文字） */
	emojis: {} as Record<string, ComposerEmoji>,
	/** 候補から入れたメンション（本文に書いた名前 → 公開鍵）。送るときに nostr:npub… にする */
	mentions: {} as Record<string, string>,
	/** 投票（NIP-88）。付けているときは kind:1068 で送り、本文が質問になる */
	poll: null as PollInput | null,
	/**
	 * 「並べる」で本文の行のあいだに置いた画像・引用（キーは mediaKey・quoteKey）。置いていないものは今までどおり最後に付く。
	 * placementBase は、置いた場所が合っている本文（本文を書き換えたら syncPlacements でずらす）
	 */
	placements: {} as Record<string, Placement>,
	placementBase: '',
	sending: false,
	/** 入力欄にフォーカスを移す合図（開くたびに増やす） */
	focusRequest: 0
});

/** 投稿画面の投票の入力 */
export interface PollInput {
	options: string[];
	multiple: boolean;
	/** 期限（秒。0 は期限なし。POLL_DURATIONS のどれか） */
	duration: number;
}

/** 投票を付けられるか：新規の投稿だけ（リプライ・引用・チャンネルには付けない）。添付・CW とは一緒に使わない */
export function canAttachPoll(): boolean {
	return !target.reply && target.quotes.length === 0 && !target.channel && draft.media.length === 0 && !draft.contentWarning;
}

export function togglePoll() {
	if (draft.poll) {
		draft.poll = null;
		return;
	}
	if (!canAttachPoll()) return;
	draft.poll = { options: ['', ''], multiple: false, duration: 24 * 60 * 60 };
}

/** 返信先・引用元として渡した投稿（投稿を組み立てるときに返信先の kind・スレッドを見るため） */
const contextEvents = new Map<string, NostrEvent>();

/**
 * 投稿欄を別ウィンドウに出しているとき（PC だけ。src/lib/stores/composerWindow.svelte.ts）、ページの投稿欄の代わりにその窓を開く・前に出す。
 * 窓で開けたら true（ページの投稿欄は開かない）。押したボタンのクリックの中で呼ばれる（窓を開くにはクリックが要る）
 */
let windowOpener: (() => boolean) | null = null;
export function setComposerWindowOpener(f: (() => boolean) | null) {
	windowOpener = f;
}

/** 投稿欄を開く（別ウィンドウに出していればその窓、ほかはページの投稿欄）。入力欄にフォーカスを移す */
function show() {
	if (!windowOpener?.()) composer.open = true;
	draft.focusRequest++;
}

function apply(label: string, next: { reply: NostrEvent | null; quotes: QuoteItem[]; channel: ChannelInfo | null }) {
	// 見るだけでログインしているときは、書き始める前に案内する（readOnly.ts）
	if (blockIfReadOnly('post')) return;
	target.setAll(next);
	composer.label = label;
	show();
}

/** 新規投稿（チャンネルのタブからならそのチャンネルへ） */
export function openNewPost(channel?: ChannelInfo) {
	apply(channel ? t.composer.headingChannel(channel.name) : '', { reply: null, quotes: [], channel: channel ?? null });
}

/** 共有で受け取った文を書きかけの後ろに足し、画像・動画・音声を添付して、新規投稿を開く */
export function openShared(text: string, files: File[] = []) {
	if (blockIfReadOnly('post')) return;
	if (text) draft.text = draft.text.trim() ? `${draft.text.trimEnd()}\n${text}` : text;
	if (files.length > 0) void addFiles(files);
	openNewPost();
}

export function openReply(event: NostrEvent, channel?: ChannelInfo) {
	apply(t.composer.headingReply(displayName(event.pubkey)), { reply: event, quotes: [], channel: channel ?? null });
}

/**
 * 投稿を引用する。引用で書いている途中（リプライ・チャンネルでない）なら、今の引用を置き換えずに引用欄の最後に足す
 */
export function openQuote(event: NostrEvent) {
	if (blockIfReadOnly('post')) return;
	const hint = relayHint(event.id);
	const item: QuoteItem = { id: event.id, relays: hint ? [hint] : [], author: event.pubkey, event };
	if (isQuoteMode()) {
		if (!target.quotes.some((q) => q.id === event.id)) target.quotes = [...target.quotes, item];
		show();
		return;
	}
	apply('', { reply: null, quotes: [item], channel: null });
}

/** 引用だけの投稿（リプライ・チャンネルでなく、引用が1件以上） */
function isQuoteMode(): boolean {
	return !target.reply && !target.channel && target.quotes.length > 0;
}

/** 投稿画面の上の見出し。引用だけの投稿なら引用の件数・引用元から決める（外したり足したりで変わる） */
export function composerLabel(): string {
	if (!isQuoteMode()) return composer.label;
	if (target.quotes.length > 1) return t.composer.headingQuotes(target.quotes.length);
	const event = quoteEvent(target.quotes[0]);
	const author = event?.pubkey ?? target.quotes[0].author;
	if (!author) return t.composer.headingQuoteNoName;
	const name = displayName(author);
	// リアクション・リポストそのものの引用は、何を引用しているか見出しでも分かるようにする
	if (event?.kind === 7) return t.composer.headingQuoteReaction(name);
	if (event?.kind === 6 || event?.kind === 16) return t.composer.headingQuoteRepost(name);
	return t.composer.headingQuote(name);
}

/** 本文に貼った投稿の ID を引用欄の最後に足し、中身を取りに行く（もう引用欄にあるものは足さない） */
export function addQuoteRefs(refs: readonly QuoteRef[]) {
	const next = [...target.quotes];
	for (const ref of refs) {
		if (next.some((q) => q.id === ref.id)) continue;
		next.push({ id: ref.id, relays: ref.relays, author: ref.author, ...(ref.address ? { address: ref.address } : {}) });
		const a = ref.address;
		// プロフィールの naddr は、その人の今のプロフィールで見せる（イベントは取りに行かない）
		if (a && a.kind !== 0) requestAddress(a.kind, a.pubkey, a.identifier, [...ref.relays]);
		else if (!a) requestEvent(ref.id, [...ref.relays], ref.author);
		if (ref.author) requestProfile(ref.author);
	}
	target.quotes = next;
}

/**
 * 本文に貼った・打った投稿の ID を引用にして、元の場所（行のあいだ）に置く。本文から ID を消したあとに呼ぶ。
 * lines は、それぞれが本文の空でない行を何行書いたあとにあったか。後ろに文が無いもの・もう引用欄にあったものは置かない。
 * 行のあいだに置いた最初のもののキーを返す（置かなければ null）
 */
export function addQuoteRefsAt(refs: readonly QuoteRef[], lines: readonly number[]): string | null {
	syncPlacements();
	const known = new Set(target.quotes.map((q) => q.id));
	addQuoteRefs(refs);
	const total = countLines(draft.text);
	const next = { ...draft.placements };
	let ord = Math.max(-1, ...Object.values(next).map((p) => p.ord)) + 1;
	let first: string | null = null;
	refs.forEach((ref, i) => {
		if (known.has(ref.id) || lines[i] >= total) return;
		const key = quoteKey(ref.id);
		next[key] = { after: lines[i], ord: ord++ };
		first ??= key;
	});
	setPlacements(next);
	return first;
}

/** 引用欄の from 番目を to 番目に動かす */
export function moveQuote(from: number, to: number) {
	const list = [...target.quotes];
	if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return;
	const [item] = list.splice(from, 1);
	list.splice(to, 0, item);
	target.quotes = list;
}

export function closeComposer() {
	composer.open = false;
}

// ---- 投稿の送信 ----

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
 * 投稿する。kind・参照のタグを決めて client タグを足し、署名して送る。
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
		if (!signal.aborted) toast(t.composer.toastPostFailed(errorText(e)), true);
		throw e;
	}
}

/**
 * 投票（kind:1068）を送る。本文・ハッシュタグ・絵文字・メンションは kind:1 と同じに作り、選択肢などのタグを足す。
 * relay タグ（回答を送ってほしいリレー）は自分の書き込みリレー
 */
async function submitPoll(output: ComposerOutput, input: PollInput): Promise<void> {
	try {
		const base = buildPost(output);
		const endsAt = input.duration > 0 ? Math.floor(Date.now() / 1000) + input.duration : undefined;
		const params = {
			kind: POLL_KIND,
			content: base.content,
			tags: withClientTag([
				...base.tags.filter((t) => t[0] !== 'imeta'),
				...pollTags({ options: input.options, multiple: input.multiple, endsAt, relays: writeRelays() })
			])
		};
		const recipients = params.tags.filter((t) => t[0] === 'p' && t[1] && t[1] !== auth.pubkey).map((t) => t[1]);
		const relays = await inboxRelays(recipients).catch(() => []);
		const event = await publish(params, { relays });
		putEvent(event);
		addMyPoll(event);
	} catch (e) {
		toast(t.composer.toastPollFailed(errorText(e)), true);
		throw e;
	}
}

// ---- 添付・入力 ----

const attachmentControllers = new Map<number, AbortController>();
let attachmentSeq = 0;

function postRefOf(event: NostrEvent): PostRef {
	contextEvents.set(event.id, event);
	const hint = relayHint(event.id);
	return { eventId: event.id, relayHints: hint ? [hint] : [], authorPubkey: event.pubkey };
}

/** 引用欄の1件の参照。中身が手元に無ければ（取りに行っている途中・見つからない）、貼った ID のリレーヒント・作者で */
function quoteRefOf(q: QuoteItem): PostRef {
	// 貼った naddr は naddr のまま引用する（記事などは書き直すと ID が変わるので、ID でなく場所で指す）
	if (q.address) {
		const known = quoteEvent(q);
		const hint = q.relays.length === 0 && known ? relayHint(known.id) : undefined;
		return { eventId: '', relayHints: hint ? [hint] : q.relays.slice(0, 3), address: q.address };
	}
	const event = quoteEvent(q);
	if (event) {
		const ref = postRefOf(event);
		return ref.relayHints.length > 0 ? ref : { ...ref, relayHints: q.relays.slice(0, 3) };
	}
	return { eventId: q.id, relayHints: q.relays.slice(0, 3), ...(q.author ? { authorPubkey: q.author } : {}) };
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
		const onProgress = (progress: number) => updateAttachment(id, { progress });
		let processed: ProcessedImage;
		if (isAudioFile(file)) {
			// 音声は mp3 でなければ毎回 mp3 に直す（どの端末でも再生でき、share.yabu.me など mp3 しか受け付けない送り先にも送れる。12-08）
			processed = { file: isMp3(file.type) ? file : await convertToMp3(file, { signal, onProgress }) };
		} else if (file.type.startsWith('video/')) {
			// 動画は大きさ（dim）を入れない（eHagaki も画像だけ入れていた）
			processed = { file: await compressVideo(file, settings.videoQuality, { signal, onProgress }) };
		} else {
			processed = await compressImage(file, settings.imageQuality, signal);
		}
		if (signal.aborted) return;
		updateAttachment(id, { status: 'uploading', processedSize: processed.file.size });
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
		toast(t.composer.toastUploadFailed(errorText(e)), true);
	} finally {
		attachmentControllers.delete(id);
	}
}

/** mp3 でない音声を添付する前に、mp3 に変換してよいか聞く（n はその音声の数）。投稿欄は自分の窓の中で聞くので差し替える */
export type AskConvertMp3 = (n: number) => Promise<boolean>;

const askConvertMp3: AskConvertMp3 = (n) =>
	confirmAction({ title: t.composer.convertMp3Title, message: t.composer.convertMp3Message(n), okLabel: t.composer.convertMp3Ok });

/**
 * 画像・動画・音声を添付する。mp3 でない音声があれば、先に「mp3 に変換してアップロードします」と確かめ、
 * キャンセルならその音声だけ添付しない（12-08 ユーザーの希望）
 */
export async function addFiles(files: Iterable<File>, ask: AskConvertMp3 = askConvertMp3) {
	let list = [...files];
	const needsMp3 = list.filter((f) => isAudioFile(f) && !isMp3(f.type));
	if (needsMp3.length > 0 && !(await ask(needsMp3.length))) list = list.filter((f) => !needsMp3.includes(f));
	for (const file of list) {
		const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : isAudioFile(file) ? 'audio' : null;
		if (!kind) {
			toast(t.composer.toastNotMedia(file.name), true);
			continue;
		}
		const id = ++attachmentSeq;
		const controller = new AbortController();
		attachmentControllers.set(id, controller);
		draft.media.push({
			id,
			name: file.name,
			kind,
			preview: URL.createObjectURL(file),
			status: 'processing',
			originalSize: file.size
		});
		void processAttachment(id, file, controller.signal);
	}
}

/** 添付をやめる（縮めている・アップロードしている途中なら止める） */
/** 添付の説明（alt）を書く。空にすると説明なし */
export function setAttachmentAlt(id: number, alt: string) {
	const a = draft.media.find((m) => m.id === id);
	if (a) a.alt = alt.trim();
}

/** imeta に入れる値。自分で書いた説明があれば、それを alt にする */
export function attachmentMedia(a: Attachment): UploadedMedia | undefined {
	if (!a.media) return undefined;
	if (a.alt === undefined) return a.media;
	return { ...a.media, alt: a.alt || undefined };
}

/** 添付の from 番目を to 番目に動かす（送る本文の URL もこの順） */
export function moveAttachment(from: number, to: number) {
	const list = [...draft.media];
	if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return;
	const [item] = list.splice(from, 1);
	list.splice(to, 0, item);
	draft.media = list;
}

export function removeAttachment(id: number) {
	unplace(mediaKey(id));
	attachmentControllers.get(id)?.abort();
	attachmentControllers.delete(id);
	const i = draft.media.findIndex((m) => m.id === id);
	if (i < 0) return;
	URL.revokeObjectURL(draft.media[i].preview);
	draft.media.splice(i, 1);
}

export function removeQuote(id: string) {
	unplace(quoteKey(id));
	target.quotes = target.quotes.filter((q) => q.id !== id);
}

// ---- 並べる（画像・引用を本文の行のあいだに置く） ----

export const mediaKey = (id: number) => `m${id}`;
export const quoteKey = (id: string) => `q${id}`;

/** 本文が書き換わっていたら、置いた場所をそれに合わせてずらす（何度呼んでもよい） */
export function syncPlacements() {
	if (draft.placementBase === draft.text) return;
	if (Object.keys(draft.placements).length > 0) {
		draft.placements = shiftPlacements(draft.placementBase, draft.text, draft.placements);
	}
	draft.placementBase = draft.text;
}

/** 置いた場所を全部入れ替える（並べる画面で動かしたとき） */
export function setPlacements(next: Record<string, Placement>) {
	draft.placements = next;
	draft.placementBase = draft.text;
}

/** 置いた場所を外す（最後に戻る） */
export function unplace(key: string) {
	if (!(key in draft.placements)) return;
	const { [key]: _, ...rest } = draft.placements;
	draft.placements = rest;
}

/** 並べる画面・書く画面で使う並び。行（空でない行）と、画像・引用 */
export type ArrangeItem =
	| { type: 'line'; text: string; n: number }
	| { type: 'media'; key: string; attachment: Attachment }
	| { type: 'quote'; key: string; quote: QuoteItem };

/**
 * 今の並び（送ったときと同じ順）。置いたものは行のあいだに、場所が無くなったものは最後の行のあと、
 * 置いていないものはそのあとに画像 → 引用の順（arrangeContent・buildPost と同じ）
 */
export function arrangeItems(): ArrangeItem[] {
	const lines = textLines(draft.text);
	const total = lines.length;
	const things: { item: ArrangeItem; p?: Placement }[] = [
		...draft.media.map((a) => ({ item: { type: 'media', key: mediaKey(a.id), attachment: a } as ArrangeItem, p: draft.placements[mediaKey(a.id)] })),
		...target.quotes.map((q) => ({ item: { type: 'quote', key: quoteKey(q.id), quote: q } as ArrangeItem, p: draft.placements[quoteKey(q.id)] }))
	];
	const placed = things.filter((x) => x.p).sort((a, b) => a.p!.ord - b.p!.ord);
	const at = (k: number) => placed.filter((x) => x.p!.after === k).map((x) => x.item);
	const out: ArrangeItem[] = [...at(0)];
	lines.forEach((text, i) => {
		out.push({ type: 'line', text, n: i + 1 });
		if (i + 1 < total) out.push(...at(i + 1));
	});
	out.push(...placed.filter((x) => x.p!.after >= total && x.p!.after > 0).map((x) => x.item));
	out.push(...things.filter((x) => !x.p).map((x) => x.item));
	return out;
}

/** 並べる画面の並びから、置いた場所を作る（画像・引用は全部、何行目のあとかを覚える） */
export function placementsOf(items: readonly ArrangeItem[]): Record<string, Placement> {
	const out: Record<string, Placement> = {};
	let k = 0;
	let ord = 0;
	for (const item of items) {
		if (item.type === 'line') k++;
		else out[item.key] = { after: k, ord: ord++ };
	}
	return out;
}

/** 本文の行のあいだに置いたものがあるか（置いた場所が最後だけなら false） */
export function hasInlinePlacements(): boolean {
	const total = countLines(draft.text);
	return Object.values(draft.placements).some((p) => p.after < total && total > 0);
}

/** 添付の呼び方（画像1・動画2。ファイル名はアップロード先のハッシュなどで長いので使わない） */
export function mediaName(a: Attachment): string {
	return t.composer.mediaNumbered(a.kind, draft.media.indexOf(a) + 1);
}

/** 送るときに本文の行のあいだに入れるもの（今ある添付・引用のうち、置いたものだけ） */
function placedItems(): PlacedItem[] {
	syncPlacements();
	const out: PlacedItem[] = [];
	for (const a of draft.media) {
		const p = draft.placements[mediaKey(a.id)];
		if (p && a.media) out.push({ ...p, uri: a.media.url });
	}
	for (const q of target.quotes) {
		const p = draft.placements[quoteKey(q.id)];
		if (p) out.push({ ...p, uri: quoteUri(quoteRefOf(q)) });
	}
	return out;
}

/** 入力を消す（投稿できたとき・ログアウトしたとき） */
export function resetDraft() {
	for (const a of [...draft.media]) removeAttachment(a.id);
	draft.text = '';
	draft.contentWarning = false;
	draft.contentWarningReason = '';
	draft.emojis = {};
	draft.mentions = {};
	draft.poll = null;
	draft.placements = {};
	draft.placementBase = '';
}

/** 投稿に使えるカスタム絵文字（自分の絵文字リストと、そこから参照している絵文字セット） */
export function composerEmojis(): ComposerEmoji[] {
	return usableEmojis(customEmojis());
}

/** 固定したハッシュタグのうち、いまの投稿に付けるもの（返信には付けない。引用・チャンネル・投票には付ける） */
export function pinnedFor(): string[] {
	return target.reply ? [] : hashtagState.pinned;
}

/** いまの入力から、送る中身（ComposerOutput）を組み立てる。アップロードが終わっていない添付は入れない */
function draftOutput(): ComposerOutput {
	return composeOutput({
		text: withPinnedHashtags(draft.text, pinnedFor()),
		media: draft.media.map((m) => attachmentMedia(m)).filter((m) => !!m),
		contentWarning: { enabled: draft.contentWarning, reason: draft.contentWarningReason },
		emojis: draft.emojis,
		mentions: draft.mentions,
		catalog: composerEmojis(),
		placed: draft.poll ? [] : placedItems(),
		context: {
			reply: target.reply ? postRefOf(target.reply) : null,
			quotes: target.quotes.map(quoteRefOf),
			channel: target.channel ? channelRefOf(target.channel) : null
		}
	});
}

/**
 * わかる人用モードの「送信するイベント」：いま投稿したら署名に回す中身（kind・content・tags・created_at）。
 * 組み立ては submitComposerPost・submitPoll と同じ。id・pubkey・sig は署名のときに付く
 */
export async function previewDraftEvent(): Promise<{ kind: number; content: string; tags: string[][]; created_at: number }> {
	const output = draftOutput();
	const now = Math.floor(Date.now() / 1000);
	if (draft.poll) {
		const base = buildPost(output);
		const endsAt = draft.poll.duration > 0 ? now + draft.poll.duration : undefined;
		const tags = withClientTag([
			...base.tags.filter((t) => t[0] !== 'imeta'),
			...pollTags({ options: draft.poll.options, multiple: draft.poll.multiple, endsAt, relays: writeRelays() })
		]);
		return { kind: POLL_KIND, content: base.content, tags, created_at: now };
	}
	const params = buildPost(output, { replyTarget: await replyTargetOf(output).catch(() => undefined) });
	return { kind: params.kind, content: params.content, tags: withClientTag(params.tags), created_at: now };
}

/** 投稿ボタン。組み立て・署名・送信は eHagaki のときと同じ submitComposerPost */
export async function submitDraft(): Promise<void> {
	if (draft.sending) return;
	if (draft.media.some((m) => m.status !== 'done' || !m.media)) {
		toast(t.composer.toastUploadPending, true);
		return;
	}
	// 秘密鍵（nsec）が入っていたら、送る前に確かめる（投稿は誰でも読めて、取り消せないため）
	if (!(await confirmNsec('publish', draft.text, draft.contentWarningReason))) return;
	draft.sending = true;
	try {
		const output = draftOutput();
		if (draft.poll) await submitPoll(output, draft.poll);
		else await submitComposerPost(output, { signal: new AbortController().signal });
		toast(draft.poll ? t.composer.toastPollCreated : t.composer.toastPosted);
		rememberHashtags(withPinnedHashtags(draft.text, pinnedFor()));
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
	for (const q of target.quotes) {
		const author = quoteEvent(q)?.pubkey ?? q.author;
		if (author) push(author, 0);
	}
	for (const pk of session.follows) push(pk, 1);
	for (const pk of profiles.keys()) push(pk, 2);
	return out;
}
