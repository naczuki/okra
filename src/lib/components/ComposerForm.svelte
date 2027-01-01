<script lang="ts">
	/**
	 * 投稿画面（2026-11-23 に eHagaki から替えた）。
	 * 今あるもの：本文・リプライ・引用・チャンネル・CW・ハッシュタグ・画像と動画の添付（縮めてアップロード）・
	 * カスタム絵文字（: の候補・ピッカー（リアクションのピッカーを使い回す）・入力欄の下のプレビュー）・
	 * メンション（@ の候補。本文には @名前 と書き、送るときに nostr:npub… にする）。
	 * 組み立て・署名・送信は submitComposerPost（eHagaki を使っていたころからのもの）
	 */
	import { tick, untrack } from 'svelte';
	import { displayName, profiles } from '../nostr/cache.svelte';
	import {
		emojiAlias,
		emojiQueryAt,
		pasteQuoteRefs,
		pastedWithQuoteRefs,
		takeTypedQuoteRefs,
		hasMentions,
		insertEmojiText,
		insertMentionText,
		mentionAlias,
		mentionLabel,
		mentionQueryAt,
		previewTokens,
		resolveEmojis,
		searchEmojis,
		searchMentions,
		type ComposerEmoji,
		type MentionCandidate,
		hashtagQueryAt,
		hashtagsOf,
		normalizeHashtag,
		removeHashtagText,
		restoreHashtagText,
		insertHashtagText,
		searchHashtags,
		type HashtagCandidate
	} from '../nostr/compose';
	import { hashtagCandidates, hashtagState, pinHashtag, PIN_MAX, unpinHashtag } from '../stores/hashtags.svelte';
	import { emojiTags } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { quoteParts, quotePartsText, quotedChannelId } from '../nostr/quoteLine';
	import QuoteKind from './QuoteKind.svelte';
	import { loadChannels } from '../nostr/channels.svelte';
	import {
		addFiles,
		addQuoteRefsAt,
		composerEmojis,
		draft,
		mentionCandidates,
		requestFollowProfiles,
		removeAttachment,
		moveAttachment,
		setAttachmentAlt,
		moveQuote,
		quoteEvent,
		quoteMissing,
		quoteProfile,
		removeQuote,
		submitDraft,
		target,
		canAttachPoll,
		togglePoll,
		arrangeItems,
		syncPlacements,
		unplace,
		mediaName,
		previewDraftEvent,
		type ArrangeItem,
		type QuoteItem,
		type Attachment
	} from '../stores/composer.svelte';
	import ComposerArrange from './ComposerArrange.svelte';
	import PopupMenu from './PopupMenu.svelte';
	import MenuItem from './MenuItem.svelte';
	import { POLL_DURATIONS, POLL_MAX_OPTIONS, POLL_MIN_OPTIONS } from '../nostr/poll';
	import { settings, showCustomEmoji } from '../stores/settings.svelte';
	import { longBytes, sizeChange } from '../media/size';
	import { fetchAnimatedOriginal, pastedImageUrl, pastedMedia } from '../media/paste';
	import { openPostEmojiPicker, picker, toast } from '../stores/ui.svelte';
	import { openImageViewer } from '../stores/imageViewer.svelte';
	import Avatar from './Avatar.svelte';
	import EmojiImage from './EmojiImage.svelte';
	import EmojiText from './EmojiText.svelte';
	import Icon from './Icon.svelte';
	import LinkPreview from './LinkPreview.svelte';
	import MusicCard from './MusicCard.svelte';
	import Tweet from './Tweet.svelte';
	import YouTube from './YouTube.svelte';
	import Sheet from './Sheet.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import { AUDIO_ACCEPT } from '../media/audioCore';
	import { tokenize } from '../nostr/content';
	import { tweetPost } from '../nostr/twitter';
	import { youtubeVideo } from '../nostr/youtube';
	import { musicEmbed } from '../nostr/music';
	import { t } from '../i18n';

	let {
		fill = false
	}: {
		/** 入れ物の高さいっぱいに広げ、本文の欄を伸ばす（別ウィンドウに出した投稿欄。PopoutComposer.svelte） */
		fill?: boolean;
	} = $props();

	let textarea = $state<HTMLTextAreaElement>();

	// 本文の URL のカード（投稿したときにタイムラインで出るものと同じ：リンク全部。YouTube・X・ほかはリンクプレビュー）。
	// 打っている途中の URL を何度も取りに行かないよう、手を止めてから少し待って決める
	let linkText = $state('');
	$effect(() => {
		const text = draft.text;
		const timer = setTimeout(() => (linkText = text), 700);
		return () => clearTimeout(timer);
	});
	const links = $derived(
		[
			...new Set(
				tokenize({ id: '', pubkey: '', created_at: 0, kind: 1, tags: [], content: linkText, sig: '' })
					.filter((t) => t.type === 'link')
					.map((t) => t.url)
			)
		].map((url) => ({ url, video: youtubeVideo(url), tweet: tweetPost(url), music: musicEmbed(url) }))
	);
	let fileInput = $state<HTMLInputElement>();
	// 音声だけを選ぶ入口。画像と同じ入口にすると Android が「写真と動画」の選び方を出すので分ける（12-09）。
	// 音声はたまにしか付けないので、ボタン列の ⋯ の中に置く
	let audioInput = $state<HTMLInputElement>();
	let moreButton = $state<HTMLElement>();
	let moreOpen = $state(false);

	// ---- ハッシュタグの固定（テレビ実況用、2026-12-09）----
	// 本文の下に、本文のハッシュタグと固定中のタグを並べ、1つずつピンを付け外しする。
	// 固定したタグは投稿のたびに本文の最後に付く（返信には付けないので、返信中は行ごと出さない）
	const isPinned = (tag: string) => hashtagState.pinned.some((p) => p.toLowerCase() === tag.toLowerCase());
	/** 並び：本文のタグ（出てきた順。いま打っている途中のものは除く）→ 本文に無い固定中のタグ */
	const tagRow = $derived.by(() => {
		if (target.reply) return [];
		const out: string[] = [];
		const seen = new Set<string>();
		const typing = suggest?.kind === 'hashtag' ? suggest.query.toLowerCase() : null;
		for (const raw of hashtagsOf(draft.text)) {
			const tag = normalizeHashtag(raw);
			if (!tag) continue;
			const lower = tag.toLowerCase();
			if (seen.has(lower) || (lower === typing && !isPinned(tag))) continue;
			seen.add(lower);
			out.push(tag);
		}
		for (const tag of hashtagState.pinned) {
			if (seen.has(tag.toLowerCase())) continue;
			seen.add(tag.toLowerCase());
			out.push(tag);
		}
		return out;
	});
	let pinList = $state<HTMLElement>();
	/** タグのボタンに指が触れた位置（離したときに動いていなければ押したことにする） */
	let pinTouch: { x: number; y: number } | null = null;

	/** タグのピンを付け外しする */
	async function togglePin(tag: string, i: number) {
		// キーボードで押したときだけ、押したあとのフォーカスを行の中で合わせ直す（指で押したときは入力欄のまま）
		const fromKeyboard = !!pinList?.contains(textarea?.ownerDocument.activeElement ?? null);
		const pinned = hashtagState.pinned.find((p) => p.toLowerCase() === tag.toLowerCase());
		if (pinned) {
			unpinHashtag(pinned);
			toast(t.composer.toastUnpinned(pinned));
			// ピンを付けたときに本文から消したので、外したら本文の最後に戻す（消えてしまわないように）
			draft.text = restoreHashtagText(draft.text, pinned);
			// 押したボタンが並び替わって見失ったときは、同じ位置のタグへ。行が無くなったら本文へ
			await tick();
			if (!fromKeyboard || pinList?.contains(textarea?.ownerDocument.activeElement ?? null)) return;
			const rest = pinList?.querySelectorAll<HTMLElement>('button') ?? [];
			if (rest.length > 0) rest[Math.min(i, rest.length - 1)].focus();
			else textarea?.focus({ preventScroll: true });
			return;
		}
		const r = pinHashtag(tag);
		if (r === 'full') toast(t.composer.toastPinFull(PIN_MAX), true);
		else if (r === 'pinned') {
			toast(t.composer.toastPinned(hashtagState.pinned.at(-1) ?? tag));
			// 固定したタグは投稿のときに最後に付くので、本文からは消す（行の最後の固定中のタグとして残る）
			draft.text = removeHashtagText(draft.text, tag);
			caret = { start: Math.min(caret.start, draft.text.length), end: Math.min(caret.end, draft.text.length) };
			// 押したボタンは行の最後に移るので、そこにフォーカスを合わせ直す
			if (!fromKeyboard) return;
			await tick();
			const moved = [...(pinList?.querySelectorAll<HTMLElement>('button') ?? [])].find(
				(b) => b.textContent?.trim().toLowerCase() === `#${tag}`.toLowerCase()
			);
			moved?.focus();
		}
	}
	// iPhone・iPad の Safari は accept によらず「フォトライブラリ・撮影・ファイル」のメニューを必ず出すので、分けても選びやすくならない。
	// Apple の端末だけは画像ボタンでも音声を選べるようにしておく（⋯ の「音声を添付」も残す。12-09 ユーザーの iPad で確認）
	const appleTouch =
		typeof navigator !== 'undefined' &&
		(/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
	const mediaAccept = appleTouch ? `image/*,video/*,${AUDIO_ACCEPT}` : 'image/*,video/*';

	// 開くたびに入力欄へ（開いた直後はまだ見えていないことがあるので、描き終わってから）
	$effect(() => {
		if (draft.focusRequest === 0) return;
		const el = textarea;
		// 別ウィンドウに出した投稿欄では、その窓の描画に合わせる（okra のページが隠れていても動くように）
		(el?.ownerDocument.defaultView ?? window).requestAnimationFrame(() => {
			if (!el) return;
			el.focus({ preventScroll: true });
			// 書きかけがあれば続きから
			el.setSelectionRange(el.value.length, el.value.length);
			readCaret();
		});
	});

	const pending = $derived(draft.media.some((m) => m.status === 'processing' || m.status === 'uploading'));
	const failed = $derived(draft.media.some((m) => m.status === 'error'));
	const empty = $derived(!draft.text.trim() && draft.media.length === 0 && target.quotes.length === 0);
	const canSend = $derived(!draft.sending && !pending && !failed && !empty);

	// 引用したチャンネルは、最新の名前・説明（作成者の kind:41）を読み込んでおく
	$effect(() => {
		const events = target.quotes.map((q) => quoteEvent(q)).filter((e) => !!e);
		const ids = events.map(quotedChannelId).filter((id): id is string => !!id);
		if (ids.length > 0) void untrack(() => loadChannels(ids, { seed: events.filter((e) => e.kind === 40) }));
	});

	function emojiMap(e: NostrEvent): Record<string, string> {
		return Object.fromEntries(emojiTags(e).map((t) => [t.shortcode, t.url]));
	}

	function send() {
		if (canSend) void submitDraft();
	}

	// ---- カスタム絵文字 ----

	const catalog = $derived(composerEmojis());
	/** 画像で出すか（モバイル用で止めているときはショートコードの文字で出す） */
	const emojiImages = $derived(showCustomEmoji());
	/** 本文の絵文字（選んだもの・自分の絵文字のショートコード）と、入力欄の下のプレビュー */
	const resolved = $derived(resolveEmojis(draft.text, draft.emojis, catalog));
	/** プレビュー：本文に絵文字（画像で出すとき）かメンションがあるときだけ出す */
	// ---- 添付の説明（alt、NIP-92）。サムネイルの「ALT」から書く ----
	const ALT_MAX = 1000;
	let altOpen = $state(false);
	let altId = $state<number | null>(null);
	let altText = $state('');
	const altTarget = $derived(draft.media.find((m) => m.id === altId));
	/** 書いてある説明（自分で書いたもの。無ければアップロード先が返したもの） */
	const altOf = (a: (typeof draft.media)[number]) => (a.alt !== undefined ? a.alt : (a.media?.alt ?? ''));

	function openAlt(id: number) {
		const a = draft.media.find((m) => m.id === id);
		if (!a) return;
		altId = id;
		altText = altOf(a);
		altOpen = true;
	}

	function saveAlt() {
		if (altId !== null) setAttachmentAlt(altId, altText);
		altOpen = false;
	}

	// 説明を書いている添付が消えたら閉じる
	$effect(() => {
		if (altOpen && !altTarget) altOpen = false;
	});

	/** 添付した画像・動画を大きく出す（添付した画像・動画を前後に送れる）。音声はその場で試し聞きする */
	function viewAttachment(id: number) {
		const target = draft.media.find((a) => a.id === id);
		if (target?.kind === 'audio') {
			toggleAudioPreview(target);
			return;
		}
		const list = draft.media.filter((a) => a.kind !== 'audio');
		openImageViewer(
			list.map((a) => a.preview),
			list.findIndex((a) => a.id === id),
			list.map((a) => a.kind === 'video'),
			list.map((a) => altOf(a) || undefined),
			// 並べたあとは、並べ替えは並べる画面で。音声も添付しているときは、大きく出す画面の並び（画像・動画だけ）と添付の並びが合わないので、並べ替えは添付の一覧で
			arranged || list.length !== draft.media.length ? undefined : moveAttachment
		);
	}

	// mp3 でない音声を添付する前の確認。常に手前の窓でも出るよう、アプリ全体の確認ではなくこの中に置く
	const mp3Ask = $state({ open: false, title: '', message: '', okLabel: '', cancelLabel: '', danger: false });
	let mp3Resolve: ((ok: boolean) => void) | undefined;
	function askMp3(n: number): Promise<boolean> {
		mp3Resolve?.(false);
		Object.assign(mp3Ask, {
			open: true,
			title: t.composer.convertMp3Title,
			message: t.composer.convertMp3Message(n),
			okLabel: t.composer.convertMp3Ok
		});
		return new Promise((resolve) => (mp3Resolve = resolve));
	}
	function settleMp3(ok: boolean) {
		mp3Ask.open = false;
		const r = mp3Resolve;
		mp3Resolve = undefined;
		r?.(ok);
	}
	const attachFiles = (files: File[]) => void addFiles(files, askMp3);

	// 添付した音声の試し聞き（サムネイルを押すと鳴らす・もう一度押すと止める）
	let audioPreview = $state<HTMLAudioElement>();
	let playingId = $state<number | null>(null);
	function toggleAudioPreview(a: Attachment) {
		const el = audioPreview;
		if (!el) return;
		if (playingId === a.id) {
			el.pause();
			return;
		}
		el.src = a.preview;
		playingId = a.id;
		void el.play().catch(() => (playingId = null));
	}
	// 試し聞きしている音声を外したら止める
	$effect(() => {
		if (playingId !== null && !draft.media.some((a) => a.id === playingId)) audioPreview?.pause();
	});

	// ---- 添付の並べ替え（サムネイルをドラッグ。指は長押ししてから。フォーカスして Alt+←→ でも） ----

	let mediaList = $state<HTMLElement>();
	let mediaDrag = $state<{ from: number; to: number; dx: number; step: number } | null>(null);
	/** ドラッグのあとの click（大きく出す）を1回だけ止める */
	let dragged = false;
	let mediaMoved = $state('');

	function startMediaDrag(e: PointerEvent, from: number) {
		dragged = false;
		if (arranged || !mediaList || draft.media.length < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
		const touch = e.pointerType !== 'mouse';
		const startX = e.clientX;
		const startY = e.clientY;
		let rects: DOMRect[] = [];
		let active = false;
		const begin = () => {
			if (!mediaList) return;
			rects = [...mediaList.querySelectorAll<HTMLElement>(':scope > li')].map((li) => li.getBoundingClientRect());
			if (!rects[from]) return;
			const gap = rects.length > 1 ? rects[1].left - rects[0].right : 0;
			mediaDrag = { from, to: from, dx: 0, step: rects[from].width + gap };
			active = true;
		};
		// 指はその場で長押ししたら動かせる（すぐ動かすと横のスクロール）
		const timer = touch ? setTimeout(begin, 350) : undefined;
		const move = (ev: PointerEvent) => {
			const dx = ev.clientX - startX;
			if (!active) {
				const far = Math.hypot(dx, ev.clientY - startY) > 8;
				if (touch && far) cleanup();
				else if (!touch && far) begin();
				if (!active) return;
			}
			if (!mediaDrag) return;
			const mid = rects[from].left + rects[from].width / 2 + dx;
			let to = 0;
			rects.forEach((r, k) => {
				if (k !== from && mid > r.left + r.width / 2) to++;
			});
			mediaDrag = { ...mediaDrag, dx, to };
		};
		// 動かしているあいだは画面をスクロールさせない
		const holdScroll = (ev: TouchEvent) => {
			if (active) ev.preventDefault();
		};
		const end = () => {
			const d = mediaDrag;
			cleanup();
			if (!active || !d) return;
			dragged = true;
			if (d.to !== d.from) {
				moveAttachment(d.from, d.to);
				mediaMoved = t.composer.mediaMoved(d.to + 1, draft.media.length);
			}
		};
		function cleanup() {
			clearTimeout(timer);
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', end);
			removeEventListener('pointercancel', end);
			removeEventListener('touchmove', holdScroll);
			mediaDrag = null;
		}
		addEventListener('pointermove', move);
		addEventListener('pointerup', end);
		addEventListener('pointercancel', end);
		addEventListener('touchmove', holdScroll, { passive: false });
	}

	function mediaShift(i: number): number {
		if (!mediaDrag) return 0;
		if (i === mediaDrag.from) return mediaDrag.dx;
		if (mediaDrag.from < mediaDrag.to && i > mediaDrag.from && i <= mediaDrag.to) return -mediaDrag.step;
		if (mediaDrag.from > mediaDrag.to && i < mediaDrag.from && i >= mediaDrag.to) return mediaDrag.step;
		return 0;
	}

	async function onThumbKey(e: KeyboardEvent, i: number) {
		if (arranged || !e.altKey || e.ctrlKey || e.metaKey) return;
		const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
		if (!d) return;
		// Alt+← はブラウザの「戻る」なので止める
		e.preventDefault();
		const to = i + d;
		if (to < 0 || to >= draft.media.length) return;
		moveAttachment(i, to);
		mediaMoved = t.composer.mediaMoved(to + 1, draft.media.length);
		await tick();
		mediaList?.querySelectorAll<HTMLElement>(':scope > li .open')[to]?.focus();
	}

	function onThumbClick(id: number) {
		if (dragged) {
			dragged = false;
			return;
		}
		viewAttachment(id);
	}

	const preview = $derived.by(() => {
		const emojis = emojiImages ? resolved : new Map<string, ComposerEmoji>();
		if (emojis.size === 0 && !hasMentions(draft.text, draft.mentions)) return null;
		return previewTokens(draft.text, emojis, draft.mentions);
	});

	/** 最後のカーソルの位置（ピッカーで入れるときに使う。入力欄から離れても覚えておく） */
	let caret = { start: 0, end: 0 };
	/** 入力中の :xx（絵文字）か @xx（メンション）か #xx（ハッシュタグ）。候補を出している範囲 */
	type Suggest = { kind: 'emoji' | 'mention' | 'hashtag'; start: number; end: number; query: string };
	let suggest = $state<Suggest | null>(null);
	let active = $state(0);
	const emojiCandidates = $derived(suggest?.kind === 'emoji' ? searchEmojis(catalog, suggest.query) : []);
	/**
	 * メンションの候補。届いたプロフィールで並びが変わり続けると、押そうとしたボタンが入れ替わって押せないので、
	 * 打ったときに作り、プロフィールが届いたら 0.3 秒ごとにまとめて作り直す（押している間は作り直さない）
	 */
	let mentionResults = $state<MentionCandidate[]>([]);
	/** ハッシュタグの候補（最近使ったもの → TL で直近に多いもの）。# を打ち始めたときに作る */
	let hashtagPool = $state<HashtagCandidate[]>([]);
	const hashtagResults = $derived(suggest?.kind === 'hashtag' ? searchHashtags(hashtagPool, suggest.query) : []);
	const candidateCount = $derived(
		suggest?.kind === 'mention' ? mentionResults.length : suggest?.kind === 'hashtag' ? hashtagResults.length : emojiCandidates.length
	);

	function refreshMentions() {
		mentionResults = suggest?.kind === 'mention' ? searchMentions(mentionCandidates(), suggest.query) : [];
	}

	$effect(() => {
		if (suggest?.kind !== 'mention') return;
		void profiles.size;
		const timer = setTimeout(() => {
			if (!pressed) untrack(refreshMentions);
		}, 300);
		return () => clearTimeout(timer);
	});
	let suggestList = $state<HTMLElement>();

	/** カーソルの直前の :xx か @xx */
	function queryAt(text: string, pos: number): Omit<Suggest, 'end'> | null {
		const e = emojiQueryAt(text, pos);
		if (e) return { kind: 'emoji', ...e };
		const m = mentionQueryAt(text, pos);
		if (m) return { kind: 'mention', ...m };
		const h = hashtagQueryAt(text, pos);
		return h ? { kind: 'hashtag', ...h } : null;
	}

	function readCaret() {
		if (textarea) caret = { start: textarea.selectionStart, end: textarea.selectionEnd };
	}

	/** 変換中（未確定）か。Gboard の日本語キーボードでは、英字も確定するまで未確定のまま */
	let composing = false;

	/**
	 * カーソルの直前が :xx・@xx なら候補を出す。変換中（未確定）の文字も見る
	 * （Gboard の日本語キーボードで :wave と打つと未確定のままなので、確定を待つと候補が出ない）
	 */
	function updateSuggest() {
		readCaret();
		if (!textarea || caret.start !== caret.end) {
			suggest = null;
			return;
		}
		const q = queryAt(textarea.value, caret.start);
		if (!q) {
			suggest = null;
			return;
		}
		// メンションの候補を初めて出すとき、フォローしている人のプロフィールを取りに行く（名前で探せるように）
		if (q.kind === 'mention') requestFollowProfiles();
		// ハッシュタグの候補は # を打ち始めたときに作る（打っている間に並びが変わらないように）
		if (q.kind === 'hashtag' && (suggest?.kind !== 'hashtag' || suggest.start !== q.start)) hashtagPool = hashtagCandidates();
		const changed = !suggest || suggest.kind !== q.kind || suggest.start !== q.start || suggest.query !== q.query;
		if (changed) active = 0;
		suggest = { ...q, end: caret.start };
		if (changed && q.kind === 'mention') untrack(refreshMentions);
	}

	// 選んでいる候補が見えるように横にずらす
	$effect(() => {
		void active;
		suggestList?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});

	/** from〜to を絵文字にする。同じ名前の違う絵文字がもう本文にあれば _2 などの名前で入れる */
	async function insertEmoji(emoji: ComposerEmoji, from: number, to: number, refocus: boolean) {
		const name = emojiAlias(emoji, draft.emojis, draft.text);
		const r = insertEmojiText(draft.text, from, to, name);
		draft.emojis[name] = { ...emoji };
		draft.text = r.text;
		caret = { start: r.caret, end: r.caret };
		suggest = null;
		if (refocus) {
			await tick();
			if (textarea?.ownerDocument.activeElement !== textarea) textarea?.focus({ preventScroll: true });
			textarea?.setSelectionRange(r.caret, r.caret);
		}
	}

	/** from〜to を @名前 にする。同じ名前の別の人がもう本文にいれば _2 などの名前で入れる */
	async function insertMention(pubkey: string, from: number, to: number) {
		const label = mentionAlias(mentionLabel(displayName(pubkey), displayName(pubkey)), pubkey, draft.mentions, draft.text);
		const r = insertMentionText(draft.text, from, to, label);
		draft.mentions[label] = pubkey;
		draft.text = r.text;
		caret = { start: r.caret, end: r.caret };
		suggest = null;
		await tick();
		if (textarea?.ownerDocument.activeElement !== textarea) textarea?.focus({ preventScroll: true });
		textarea?.setSelectionRange(r.caret, r.caret);
	}

	/** from〜to を #tag にする */
	async function insertHashtag(tag: string, from: number, to: number) {
		const r = insertHashtagText(draft.text, from, to, tag);
		draft.text = r.text;
		caret = { start: r.caret, end: r.caret };
		suggest = null;
		await tick();
		if (textarea?.ownerDocument.activeElement !== textarea) textarea?.focus({ preventScroll: true });
		textarea?.setSelectionRange(r.caret, r.caret);
	}

	type Pick = { kind: 'emoji'; emoji: ComposerEmoji } | { kind: 'mention'; pubkey: string } | { kind: 'hashtag'; tag: string };

	/** i 番目の候補 */
	function candidateAt(i: number): Pick | undefined {
		if (suggest?.kind === 'emoji') {
			const emoji = emojiCandidates[i];
			return emoji ? { kind: 'emoji', emoji } : undefined;
		}
		if (suggest?.kind === 'hashtag') {
			const h = hashtagResults[i];
			return h ? { kind: 'hashtag', tag: h.tag } : undefined;
		}
		const person = mentionResults[i];
		return person ? { kind: 'mention', pubkey: person.pubkey } : undefined;
	}

	/** 候補を選んだとき */
	function pickSuggestion(pick: Pick | undefined) {
		if (!pick || !textarea) return;
		const kind = pick.kind;
		// 入力欄から一瞬フォーカスが外れて候補を消したあとでも入れられるよう、無ければ今の本文から探し直す
		const current = suggest?.kind === kind ? suggest : null;
		const found = current ? null : queryAt(textarea.value, caret.start);
		if (!current && found?.kind !== kind) return;
		let { start, end } = current ?? { start: found!.start, end: caret.start };
		if (composing) {
			// 未確定のまま本文を書き換えると、キーボード（IME）が未確定の文字をもう一度入れることがあるので、
			// いったん入力欄から離して確定させてから入れ、入力欄に戻す（キーボードはそのまま）
			textarea.blur();
			composing = false;
			const q = queryAt(textarea.value, textarea.selectionStart);
			if (q && q.kind === kind) ({ start, end } = { start: q.start, end: textarea.selectionStart });
			draft.text = textarea.value;
		}
		if (pick.kind === 'emoji') void insertEmoji(pick.emoji, start, end, true);
		else if (pick.kind === 'hashtag') void insertHashtag(pick.tag, start, end);
		else void insertMention(pick.pubkey, start, end);
	}

	/**
	 * 候補のボタンは、指を離したとき（pointerup）に入れる。押したときにどの候補かを覚えておくので、
	 * そのあいだに候補の並びが変わったり、ボタンが作り直されたりしても入る。click を待たないのは、
	 * Android の Chrome では click の前に入力欄からフォーカスが外れて候補が消え、click が届かないことがあるため。
	 * 指が動いた（横にスクロールした）ときは入れない。キーボードで押したとき（click だけが来る）は click で入れる
	 */
	let pressed: { pick: Pick; x: number; y: number; id: number } | null = null;
	let pickedAt = 0;

	function onCandidateDown(e: PointerEvent, pick: Pick) {
		// 入力欄からフォーカスを外さない（キーボードを閉じない）
		e.preventDefault();
		pressed = { pick, x: e.clientX, y: e.clientY, id: e.pointerId };
		const up = (ev: PointerEvent) => {
			if (ev.pointerId !== pressed?.id) return;
			const p = pressed;
			pressed = null;
			removeEventListener('pointerup', up, true);
			removeEventListener('pointercancel', cancel, true);
			if (ev.type !== 'pointerup' || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 12) return;
			pickedAt = performance.now();
			swallowNextClick(ev.view ?? window);
			pickSuggestion(p.pick);
		};
		const cancel = up;
		addEventListener('pointerup', up, true);
		addEventListener('pointercancel', cancel, true);
	}

	/**
	 * 候補を選ぶと候補の一覧が消えて、その下のピンの行が上にずれてくる。そのまま指を離したあとの click が、
	 * 同じ場所に来たピンのボタンに当たって固定までされてしまうので（2026-12-13）、選んだ直後の click は捨てる。
	 * 次に押し始めたとき・少し経ったときは捨てるのをやめる
	 */
	function swallowNextClick(win: Window) {
		const swallow = (e: Event) => {
			done();
			e.preventDefault();
			e.stopPropagation();
		};
		const done = () => {
			clearTimeout(timer);
			win.removeEventListener('click', swallow, true);
			win.removeEventListener('pointerdown', done, true);
		};
		const timer = setTimeout(done, 800);
		win.addEventListener('click', swallow, true);
		win.addEventListener('pointerdown', done, true);
	}

	function onCandidateClick(pick: Pick) {
		// 指・マウスで押したときは pointerup で入れているので、すぐあとの click は使わない
		if (performance.now() - pickedAt < 800) return;
		pickSuggestion(pick);
	}

	/** 入力欄から離れたら候補を消す。すぐには消さない（候補のボタンを押したときの pointerup に間に合うように） */
	let blurTimer: ReturnType<typeof setTimeout> | undefined;
	function onTextareaBlur() {
		readCaret();
		clearTimeout(blurTimer);
		blurTimer = setTimeout(() => {
			if (textarea?.ownerDocument.activeElement !== textarea && !pressed) suggest = null;
		}, 400);
	}

	/**
	 * ピッカー：リアクションのピッカーを使い回す（端末の絵文字・文字の入力欄は出さない。「作る」は使える）。
	 * 選んだらカーソルの位置に入れて、入力欄に戻る
	 */
	let refocusAfterPicker = false;
	function openPicker() {
		if (textarea?.ownerDocument.activeElement === textarea) readCaret();
		suggest = null;
		// 別ウィンドウに出した投稿欄の中なら、ピッカーもその窓に出す
		const where = textarea && textarea.ownerDocument !== document ? 'popout' : 'main';
		openPostEmojiPicker((emoji) => {
			void insertEmoji(emoji, caret.start, caret.end, false);
			refocusAfterPicker = true;
		}, where);
	}
	$effect(() => {
		if (picker.open || !refocusAfterPicker) return;
		refocusAfterPicker = false;
		// ピッカー（ダイアログ）が閉じて、開いたボタンにフォーカスが戻ったあとで入力欄へ
		(textarea?.ownerDocument.defaultView ?? window).requestAnimationFrame(() => {
			textarea?.focus({ preventScroll: true });
			textarea?.setSelectionRange(caret.start, caret.end);
		});
	});

	function onKeydown(e: KeyboardEvent) {
		const composing = e.isComposing || e.keyCode === 229;
		// 候補を出しているとき：↑↓で選び、Enter・Tab で入れる、Esc で候補だけ閉じる（変換中のキーは使わない）
		if (suggest && candidateCount > 0 && !composing) {
			const n = candidateCount;
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
				return;
			}
			if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) || e.key === 'Tab') {
				e.preventDefault();
				pickSuggestion(candidateAt(active));
				return;
			}
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				suggest = null;
				return;
			}
		}
		// Ctrl＋Enter（Mac は ⌘＋Enter）で投稿。変換中の Enter は使わない
		if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !composing) {
			e.preventDefault();
			send();
		}
	}

	/** 1行の欄（CW の注意書き・絵文字の検索）の Enter で投稿してしまわないようにする（フォームの暗黙の送信） */
	function noImplicitSubmit(e: KeyboardEvent, next?: () => void) {
		if (e.key !== 'Enter') return;
		e.preventDefault();
		if (!e.isComposing && e.keyCode !== 229) next?.();
	}

	/**
	 * クリップボードの画像・動画を貼り付けたら添付する（文字も入っているときは、ふつうに文字を貼る）。
	 * 文に投稿の ID（nostr:nevent1… / nostr:note1…）があれば、本文からは除いて引用にし、元の行のあいだに置く
	 */
	function onPaste(e: ClipboardEvent) {
		const files = pastedMedia(e.clipboardData);
		// 投票には画像・動画・引用を付けない（文字はふつうに貼る）
		if (draft.poll) return;
		if (files.length > 0) {
			e.preventDefault();
			// ブラウザでコピーした GIF などは最初のコマだけの静止画になっているので、取れれば元の画像を添付する
			const url = files.length === 1 && files[0].type === 'image/png' ? pastedImageUrl(e.clipboardData) : undefined;
			if (url) void fetchAnimatedOriginal(url).then((original) => attachFiles([original ?? files[0]]));
			else attachFiles(files);
			return;
		}
		const pasted = e.clipboardData?.getData('text/plain') ?? '';
		if (!textarea) return;
		const before = draft.text;
		const r = pasteQuoteRefs(before, textarea.selectionStart, textarea.selectionEnd, pasted);
		if (!r) return;
		e.preventDefault();
		draft.text = r.text;
		// 貼り付けた文の中での場所に置く（あとに文が無いものは、今までどおり引用欄にまとめる）
		const placed = addQuoteRefsAt(r.refs, r.lines);
		// 文のあいだに引用があれば、位置をすぐ確かめられるように並べる画面を開く（ID だけを貼ったときは開かない。
		// 2027-01-01 ユーザーとモックで決定）
		if (placed && r.text !== before) {
			openArrange(placed, r.caret);
			return;
		}
		void tick().then(() => {
			textarea?.setSelectionRange(r.caret, r.caret);
			updateSuggest();
		});
	}

	// 本文に打って入った投稿の ID（スマホで ID を貼ってから前に nostr: と打ったときなど）も、手を止めて少ししたら
	// 貼り付けと同じく引用欄へ移す（2026-12-14 ユーザーと決定）。日本語の変換中は待つ。
	// キーボードのクリップボードから文ごと貼ったとき（paste が起きない）は、貼り付けと同じく並べる画面も開く
	let lastText = untrack(() => draft.text);
	let bulk = false;
	$effect(() => {
		const text = draft.text;
		if (pastedWithQuoteRefs(lastText, text)) bulk = true;
		lastText = text;
		if (!/nostr:/i.test(text)) bulk = false;
		if (draft.poll || !/nostr:(?:nevent1|note1|naddr1)/i.test(text)) return;
		const timer = setTimeout(function take() {
			if (draft.text !== text || draft.poll) return;
			if (composing) {
				timer2 = setTimeout(take, 800);
				return;
			}
			const focused = !!textarea && document.activeElement === textarea;
			const caret = textarea?.selectionStart ?? text.length;
			const r = takeTypedQuoteRefs(text, caret);
			if (r.refs.length === 0) return;
			draft.text = r.text;
			const placed = addQuoteRefsAt(r.refs, r.lines);
			if (placed && bulk) openArrange(placed, r.caret);
			else if (focused) void tick().then(() => textarea?.setSelectionRange(r.caret, r.caret));
		}, 800);
		let timer2: ReturnType<typeof setTimeout> | undefined;
		return () => {
			clearTimeout(timer);
			clearTimeout(timer2);
		};
	});

	// ---- 引用の並べ替え（つまみをドラッグ。つまみにフォーカスして ↑↓ でも） ----

	let quoteList = $state<HTMLElement>();
	/** ドラッグしている引用（何番目から）と、指の動いた量 */
	let drag = $state<{ from: number; to: number; dy: number; step: number } | null>(null);

	function startQuoteDrag(e: PointerEvent, from: number) {
		if (!quoteList || e.button !== 0) return;
		e.preventDefault();
		const rows = [...quoteList.querySelectorAll<HTMLElement>(':scope > .context')];
		const rects = rows.map((r) => r.getBoundingClientRect());
		if (!rects[from]) return;
		const gap = rects.length > 1 ? Math.abs(rects[1].top - rects[0].bottom) : 0;
		const startY = e.clientY;
		drag = { from, to: from, dy: 0, step: rects[from].height + gap };
		const move = (ev: PointerEvent) => {
			if (!drag) return;
			const dy = ev.clientY - startY;
			const mid = rects[from].top + rects[from].height / 2 + dy;
			let to = 0;
			rects.forEach((r, k) => {
				if (k !== from && mid > r.top + r.height / 2) to++;
			});
			drag = { ...drag, dy, to };
		};
		const end = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', end);
			removeEventListener('pointercancel', end);
			if (drag) moveQuote(drag.from, drag.to);
			drag = null;
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', end);
		addEventListener('pointercancel', end);
	}

	/** ドラッグ中、ほかの行をよける量 */
	function quoteShift(i: number): number {
		if (!drag) return 0;
		if (i === drag.from) return drag.dy;
		if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.step;
		if (drag.from > drag.to && i < drag.from && i >= drag.to) return drag.step;
		return 0;
	}

	async function onGripKey(e: KeyboardEvent, i: number) {
		const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
		if (!d) return;
		e.preventDefault();
		const to = i + d;
		if (to < 0 || to >= target.quotes.length) return;
		moveQuote(i, to);
		await tick();
		quoteList?.querySelectorAll<HTMLElement>(':scope > .context .grip')[to]?.focus();
	}

	function onFiles(e: Event & { currentTarget: HTMLInputElement }) {
		const files = e.currentTarget.files;
		if (files) attachFiles([...files]);
		e.currentTarget.value = '';
	}

	// ---- 並べる（画像・引用を本文の行のあいだに置く。2026-12-04） ----

	const uid = $props.id();
	/** 並べる画面を出しているか */
	let arranging = $state(false);
	/** 並べる画面を開いたときにフォーカスするもの（書く画面の印から「並べる画面で動かす」を選んだとき） */
	let arrangeFocus = $state<string | null>(null);

	// 本文を書き換えたら、置いた場所をそれに合わせてずらす（どこで書き換えても。何度呼んでもよい）
	$effect(() => {
		void draft.text;
		untrack(syncPlacements);
	});

	const items = $derived(draft.poll ? [] : arrangeItems());
	const lineCount = $derived(items.filter((x) => x.type === 'line').length);
	/** 最後の行より後ろ（置いていないもの・最後に置いたもの）。下にまとめて出す */
	const endItems = $derived.by(() => {
		const last = items.findLastIndex((x) => x.type === 'line');
		return items.slice(last + 1) as Exclude<ArrangeItem, { type: 'line' }>[];
	});
	/** 行のあいだに置いたもの（何行目のあと → 置いたもの）。本文の左に印を出す */
	const marks = $derived.by(() => {
		const out: { after: number; items: Exclude<ArrangeItem, { type: 'line' }>[] }[] = [];
		let k = 0;
		for (const item of items) {
			if (item.type === 'line') {
				k++;
				continue;
			}
			if (k >= lineCount) break;
			const last = out[out.length - 1];
			if (last?.after === k) last.items.push(item);
			else out.push({ after: k, items: [item] });
		}
		return out;
	});
	/** 並べられる：画像・引用が2つ以上か、本文と画像・引用が両方ある */
	const canArrange = $derived(!draft.poll && items.length - lineCount > 0 && items.length >= 2);
	/** 並べたあとは、下にまとめた分の並べ替えも並べる画面でする（サムネイル・引用のつまみでは動かさない） */
	const arranged = $derived(Object.keys(draft.placements).length > 0);
	/** 下にまとめた分を、続いた画像ごと・引用ごとのまとまりにする */
	const endGroups = $derived.by(() => {
		const out: ({ type: 'media'; list: Attachment[] } | { type: 'quote'; list: QuoteItem[] })[] = [];
		for (const item of endItems) {
			const last = out[out.length - 1];
			if (item.type === 'media') {
				if (last?.type === 'media') last.list.push(item.attachment);
				else out.push({ type: 'media', list: [item.attachment] });
			} else if (last?.type === 'quote') last.list.push(item.quote);
			else out.push({ type: 'quote', list: [item.quote] });
		}
		return out;
	});

	function itemName(item: Exclude<ArrangeItem, { type: 'line' }>): string {
		if (item.type === 'media') return mediaName(item.attachment);
		const pubkey = quoteEvent(item.quote)?.pubkey ?? item.quote.author;
		return pubkey ? t.composer.arrangeQuoteName(displayName(pubkey)) : t.composer.arrangeQuoteNoName;
	}

	function lineWhere(after: number): string {
		if (after === 0) return t.composer.arrangeTop;
		const line = items.filter((x) => x.type === 'line')[after - 1];
		const text = line?.type === 'line' ? line.text : '';
		return t.composer.arrangeAfter(text.length > 12 ? `${text.slice(0, 12)}…` : text);
	}

	/** 貼り付けで開いたとき、書く画面に戻ったらカーソルを置く場所 */
	let returnCaret: number | null = null;

	function openArrange(focus: string | null = null, caret: number | null = null) {
		suggest = null;
		returnCaret = caret;
		arrangeFocus = focus;
		arranging = true;
	}

	async function closeArrange() {
		arranging = false;
		arrangeFocus = null;
		await tick();
		textarea?.focus({ preventScroll: true });
		if (returnCaret !== null) textarea?.setSelectionRange(returnCaret, returnCaret);
		returnCaret = null;
	}

	// 並べるものが無くなったら書く画面に戻す
	$effect(() => {
		if (arranging && !canArrange) arranging = false;
	});

	// 印の高さ：本文の欄と同じ幅・文字の見えない写しを作り、行の下の端を測る（折り返した行にも合う）
	let mirror = $state<HTMLDivElement>();
	let markTops = $state<Record<number, number | null>>({});
	let markOpen = $state<Record<number, boolean>>({});
	let markButtons = $state<Record<number, HTMLElement>>({});

	function measureMarks() {
		const ta = textarea;
		const m = mirror;
		if (!ta || !m || marks.length === 0) return;
		const cs = ta.ownerDocument.defaultView!.getComputedStyle(ta);
		m.style.font = cs.font;
		m.style.lineHeight = cs.lineHeight;
		m.style.letterSpacing = cs.letterSpacing;
		m.style.padding = cs.padding;
		m.style.width = `${ta.clientWidth}px`;
		const raw = ta.value.split('\n');
		m.replaceChildren(
			...raw.map((l) => {
				const d = m.ownerDocument.createElement('div');
				d.textContent = l || '\u200b';
				return d;
			})
		);
		const bottoms: number[] = [];
		raw.forEach((l, i) => {
			if (l.trim() === '') return;
			const d = m.children[i] as HTMLElement;
			bottoms.push(d.offsetTop + d.offsetHeight);
		});
		const next: Record<number, number | null> = {};
		for (const mk of marks) {
			const y = (mk.after === 0 ? parseFloat(cs.paddingTop) : (bottoms[mk.after - 1] ?? 0)) - ta.scrollTop;
			next[mk.after] = y < -2 || y > ta.clientHeight + 2 ? null : ta.offsetTop + ta.clientTop + y;
		}
		markTops = next;
	}

	$effect(() => {
		void draft.text;
		void marks;
		if (arranging) return;
		void tick().then(measureMarks);
	});

	$effect(() => {
		const ta = textarea;
		if (!ta || marks.length === 0) return;
		const ro = new ResizeObserver(() => measureMarks());
		ro.observe(ta);
		return () => ro.disconnect();
	});

	// サムネイルの幅に収まる短い言葉にする（長い説明は title に出す）
	const statusLabel = { processing: t.composer.mediaShrinking, uploading: t.composer.mediaUploading, done: '', error: t.composer.mediaFailed } as const;

	// ---- わかる人用モード：送信するイベントを確認 ----
	let previewOpen = $state(false);
	let previewEvent = $state<Awaited<ReturnType<typeof previewDraftEvent>>>();
	const previewJson = $derived(previewEvent ? JSON.stringify(previewEvent, null, 2) : '');
	async function openEventPreview() {
		previewEvent = await previewDraftEvent();
		previewOpen = true;
	}
	async function copyPreview() {
		try {
			await navigator.clipboard.writeText(previewJson);
			toast(t.note.toastJsonCopied);
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}
</script>

<form
	class="form"
	class:fill
	onsubmit={(e) => {
		e.preventDefault();
		send();
	}}
>
	<div class="body">
		{#if target.reply}
			{@const parts = quoteParts(target.reply)}
			<div class="context">
				<Icon name="reply-to" size={16} />
				<Avatar pubkey={target.reply.pubkey} size={18} />
				<span class="who">{displayName(target.reply.pubkey)}</span>
				{#if parts.kind}<QuoteKind label={parts.kind} />{/if}
				<span class="text"><EmojiText text={quotePartsText(parts)} emojis={emojiMap(target.reply)} /></span>
			</div>
		{/if}
		{#if draft.contentWarning}
			<input
				class="cw"
				type="text"
				bind:value={draft.contentWarningReason}
				placeholder={t.composer.cwReasonPlaceholder}
				aria-label={t.composer.cwReason}
				enterkeyhint="next"
				onkeydown={(e) => noImplicitSubmit(e, () => textarea?.focus())}
			/>
		{/if}

		{#if arranging}
			<ComposerArrange ondone={closeArrange} onalt={openAlt} focusKey={arrangeFocus} />
		{:else}
			<!-- 行のあいだに置いた画像・引用は、本文の左の列に印を出す（押すと ALT・外すなど） -->
			<div class="write" class:has-marks={marks.length > 0}>
				{#if marks.length > 0}
					<div class="marks">
						{#each marks as mk (mk.after)}
							{@const first = mk.items[0]}
							{@const names = mk.items.map(itemName).join('、')}
							<button
								type="button"
								class="mark"
								class:quote={first.type === 'quote'}
								style:top={markTops[mk.after] != null ? `${markTops[mk.after]! - 13}px` : null}
								hidden={markTops[mk.after] == null}
								aria-label={t.composer.arrangeMark(names, lineWhere(mk.after))}
								title={names}
								popovertarget="{uid}-mark-{mk.after}"
								bind:this={markButtons[mk.after]}
							>
								{#if first.type === 'media'}
									{#if first.attachment.kind === 'video'}
										<video src={first.attachment.preview} muted playsinline preload="metadata" aria-hidden="true"></video>
									{:else if first.attachment.kind === 'audio'}
										<Icon name="music" size={14} />
									{:else}
										<img src={first.attachment.preview} alt="" draggable="false" />
									{/if}
								{:else}
									<Icon name="quote" size={14} />
								{/if}
								{#if mk.items.length > 1}<span class="count" aria-hidden="true">+{mk.items.length - 1}</span>{/if}
							</button>
							<PopupMenu
								id="{uid}-mark-{mk.after}"
								anchor={markButtons[mk.after]}
								bind:open={() => markOpen[mk.after] ?? false, (v) => (markOpen[mk.after] = v)}
								label={t.composer.arrangeMarkMenu}
							>
								{#each mk.items as item (item.key)}
									<p class="menu-head">{itemName(item)}・{lineWhere(mk.after)}</p>
									{#if item.type === 'media'}
										{@const a = item.attachment}
										<MenuItem icon="pencil" onclick={() => openAlt(a.id)}
											>{altOf(a) ? t.composer.altEdit(mediaName(a)) : t.composer.altWrite(mediaName(a))}</MenuItem
										>
										<MenuItem icon="image" onclick={() => viewAttachment(a.id)}>{t.composer.mediaOpen(mediaName(a))}</MenuItem>
									{/if}
									<MenuItem icon="arrange" onclick={() => openArrange(item.key)}>{t.composer.arrangeMove}</MenuItem>
									<!-- 添付・引用は消さず、最後に戻すだけなので赤字にしない -->
									<MenuItem icon="close" onclick={() => unplace(item.key)}
										>{t.composer.arrangeRemove(itemName(item))}</MenuItem
									>
								{/each}
							</PopupMenu>
						{/each}
					</div>
				{/if}
				<textarea
					bind:this={textarea}
					bind:value={draft.text}
					onkeydown={onKeydown}
					onpaste={onPaste}
					oninput={() => updateSuggest()}
					oncompositionstart={() => (composing = true)}
					oncompositionend={() => {
						composing = false;
						updateSuggest();
					}}
					onkeyup={(e) => {
						if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) updateSuggest();
					}}
					onclick={() => updateSuggest()}
					onfocus={() => clearTimeout(blurTimer)}
					onblur={onTextareaBlur}
					placeholder={t.composer.textPlaceholder}
					aria-label={t.composer.text}
					rows="3"
				></textarea>
				<div class="mirror" bind:this={mirror} aria-hidden="true"></div>
			</div>

			{#if preview}
				<p class="preview" aria-label={t.composer.preview}>
					{#each preview as t, i (i)}{#if t.type === 'emoji'}<EmojiImage
								shortcode={t.name}
								url={t.emoji.url}
								address={t.emoji.address}
							/>{:else if t.type === 'mention'}<span class="mention">@{t.label}</span>{:else}{t.text}{/if}{/each}
				</p>
			{/if}

			{#if draft.poll}
				<fieldset class="poll">
					<legend class="visually-hidden">{t.composer.poll}</legend>
					{#each draft.poll!.options as _, i (i)}
						<div class="poll-row">
							<input
								type="text"
								id="poll-option-{i}"
								bind:value={draft.poll!.options[i]}
								placeholder={t.composer.pollOption(i + 1)}
								aria-label={t.composer.pollOption(i + 1)}
								maxlength="100"
								enterkeyhint="next"
								onkeydown={(e) => noImplicitSubmit(e)}
							/>
							<button
								type="button"
								class="poll-remove"
								aria-label={t.composer.pollRemoveOptionLabel(i + 1)}
								disabled={draft.poll!.options.length <= POLL_MIN_OPTIONS}
								onclick={() => draft.poll!.options.splice(i, 1)}>{t.composer.pollRemoveOption}</button
							>
						</div>
					{/each}
					{#if draft.poll!.options.length < POLL_MAX_OPTIONS}
						<button type="button" class="poll-add" onclick={() => draft.poll!.options.push('')}>{t.composer.pollAddOption}</button>
					{/if}
					<div class="poll-sub">
						<label><input type="checkbox" id="poll-multiple" bind:checked={draft.poll!.multiple} /> {t.composer.pollMultiple}</label>
						<label
							>{t.composer.pollDuration} <select id="poll-duration" bind:value={draft.poll!.duration}>
								{#each POLL_DURATIONS as d (d.seconds)}<option value={d.seconds}>{d.label}</option>{/each}
							</select></label
						>
					</div>
					<button type="button" class="poll-off" onclick={togglePoll}>{t.composer.pollOff}</button>
				</fieldset>
			{/if}

			{#if links.length > 0}
				<div class="links" aria-label={t.composer.linkPreviews}>
					{#each links as { url, video, tweet, music } (url)}
						{#if video}<YouTube {video} />{:else if tweet}<Tweet post={tweet} />{:else if music}<MusicCard {url} {music} />{:else}<LinkPreview {url} />{/if}
					{/each}
				</div>
			{/if}

			<!-- 最後に付く画像・引用（送ったときと同じ順：画像 → 引用。2026-12-04 に引用を画像の下へ） -->
			{#each endGroups as g, gi (gi)}
				{#if g.type === 'media'}
					<div class="media-row" class:sep={gi > 0}>
						<ul class="media" aria-label={t.composer.media} bind:this={mediaList}>
							{#each g.list as a (a.id)}
								{@const i = draft.media.indexOf(a)}
								{@render thumb(a, i, !arranged)}
							{/each}
						</ul>
						{#if canArrange && gi === endGroups.length - 1}{@render arrangeButton()}{/if}
					</div>
				{:else}
					<div class="quotes" class:sep={gi > 0 || links.length > 0} bind:this={quoteList}>
						{#each g.list as q (q.id)}
							{@const i = target.quotes.indexOf(q)}
							{@render quoteRow(q, i, !arranged)}
						{/each}
					</div>
					{#if canArrange && gi === endGroups.length - 1}<div class="media-row end">{@render arrangeButton()}</div>{/if}
				{/if}
			{/each}
			{#if canArrange && endGroups.length === 0}<div class="media-row end">{@render arrangeButton()}</div>{/if}
			{#if draft.media.length > 0}<p class="visually-hidden" role="status">{mediaMoved}</p>{/if}
		{/if}
	</div>

	{#if suggest?.kind === 'emoji' && emojiCandidates.length > 0}
		<div class="suggest" role="group" aria-label={t.composer.emojiSuggest} bind:this={suggestList}>
			{#each emojiCandidates as e, i (`${e.shortcode}|${e.url}`)}
				<!-- 押しても入力欄からフォーカスを外さない（キーボードを閉じない） -->
				<button
					type="button"
					aria-current={i === active ? 'true' : undefined}
					title=":{e.shortcode}:"
					onpointerdown={(ev) => onCandidateDown(ev, { kind: 'emoji', emoji: e })}
					onmousedown={(ev) => ev.preventDefault()}
					onclick={() => onCandidateClick({ kind: 'emoji', emoji: e })}
					>{#if emojiImages}<img src={e.url} alt="" loading="lazy" referrerpolicy="no-referrer" />{/if}<span
						>:{e.shortcode}:</span
					></button
				>
			{/each}
		</div>
	{:else if suggest?.kind === 'hashtag' && hashtagResults.length > 0}
		<!-- ハッシュタグの候補は縦の一覧（打つほど絞り込む。ユーザーの希望 2026-12-09） -->
		<div class="suggest list" role="group" aria-label={t.composer.hashtagSuggest} bind:this={suggestList}>
			{#each hashtagResults as h, i (h.tag)}
				<button
					type="button"
					aria-current={i === active ? 'true' : undefined}
					title={h.count ? t.composer.hashtagCountLong(h.count) : undefined}
					onpointerdown={(ev) => onCandidateDown(ev, { kind: 'hashtag', tag: h.tag })}
					onmousedown={(ev) => ev.preventDefault()}
					onclick={() => onCandidateClick({ kind: 'hashtag', tag: h.tag })}
					><span>#{h.tag}</span>{#if h.count}<small>{t.composer.hashtagCount(h.count)}</small>{/if}</button
				>
			{/each}
		</div>
	{:else if suggest?.kind === 'mention' && mentionResults.length > 0}
		<div class="suggest" role="group" aria-label={t.composer.mentionSuggest} bind:this={suggestList}>
			{#each mentionResults as c, i (c.pubkey)}
				<button
					type="button"
					class="person"
					aria-current={i === active ? 'true' : undefined}
					title={c.nip05 || c.name || displayName(c.pubkey)}
					onpointerdown={(ev) => onCandidateDown(ev, { kind: 'mention', pubkey: c.pubkey })}
					onmousedown={(ev) => ev.preventDefault()}
					onclick={() => onCandidateClick({ kind: 'mention', pubkey: c.pubkey })}
					><Avatar pubkey={c.pubkey} size={24} /><span>{displayName(c.pubkey)}</span>{#if c.name && c.name !== c.displayName}<small
							>@{c.name}</small
						>{/if}</button
				>
			{/each}
		</div>
	{/if}

	{#if tagRow.length > 0}
		<!-- 本文のハッシュタグと固定中のタグ。押すとピンが付き（固定）、もう一度押すと外れる -->
		<div class="pins" role="group" aria-label={t.composer.pinRow} bind:this={pinList}>
			{#each tagRow as tag, i (tag.toLowerCase())}
				{@const on = isPinned(tag)}
				<button
					type="button"
					class="pin-chip"
					class:on
					aria-pressed={on}
					title={on ? t.composer.unpinTip : t.composer.pinTip}
					onmousedown={(e) => e.preventDefault()}
					ontouchstart={(e) => (pinTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
					ontouchend={(e) => {
						const start = pinTouch;
						pinTouch = null;
						const end = e.changedTouches[0];
						// 指が動いた（スクロールした）ときは押したことにしない
						if (!start || !end || Math.hypot(end.clientX - start.x, end.clientY - start.y) > 12) return;
						// 指で押したとき：離したところで切り替え、そのあとの click は出さない。
						// 切り替えでタグが本文から消えて行が動くと、click が下にあるボタンに当たってしまうため（2026-12-09）。
						// 入力欄からフォーカスも外れないので、キーボードが閉じて画面がずれることもない
						if (e.cancelable) e.preventDefault();
						void togglePin(tag, i);
					}}
					onclick={() => togglePin(tag, i)}><Icon name="pin" size={14} /><span>#{tag}</span></button
				>
			{/each}
		</div>
	{/if}

	<div class="tools">
		<!-- 投票（kind:1068）には画像・動画と CW は付けない -->
		{#if !draft.poll}
			<button
				type="button"
				class="tool"
				aria-label={t.composer.attach}
				title={t.composer.attach}
				disabled={draft.sending}
				onclick={() => fileInput?.click()}><Icon name="image" size={20} /></button
			>
			<button
				type="button"
				class="tool cw-toggle"
				class:on={draft.contentWarning}
				aria-pressed={draft.contentWarning}
				title={t.composer.cw}
				onclick={() => (draft.contentWarning = !draft.contentWarning)}>CW</button
			>
		{/if}
		<button
			type="button"
			class="tool"
			aria-label={t.composer.customEmoji}
			title={t.composer.customEmoji}
			disabled={draft.sending}
			onclick={openPicker}><Icon name="smile" size={20} /></button
		>
		{#if draft.poll || canAttachPoll()}
			<button
				type="button"
				class="tool"
				class:on={!!draft.poll}
				aria-pressed={!!draft.poll}
				aria-label={t.composer.poll}
				title={t.composer.poll}
				disabled={draft.sending}
				onclick={togglePoll}><Icon name="poll" size={20} /></button
			>
		{/if}
		{#if !draft.poll}
			<button
				type="button"
				class="tool"
				aria-label={t.composer.more}
				title={t.composer.more}
				disabled={draft.sending}
				popovertarget="{uid}-tools-more"
				bind:this={moreButton}><Icon name="more" size={20} /></button
			>
			<PopupMenu id="{uid}-tools-more" anchor={moreButton} bind:open={moreOpen} label={t.composer.more}>
				<MenuItem icon="music" onclick={() => audioInput?.click()}>{t.composer.attachAudio}</MenuItem>
			</PopupMenu>
		{/if}
		<span class="spacer"></span>
		{#if failed}
			<span class="hint error">{t.composer.removeFailed}</span>
		{:else if pending}
			<span class="hint">{t.composer.uploading}</span>
		{/if}
		<!-- わかる人用モード：送信するイベントの確認は添付の仲間ではないので、投稿ボタンの左に置く。
		     文字を大きくして1行に入らないときは、この組ごと次の行の右に回す -->
		<span class="tools-end">
			{#if settings.expertMode}
				<button
					type="button"
					class="tool"
					aria-label={t.composer.eventPreview}
					title={t.composer.eventPreview}
					disabled={draft.sending}
					onclick={openEventPreview}><Icon name="code" size={20} /></button
				>
			{/if}
			<button type="submit" class="send" disabled={!canSend}>{draft.sending ? t.common.sending : t.composer.send}</button>
		</span>
	</div>

	<input bind:this={fileInput} type="file" accept={mediaAccept} multiple hidden onchange={onFiles} />
	<input bind:this={audioInput} type="file" accept={AUDIO_ACCEPT} multiple hidden onchange={onFiles} />
	<audio bind:this={audioPreview} hidden onpause={() => (playingId = null)} onended={() => (playingId = null)}></audio>
</form>

{#snippet arrangeButton()}
	<button type="button" class="arrange-btn" title={t.composer.arrangeTip} onclick={() => openArrange()}
		><Icon name="arrange" size={16} />{t.composer.arrange}</button
	>
{/snippet}

{#snippet quoteRow(q: QuoteItem, i: number, sortable: boolean)}
	{@const event = quoteEvent(q)}
	{@const profile = quoteProfile(q)}
	{@const missing = !profile && quoteMissing(q)}
	<div
		class="context"
		class:missing
		class:dragging={sortable && drag?.from === i}
		class:shifting={drag !== null}
		style:transform={quoteShift(i) ? `translateY(${quoteShift(i)}px)` : null}
	>
		{#if sortable && target.quotes.length > 1}
			<button
				type="button"
				class="grip"
				aria-label={t.composer.quoteReorder}
				title={t.composer.quoteReorderTip}
				onpointerdown={(e) => startQuoteDrag(e, i)}
				onkeydown={(e) => onGripKey(e, i)}><Icon name="grip" size={16} /></button
			>
		{/if}
		<Icon name="quote" size={16} />
		{#if profile}
			<!-- プロフィールを指す naddr（d が空）：その人の今のプロフィール -->
			<Avatar pubkey={profile} size={18} />
			<span class="who">{displayName(profile)}</span>
			<QuoteKind label={t.embed.kindProfile} />
			<span class="text"></span>
		{:else if event}
			<Avatar pubkey={event.pubkey} size={18} />
			<span class="who">{displayName(event.pubkey)}</span>
			{@const parts = quoteParts(event)}
			{#if parts.kind}<QuoteKind label={parts.kind} />{/if}
			<span class="text"><EmojiText text={quotePartsText(parts)} emojis={emojiMap(event)} /></span>
		{:else if missing}
			<span class="text">{t.note.notFound}</span>
		{:else}
			<span class="text">{t.common.loading}</span>
		{/if}
		<button type="button" class="remove" aria-label={t.composer.quoteRemove} title={t.composer.quoteRemove} onclick={() => removeQuote(q.id)}
			><Icon name="close" size={16} /></button
		>
	</div>
{/snippet}

{#snippet thumb(a: Attachment, i: number, sortable: boolean)}
	{@const size = sizeChange(a.originalSize, a.processedSize)}
	{@const hasAlt = altOf(a) !== ''}
	<li
		class:error={a.status === 'error'}
		class:dragging={mediaDrag?.from === i}
		class:shifting={mediaDrag !== null}
		style:transform={mediaShift(i) ? `translateX(${mediaShift(i)}px)` : null}
		title={(a.error ??
			(a.status === 'processing'
				? a.kind === 'audio'
					? t.composer.mediaConverting
					: t.composer.mediaShrinking
				: t.composer.mediaTip(mediaName(a), size.long, a.status === 'uploading'))) +
			(sortable && draft.media.length > 1 ? `\n${t.composer.mediaReorderTip}` : '')}
	>
		<!-- 押すと大きく出す（添付したものを前後に送れる。動画はそこで再生できる）。音声はその場で試し聞き -->
		<button
			type="button"
			class="open"
			class:audio={a.kind === 'audio'}
			aria-label={a.kind === 'audio'
				? playingId === a.id
					? t.composer.mediaPause(mediaName(a))
					: t.composer.mediaPlay(mediaName(a))
				: t.composer.mediaOpen(mediaName(a))}
			aria-keyshortcuts={sortable && draft.media.length > 1 ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
			onpointerdown={(e) => startMediaDrag(e, i)}
			onkeydown={(e) => onThumbKey(e, i)}
			oncontextmenu={(e) => {
				if (mediaDrag) e.preventDefault();
			}}
			onclick={() => onThumbClick(a.id)}
		>
			{#if a.kind === 'video'}
				<!-- 動画は最初のコマを出す（音は出さない） -->
				<video src={a.preview} muted playsinline preload="metadata" aria-hidden="true"></video>
				<span class="kind" aria-hidden="true"><Icon name="video" size={12} /></span>
			{:else if a.kind === 'audio'}
				<!-- 音声は音符（試し聞き中は一時停止の印。形でも分かるように） -->
				<Icon name={playingId === a.id ? 'pause' : 'music'} size={22} />
			{:else}
				<img src={a.preview} alt="" draggable="false" />
			{/if}
		</button>
		{#if a.status !== 'done'}
			<span class="status" role="status"
				>{a.status === 'processing' && a.progress !== undefined
					? a.kind === 'audio'
						? t.composer.mediaConvertProgress(Math.round(a.progress * 100))
						: t.composer.mediaShrinkProgress(Math.round(a.progress * 100))
					: a.status === 'processing' && a.kind === 'audio'
						? t.composer.mediaConverting
						: statusLabel[a.status]}</span
			>
		{:else}
			<!-- 元の大きさ → 縮めたあとの大きさ（縮めなかったときは元の大きさだけ） -->
			<span class="status size" aria-label={size.long}>{size.short}</span>
		{/if}
		<!-- 説明（alt）を書く。書いたら「ALT✓」（色だけでなく ✓ でも分かるように） -->
		<button
			type="button"
			class="alt"
			class:on={hasAlt}
			aria-label={hasAlt ? t.composer.altEdit(mediaName(a)) : t.composer.altWrite(mediaName(a))}
			title={hasAlt ? altOf(a) : t.composer.altWriteTip}
			onclick={() => openAlt(a.id)}>{hasAlt ? 'ALT✓' : 'ALT'}</button
		>
		<button type="button" class="remove" aria-label={t.composer.mediaRemove(mediaName(a))} onclick={() => removeAttachment(a.id)}
			><Icon name="close" size={14} /></button
		>
	</li>
{/snippet}

<!-- わかる人用モード：送信するイベント（署名の前の中身） -->
<ConfirmDialog state={mp3Ask} onsettle={settleMp3} />

<Sheet bind:open={previewOpen} title={previewEvent ? t.composer.eventPreviewTitle(previewEvent.kind) : t.composer.eventPreview} wide>
	{#if previewEvent}
		<div class="preview-head">
			<button type="button" class="preview-copy" onclick={copyPreview}><Icon name="copy" size="1em" />{t.common.copy}</button>
		</div>
		<pre class="preview-json">{previewJson}</pre>
		<p class="preview-note">{t.composer.eventPreviewNote}</p>
	{/if}
</Sheet>

<Sheet
	bind:open={altOpen}
	title={altTarget?.kind === 'video' ? t.composer.altTitleVideo : altTarget?.kind === 'audio' ? t.composer.altTitleAudio : t.composer.altTitleImage}
>
	{#if altTarget}
		<div class="alt-edit">
			<div class="alt-row">
				{#if altTarget.kind === 'video'}
					<video class="alt-preview" src={altTarget.preview} muted playsinline preload="metadata" aria-hidden="true"></video>
				{:else if altTarget.kind === 'audio'}
					<span class="alt-preview audio" aria-hidden="true"><Icon name="music" size={28} /></span>
				{:else}
					<img class="alt-preview" src={altTarget.preview} alt="" />
				{/if}
				<!-- svelte-ignore a11y_autofocus (開いたらすぐ書けるように) -->
				<textarea
					id="alt-text"
					aria-label={t.composer.altOf(mediaName(altTarget))}
					aria-describedby="alt-hint"
					maxlength={ALT_MAX}
					placeholder={altTarget.kind === 'video'
						? t.composer.altPlaceholderVideo
						: altTarget.kind === 'audio'
							? t.composer.altPlaceholderAudio
							: t.composer.altPlaceholderImage}
					autofocus
					bind:value={altText}
					onkeydown={(e) => {
						// Ctrl＋Enter（Mac は ⌘＋Enter）で決定
						if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
							e.preventDefault();
							saveAlt();
						}
					}}
				></textarea>
			</div>
			<p class="alt-hint" id="alt-hint">
				{t.composer.altHint}<span class="alt-count">{altText.length} / {ALT_MAX}</span>
			</p>
			<div class="alt-buttons">
				<button type="button" class="alt-save" onclick={saveAlt}>{t.composer.altSave}</button>
			</div>
		</div>
	{/if}
</Sheet>

<style>
	.form {
		display: flex;
		flex-direction: column;
		flex: 0 1 auto;
		min-height: 0;
	}
	.body {
		flex: 0 1 auto;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.5rem 0.75rem;
	}
	.poll {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		margin: 0;
		padding: 0.55rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		flex: none;
	}
	.poll-row {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	.poll input[type='text'],
	.poll select {
		font: inherit;
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		background: var(--surface);
		color: var(--text);
		min-width: 0;
	}
	.poll-row input {
		flex: 1;
	}
	.poll button {
		font: inherit;
		background: none;
		border: 0;
		padding: 0.2rem 0.1rem;
		cursor: pointer;
		font-size: var(--fs-s);
	}
	.poll-remove {
		color: var(--muted);
		white-space: nowrap;
	}
	.poll-remove:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.poll-add {
		align-self: flex-start;
		color: var(--link);
	}
	.poll-off {
		align-self: flex-start;
		color: var(--danger);
	}
	.poll-sub {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 1rem;
		font-size: var(--fs-s);
	}
	.poll-sub label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.context {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		padding: 0.3rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		color: var(--muted);
		font-size: 0.85rem;
		flex: none;
	}
	.quotes {
		display: flex;
		flex-direction: column;
		gap: inherit;
		flex: none;
	}
	.context.shifting {
		transition: transform 0.15s ease;
	}
	.context.dragging {
		position: relative;
		z-index: 1;
		transition: none;
		background: var(--surface);
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.2);
	}
	@media (prefers-reduced-motion: reduce) {
		.context.shifting,
		.media li.shifting {
			transition: none;
		}
	}
	.context.missing {
		background: var(--warn-soft);
		color: var(--warn-text);
		border-color: transparent;
	}
	.grip {
		display: inline-grid;
		place-items: center;
		padding: 0.15rem 0;
		margin-left: -0.25rem;
		border: none;
		border-radius: 6px;
		background: none;
		color: var(--muted);
		cursor: grab;
		/* 指でドラッグしたときにシートがスクロールしないように */
		touch-action: none;
		flex: none;
	}
	.context.dragging .grip {
		cursor: grabbing;
	}
	.context .who {
		flex: none;
		max-width: 40%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
		font-weight: 600;
	}
	.context .text {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.context .text :global(img) {
		height: 1.2em;
		vertical-align: middle;
	}
	.cw,
	textarea {
		font: inherit;
		/* 16px 未満だと iPhone で入力欄に入ったときに拡大される */
		font-size: max(16px, 1rem);
		color: var(--text);
		background: var(--surface);
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		padding: 0.45rem 0.6rem;
		width: 100%;
		box-sizing: border-box;
	}
	textarea {
		/* 本文の欄は4行ぶんの高さで固定する（縮めない）。URL のプレビューや添付は本文の欄の下に足され、
		   シートがその分だけ下に伸びる（Composer.svelte）。伸びきっても入らないときは、URL のプレビューを
		   縮めて中をスクロールさせ（.links）、それでも入らないときは本文の下の部分ごとスクロールする（.body）。
		   前はシートの高さが固定で、本文の欄のほうが 2 行ぶんまで縮み、書く場所が狭くなった（2026-11-27） */
		flex: none;
		height: calc(6em + 0.9rem + 2px);
		resize: none;
		line-height: 1.5;
		/* 本文の欄の中のスクロールが端まで来ても、下の画面に伝えない */
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.cw {
		flex: none;
		border-color: var(--warn);
	}
	/* 別ウィンドウ：窓の高さいっぱいに広げ、余った高さは本文の欄に回す */
	.form.fill,
	.fill .body {
		flex: 1 1 auto;
	}
	.fill textarea {
		flex: 1 0 auto;
	}
	/* 本文の欄と、行のあいだに置いた画像・引用の印の列 */
	.write {
		position: relative;
		display: flex;
		gap: 0.3rem;
		flex: none;
	}
	.write textarea {
		flex: 1;
		min-width: 0;
	}
	.fill .write {
		flex: 1 0 auto;
	}
	.fill .write textarea {
		height: auto;
	}
	.marks {
		position: relative;
		flex: none;
		width: 30px;
		border-radius: var(--r-s);
		background: var(--surface-2);
	}
	.mark {
		position: absolute;
		left: 2px;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: 1.5px solid var(--accent);
		border-radius: 6px;
		background: var(--surface);
		color: var(--accent);
		cursor: pointer;
		z-index: 1;
	}
	.mark img,
	.mark video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		border-radius: 4px;
		display: block;
	}
	.mark .count {
		position: absolute;
		right: -6px;
		bottom: -6px;
		padding: 0 3px;
		border-radius: 999px;
		font: 700 0.6rem/1.3 var(--app-font);
		background: var(--accent);
		color: var(--on-accent);
	}
	.mark:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* 行の高さを測るための、本文の欄の見えない写し */
	.mirror {
		position: absolute;
		top: 0;
		left: 0;
		visibility: hidden;
		pointer-events: none;
		white-space: pre-wrap;
		overflow-wrap: break-word;
		box-sizing: border-box;
	}
	.menu-head {
		margin: 0;
		padding: 0.4rem 1.1rem 0.1rem;
		font-size: var(--fs-xs);
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.media-row {
		display: flex;
		align-items: flex-end;
		gap: 0.5rem;
		flex: none;
		min-width: 0;
	}
	.media-row .media {
		flex: 0 1 auto;
		min-width: 0;
	}
	.media-row.end {
		justify-content: flex-end;
	}
	.arrange-btn {
		margin-left: auto;
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-height: 32px;
		padding: 0.15rem 0.75rem;
		border: 1px solid var(--accent);
		border-radius: 999px;
		background: var(--surface);
		color: var(--accent);
		font: inherit;
		font-size: var(--fs-s);
		font-weight: 700;
		cursor: pointer;
	}
	/* 引用と、画像・URL のプレビューの間の区切り（本文＋引用のまとまりと、添付のまとまりを分ける） */
	.sep {
		border-top: 1px solid var(--border-strong);
		padding-top: 0.5rem;
	}
	.media {
		display: flex;
		gap: 0.4rem;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-x: auto;
		overscroll-behavior: contain;
		flex: none;
	}
	.media li {
		position: relative;
		flex: none;
		width: 60px;
		height: 60px;
		border-radius: var(--media-radius);
		overflow: hidden;
		border: 1px solid var(--border);
	}
	.media li.shifting {
		transition: transform 0.15s ease;
	}
	.media li.dragging {
		z-index: 1;
		transition: none;
		box-shadow: 0 4px 12px rgb(0 0 0 / 0.3);
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.media li.error {
		border-color: var(--danger);
	}
	.media .open {
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: zoom-in;
		/* 長押しで画像のメニューを出さない（長押しは並べ替え） */
		-webkit-touch-callout: none;
		user-select: none;
	}
	/* 音声は画像の代わりに音符を真ん中に（押すと試し聞き） */
	.media .open.audio {
		display: grid;
		place-items: center;
		color: var(--text);
		background: var(--surface-2);
		cursor: pointer;
	}
	.media .open:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.media img,
	.media video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.media .kind {
		position: absolute;
		/* 左上は「ALT」なので、動画の印は左下（大きさの帯の上） */
		bottom: 16px;
		left: 2px;
		display: inline-grid;
		place-items: center;
		padding: 2px;
		border-radius: 4px;
		color: #fff;
		background: rgb(0 0 0 / 0.55);
	}
	.media .alt {
		position: absolute;
		top: 2px;
		left: 2px;
		padding: 3px;
		border: 0;
		border-radius: 4px;
		font: 700 0.6rem/1 var(--app-font);
		color: #fff;
		background: rgb(0 0 0 / 0.62);
		cursor: pointer;
	}
	.media .alt.on {
		color: var(--on-accent);
		background: var(--accent);
	}
	.media .alt:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.alt-edit {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.alt-row {
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
	}
	.alt-preview {
		width: 84px;
		height: 84px;
		object-fit: cover;
		border-radius: var(--r-s);
		border: 1px solid var(--border);
		flex: none;
	}
	.alt-preview.audio {
		display: grid;
		place-items: center;
		background: var(--surface-2);
	}
	.alt-row textarea {
		flex: 1;
		min-width: 0;
		min-height: 5.5em;
		font: inherit;
		font-size: 0.95rem;
		color: var(--text);
		background: var(--bg);
		border: 1px solid var(--border-strong);
		border-radius: var(--r-s);
		padding: 0.4rem 0.5rem;
		resize: vertical;
	}
	.alt-hint {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		margin: 0;
		font-size: var(--fs-xs);
		color: var(--muted);
	}
	.alt-count {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
	}
	.alt-buttons {
		display: flex;
		justify-content: flex-end;
	}
	.alt-save {
		font: inherit;
		font-size: 0.9rem;
		font-weight: 600;
		min-height: 34px;
		padding: 0.3rem 1.1rem;
		border: 0;
		border-radius: 999px;
		color: var(--on-accent);
		background: var(--accent);
		cursor: pointer;
	}
	.alt-save:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.media .status {
		position: absolute;
		/* 上に重なっていても、押したら大きく出す（下のボタンに届かせる） */
		pointer-events: none;
		inset: auto 0 0 0;
		padding: 0.1rem 0.2rem;
		font-size: 0.65rem;
		text-align: center;
		color: #fff;
		background: rgb(0 0 0 / 0.6);
	}
	.media .status.size {
		/* 「1.7M→190K」がサムネイルの幅に収まるように */
		font-size: 0.6rem;
		letter-spacing: -0.02em;
		white-space: nowrap;
	}
	.media li.error .status {
		background: var(--danger);
		color: var(--on-danger);
	}
	.remove {
		display: inline-grid;
		place-items: center;
		padding: 0.15rem;
		border: none;
		border-radius: 999px;
		background: none;
		color: var(--muted);
		cursor: pointer;
		flex: none;
	}
	.media .remove {
		position: absolute;
		top: 2px;
		right: 2px;
		color: #fff;
		background: rgb(0 0 0 / 0.55);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		padding: 0.4rem 0.75rem;
		border-top: 1px solid var(--border);
		flex: none;
	}
	.tool {
		display: inline-grid;
		place-items: center;
		min-width: 36px;
		height: 36px;
		padding: 0 0.4rem;
		font: inherit;
		font-size: 0.85rem;
		font-weight: 600;
		border: 1px solid transparent;
		border-radius: var(--r-s);
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.tool:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.tool.on {
		color: var(--warn-text);
		background: var(--warn-soft);
		border-color: var(--warn);
	}
	.links {
		/* 本文の欄が3行ぶんを保てるよう、残りの高さに収まるまで縮めて中をスクロールする（最低でもカードの上のほうは見える高さ） */
		flex: 0 1 auto;
		min-height: 3.5rem;
		overflow-y: auto;
		overscroll-behavior: contain;
		margin: 0.25rem 0 0.4rem;
	}
	.preview {
		flex: none;
		margin: 0;
		max-height: 4.6em;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0.3rem 0.6rem;
		border: 1px dashed var(--border-strong);
		border-radius: var(--r-s);
		font-size: 0.9rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--text);
	}
	.preview :global(.custom-emoji) {
		height: 1.5em;
		vertical-align: top;
	}
	.pins {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		padding: 0.3rem 0.75rem;
		border-top: 1px solid var(--border);
		flex: none;
	}
	.pin-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		max-width: 100%;
		min-height: 32px;
		padding: 0 0.6rem 0 0.45rem;
		font: inherit;
		font-size: 0.85rem;
		border: 1px dashed var(--border-strong);
		border-radius: 999px;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.pin-chip > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* 固定中：実線の枠・塗り・濃い文字（色だけに頼らず、枠の線の種類も変える） */
	.pin-chip.on {
		border: 1px solid var(--warn);
		background: var(--warn-soft);
		color: var(--warn-text);
	}
	.suggest {
		display: flex;
		gap: 0.3rem;
		padding: 0.3rem 0.75rem;
		overflow-x: auto;
		overscroll-behavior: contain;
		border-top: 1px solid var(--border);
		flex: none;
	}
	.suggest button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex: none;
		max-width: 12rem;
		min-height: 36px;
		padding: 0.15rem 0.5rem;
		font: inherit;
		font-size: 0.8rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.suggest.list {
		flex-direction: column;
		gap: 0;
		max-height: min(14rem, 30vh);
		overflow-x: hidden;
		overflow-y: auto;
		padding: 0.2rem 0.5rem;
	}
	.suggest.list button {
		justify-content: space-between;
		max-width: none;
		width: 100%;
		border-color: transparent;
		border-radius: var(--r-s);
		font-size: 0.9rem;
		text-align: start;
	}
	.suggest.list small {
		max-width: none;
	}
	.suggest button[aria-current='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.suggest img {
		height: 24px;
		width: auto;
		max-width: 48px;
		object-fit: contain;
	}
	.suggest span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.suggest .person {
		max-width: 14rem;
		padding-left: 0.25rem;
	}
	.suggest small {
		flex: none;
		max-width: 6rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
	}
	.preview .mention {
		color: var(--link);
		font-weight: 600;
	}
	.spacer {
		flex: 1;
	}
	.tools-end {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		margin-left: auto;
	}
	.hint {
		font-size: 0.8rem;
		color: var(--muted);
		white-space: nowrap;
	}
	.hint.error {
		color: var(--danger);
	}
	.send {
		flex: none;
		white-space: nowrap;
		font: inherit;
		font-weight: 600;
		min-height: 36px;
		padding: 0.3rem 1.1rem;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.send:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.preview-head {
		display: flex;
		justify-content: flex-end;
	}
	.preview-copy {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font: inherit;
		font-size: 0.85rem;
		min-height: 36px;
		padding: 0.2rem 0.8rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.preview-json {
		margin: 0.4rem 0 0;
		padding: 0.6rem 0.7rem;
		border-radius: var(--r-s);
		background: var(--surface-2);
		font-family: ui-monospace, monospace;
		font-size: 0.75rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.preview-note {
		margin: 0.5rem 0 0;
		color: var(--muted);
		font-size: 0.78rem;
		line-height: 1.6;
	}
</style>
