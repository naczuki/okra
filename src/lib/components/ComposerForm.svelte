<script lang="ts">
	/**
	 * 投稿画面（2026-11-23 に eHagaki から替えた）。
	 * 今あるもの：本文・リプライ・引用・チャンネル・CW・ハッシュタグ・画像と動画の添付（縮めてアップロード）・
	 * カスタム絵文字（: の候補・ピッカー（リアクションのピッカーを使い回す）・入力欄の下のプレビュー）・
	 * メンション（@ の候補。本文には @名前 と書き、送るときに nostr:npub… にする）。
	 * 組み立て・署名・送信は submitComposerPost（eHagaki を使っていたころからのもの）
	 */
	import { tick, untrack } from 'svelte';
	import { displayName, missingEvents, profiles } from '../nostr/cache.svelte';
	import {
		emojiAlias,
		emojiQueryAt,
		extractQuoteRefs,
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
		type MentionCandidate
	} from '../nostr/compose';
	import { emojiTags, eventTitle } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import {
		addFiles,
		addQuoteRefs,
		composerEmojis,
		draft,
		mentionCandidates,
		requestFollowProfiles,
		removeAttachment,
		setAttachmentAlt,
		moveQuote,
		quoteEvent,
		removeQuote,
		submitDraft,
		target,
		canAttachPoll,
		togglePoll,
		composerMode,
		setBlockMode
	} from '../stores/composer.svelte';
	import {
		insertAt,
		insertIntoRow,
		MARK_CLOSE,
		MARK_OPEN,
		withoutMarks,
		markKeys,
		mediaMark,
		moveRow,
		parseBlocks,
		quoteMark,
		rawMark,
		removeEmptyLine,
		removeMark,
		splitPasted,
		splitRow,
		unwrapRaw,
		type BlockItem,
		type BlockUnit
	} from '../nostr/blocks';
	import { decodePointer } from '../nostr/nip19';
	import NaddrEmbed from './NaddrEmbed.svelte';
	import { POLL_DURATIONS, POLL_MAX_OPTIONS, POLL_MIN_OPTIONS } from '../nostr/poll';
	import { showCustomEmoji } from '../stores/settings.svelte';
	import { longBytes, sizeChange } from '../media/size';
	import { fetchAnimatedOriginal, pastedImageUrl, pastedMedia } from '../media/paste';
	import { openPostEmojiPicker, picker } from '../stores/ui.svelte';
	import { openImageViewer } from '../stores/imageViewer.svelte';
	import Avatar from './Avatar.svelte';
	import EmojiImage from './EmojiImage.svelte';
	import EmojiText from './EmojiText.svelte';
	import Icon from './Icon.svelte';
	import LinkPreview from './LinkPreview.svelte';
	import Tweet from './Tweet.svelte';
	import YouTube from './YouTube.svelte';
	import Sheet from './Sheet.svelte';
	import { tokenize, urlMediaType } from '../nostr/content';
	import { tweetPost } from '../nostr/twitter';
	import { youtubeVideo } from '../nostr/youtube';
	import { t } from '../i18n';

	let {
		fill = false
	}: {
		/** 入れ物の高さいっぱいに広げ、本文の欄を伸ばす（別ウィンドウに出した投稿欄。PopoutComposer.svelte） */
		fill?: boolean;
	} = $props();

	let textarea = $state<HTMLTextAreaElement>();

	/**
	 * 入力欄の文字の位置と、本文（draft.text）の位置のずれ。ブロックの書き方では入力欄が文の部分ごとに分かれていて、
	 * 今の入力欄（textarea）は本文の data-start 文字目から。シンプルな書き方では 0
	 */
	function segOffset(): number {
		return Number(textarea?.dataset.start ?? 0);
	}
	/** 本文の位置でカーソルを置く */
	function setSel(start: number, end: number) {
		const off = segOffset();
		textarea?.setSelectionRange(start - off, end - off);
	}
	/** 入力欄の文字を本文に入れ直す（変換中に候補を選んだときなど） */
	function syncFromTextarea() {
		if (!textarea) return;
		if (!composerMode.blocks) {
			draft.text = textarea.value;
			return;
		}
		const off = segOffset();
		const unit = units.find((u) => u.type === 'text' && u.start === off);
		if (unit) draft.text = draft.text.slice(0, unit.start) + textarea.value + draft.text.slice(unit.end);
	}

	// 本文の URL のカード（投稿したときにタイムラインで出るものと同じ：リンク全部。YouTube・X・ほかはリンクプレビュー）。
	// 打っている途中の URL を何度も取りに行かないよう、手を止めてから少し待って決める
	let linkText = $state('');
	$effect(() => {
		const text = withoutMarks(draft.text);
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
		].map((url) => ({ url, video: youtubeVideo(url), tweet: tweetPost(url) }))
	);
	let fileInput = $state<HTMLInputElement>();

	// 開くたびに入力欄へ（開いた直後はまだ見えていないことがあるので、描き終わってから）
	$effect(() => {
		if (draft.focusRequest === 0) return;
		// ブロックの書き方では、いちばん下の文の欄へ
		const el = untrack(() => (composerMode.blocks ? (textEls().at(-1) ?? textarea) : textarea));
		if (el) untrack(() => (textarea = el));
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

	/** 返信先・引用元の一行の説明 */
	function summary(e: NostrEvent): string {
		const text = e.kind === 30023 ? eventTitle(e) : e.content;
		return text.replace(/\s+/g, ' ').trim();
	}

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

	/** 添付した画像・動画を大きく出す（添付したもの全部を前後に送れる） */
	function viewAttachment(id: number) {
		const list = draft.media;
		openImageViewer(
			list.map((a) => a.preview),
			list.findIndex((a) => a.id === id),
			list.map((a) => a.kind === 'video'),
			list.map((a) => altOf(a) || undefined)
		);
	}

	const preview = $derived.by(() => {
		const emojis = emojiImages ? resolved : new Map<string, ComposerEmoji>();
		const text = withoutMarks(draft.text);
		if (emojis.size === 0 && !hasMentions(text, draft.mentions)) return null;
		return previewTokens(text, emojis, draft.mentions);
	});

	/** 最後のカーソルの位置（ピッカーで入れるときに使う。入力欄から離れても覚えておく） */
	let caret = { start: 0, end: 0 };
	/** 入力中の :xx（絵文字）か @xx（メンション）。候補を出している範囲 */
	type Suggest = { kind: 'emoji' | 'mention'; start: number; end: number; query: string };
	let suggest = $state<Suggest | null>(null);
	let active = $state(0);
	const emojiCandidates = $derived(suggest?.kind === 'emoji' ? searchEmojis(catalog, suggest.query) : []);
	/**
	 * メンションの候補。届いたプロフィールで並びが変わり続けると、押そうとしたボタンが入れ替わって押せないので、
	 * 打ったときに作り、プロフィールが届いたら 0.3 秒ごとにまとめて作り直す（押している間は作り直さない）
	 */
	let mentionResults = $state<MentionCandidate[]>([]);
	const candidateCount = $derived(suggest?.kind === 'mention' ? mentionResults.length : emojiCandidates.length);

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
		return m ? { kind: 'mention', ...m } : null;
	}

	function readCaret() {
		if (!textarea) return;
		caret = { start: textarea.selectionStart + segOffset(), end: textarea.selectionEnd + segOffset() };
		caretKnown = true;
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
		const q = queryAt(draft.text, caret.start);
		if (!q) {
			suggest = null;
			return;
		}
		// メンションの候補を初めて出すとき、フォローしている人のプロフィールを取りに行く（名前で探せるように）
		if (q.kind === 'mention') requestFollowProfiles();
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
			setSel(r.caret, r.caret);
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
		setSel(r.caret, r.caret);
	}

	type Pick = { kind: 'emoji'; emoji: ComposerEmoji } | { kind: 'mention'; pubkey: string };

	/** i 番目の候補 */
	function candidateAt(i: number): Pick | undefined {
		if (suggest?.kind === 'emoji') {
			const emoji = emojiCandidates[i];
			return emoji ? { kind: 'emoji', emoji } : undefined;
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
		const found = current ? null : queryAt(draft.text, caret.start);
		if (!current && found?.kind !== kind) return;
		let { start, end } = current ?? { start: found!.start, end: caret.start };
		if (composing) {
			// 未確定のまま本文を書き換えると、キーボード（IME）が未確定の文字をもう一度入れることがあるので、
			// いったん入力欄から離して確定させてから入れ、入力欄に戻す（キーボードはそのまま）
			textarea.blur();
			composing = false;
			syncFromTextarea();
			const pos = textarea.selectionStart + segOffset();
			const q = queryAt(draft.text, pos);
			if (q && q.kind === kind) ({ start, end } = { start: q.start, end: pos });
		}
		if (pick.kind === 'emoji') void insertEmoji(pick.emoji, start, end, true);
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
			pickSuggestion(p.pick);
		};
		const cancel = up;
		addEventListener('pointerup', up, true);
		addEventListener('pointercancel', cancel, true);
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
			setSel(caret.start, caret.end);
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
	 * 文に投稿の ID（nostr:nevent1… / nostr:note1…）があれば、本文からは除いて引用欄に足す
	 */
	function onPaste(e: ClipboardEvent) {
		const files = pastedMedia(e.clipboardData);
		// 投票には画像・動画・引用を付けない（文字はふつうに貼る）
		if (draft.poll) return;
		if (files.length > 0) {
			e.preventDefault();
			// ブラウザでコピーした GIF などは最初のコマだけの静止画になっているので、取れれば元の画像を添付する
			const url = files.length === 1 && files[0].type === 'image/png' ? pastedImageUrl(e.clipboardData) : undefined;
			if (url) void fetchAnimatedOriginal(url).then((original) => addFiles([original ?? files[0]]));
			else addFiles(files);
			return;
		}
		const pasted = e.clipboardData?.getData('text/plain') ?? '';
		const { text, refs } = extractQuoteRefs(pasted);
		if (refs.length === 0 || !textarea) return;
		e.preventDefault();
		const start = textarea.selectionStart;
		const end = textarea.selectionEnd;
		draft.text = draft.text.slice(0, start) + text + draft.text.slice(end);
		addQuoteRefs(refs);
		const pos = start + text.length;
		void tick().then(() => {
			textarea?.setSelectionRange(pos, pos);
			updateSuggest();
		});
	}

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
		if (files) attachHere([...files]);
		e.currentTarget.value = '';
	}

	// サムネイルの幅に収まる短い言葉にする（長い説明は title に出す）
	const statusLabel = { processing: t.composer.mediaShrinking, uploading: t.composer.mediaUploading, done: '', error: t.composer.mediaFailed } as const;

	// ---- ブロックの書き方（画像・引用などを文の間に挟む。src/lib/nostr/blocks.ts。2026-12-03 試作） ----

	let formEl = $state<HTMLFormElement>();
	const units = $derived(composerMode.blocks ? parseBlocks(draft.text) : []);
	/** 並びの中のカーソル（並びの key と、何番目の前か）。文の入力欄にいるときは null */
	let rowCaret = $state<{ key: string; index: number } | null>(null);
	let holderFocused = $state(false);
	/** カーソルの位置を一度でも読んだか（読む前に添付したら、最後に付ける） */
	let caretKnown = false;
	/** 並びの中のカーソルの位置の読み上げ */
	let blockStatus = $state('');
	const ZW = '​';

	// 添付・引用と本文の印を合わせる：消えたものの印は外し、印の無いもの（引用ボタン・シンプルな書き方で付けたもの）は最後に
	$effect(() => {
		if (!composerMode.blocks || draft.poll) return;
		let text = draft.text;
		for (const k of markKeys(text)) {
			if (k.kind === 'm' && !draft.media.some((m) => m.id === k.id)) text = removeMark(text, k.key);
			if (k.kind === 'q' && !target.quotes.some((q) => q.id === k.id)) text = removeMark(text, k.key);
		}
		const missing = [
			...draft.media.map((m) => mediaMark(m.id)).filter((k) => !text.includes(k)),
			...target.quotes.map((q) => quoteMark(q.id)).filter((k) => !text.includes(k))
		];
		if (missing.length > 0) text = insertAt(text, text.length, missing.join('')).text.replace(/\n$/, '');
		if (text !== draft.text) draft.text = text;
	});

	function textEls(): HTMLTextAreaElement[] {
		return [...(formEl?.querySelectorAll<HTMLTextAreaElement>('textarea.seg') ?? [])];
	}

	/** 本文の pos の文の欄にカーソルを置く（描き直しを待ってから） */
	async function focusText(pos: number) {
		rowCaret = null;
		await tick();
		const u = units.find((x) => x.type === 'text' && pos >= x.start && pos <= x.end);
		if (!u) return;
		const el = textEls().find((x) => x.dataset.key === u.key);
		if (!el) return;
		textarea = el;
		el.focus({ preventScroll: true });
		el.setSelectionRange(pos - u.start, pos - u.start);
		el.scrollIntoView({ block: 'nearest' });
		readCaret();
	}

	function rowOf(key: string): { row: BlockUnit & { type: 'row' }; ui: number } | null {
		const ui = units.findIndex((u) => u.type === 'row' && u.key === key);
		return ui < 0 ? null : { row: units[ui] as BlockUnit & { type: 'row' }, ui };
	}

	/** 並びの index 番目の前にカーソルを置く（スマホでもキーボードを閉じないよう、見えない入力欄にフォーカス） */
	function focusRow(key: string, index: number) {
		const r = rowOf(key);
		if (!r) return;
		const i = Math.max(0, Math.min(index, r.row.items.length));
		rowCaret = { key, index: i };
		blockStatus = t.composer.caretAt(i, r.row.items.length);
		const holder = formEl?.querySelector<HTMLTextAreaElement>(`[data-row-index="${r.ui}"] .holder`);
		if (holder && holder.ownerDocument.activeElement !== holder) holder.focus({ preventScroll: true });
	}

	/** 描き直したあと、item の前（before）・後ろの並びにカーソルを置く */
	async function focusRowByItem(itemKey: string, after: boolean) {
		await tick();
		for (const u of units) {
			if (u.type !== 'row') continue;
			const i = u.items.findIndex((x) => x.key === itemKey);
			if (i >= 0) return focusRow(u.key, after ? i + 1 : i);
		}
	}

	/** 添付・貼った引用などの印を、カーソルの所（並びの中ならその間）に入れる */
	function placeMarks(marks: string) {
		if (!composerMode.blocks || !marks) return;
		const r = rowCaret ? rowOf(rowCaret.key) : null;
		if (r && rowCaret) {
			const first = marks.slice(0, marks.indexOf(MARK_CLOSE) + 1);
			draft.text = insertIntoRow(draft.text, r.row, rowCaret.index, marks);
			const last = marks.slice(marks.lastIndexOf(MARK_OPEN));
			void focusRowByItem(last || first, true);
			return;
		}
		const pos = caretKnown ? Math.min(caret.start, draft.text.length) : draft.text.length;
		const res = insertAt(draft.text, pos, marks);
		draft.text = res.text;
		void focusText(res.caret);
		// ファイルを選ぶ画面から戻ったとき、ブラウザが添付のボタンにフォーカスを戻すことがあるので、少しあとにもう一度
		setTimeout(() => {
			if (formEl?.ownerDocument.activeElement?.matches('textarea.seg, .holder')) return;
			void focusText(Math.min(res.caret, draft.text.length));
		}, 120);
	}

	function attachHere(files: File[]) {
		const ids = addFiles(files);
		if (composerMode.blocks) placeMarks(ids.map(mediaMark).join(''));
	}

	/** 並びの1つを外す（添付・引用は投稿欄からも外す） */
	function removeItem(it: BlockItem) {
		draft.text = removeMark(draft.text, it.key);
		if (it.kind === 'm') removeAttachment(it.id);
		else if (it.kind === 'q') removeQuote(it.id);
	}

	/** 並びの中の Enter：間なら分けて文の欄を作る。前後にすでに文があればそこへ移る */
	function rowEnter(ui: number, index: number) {
		const row = units[ui] as BlockUnit & { type: 'row' };
		const prev = units[ui - 1];
		const next = units[ui + 1];
		if (index === row.items.length && next?.type === 'text') return void focusText(next.start);
		if (index === 0 && prev?.type === 'text') return void focusText(prev.end);
		const r = splitRow(draft.text, row, index);
		draft.text = r.text;
		void focusText(r.caret);
	}

	function rowBackspace(ui: number, index: number) {
		const row = units[ui] as BlockUnit & { type: 'row' };
		const prev = units[ui - 1];
		if (index === 0) {
			if (prev?.type === 'text') void focusText(prev.end);
			return;
		}
		const gone = row.items[index - 1];
		const before = row.items[index - 2];
		const after = row.items[index];
		const start = row.start;
		removeItem(gone);
		if (before) void focusRowByItem(before.key, true);
		else if (after) void focusRowByItem(after.key, false);
		else void focusText(Math.min(start, draft.text.length));
	}

	function onHolderKey(e: KeyboardEvent, ui: number) {
		if (e.isComposing || e.keyCode === 229 || !rowCaret) return;
		const row = units[ui] as BlockUnit & { type: 'row' };
		const n = row.items.length;
		const i = rowCaret.index;
		const prev = units[ui - 1];
		const next = units[ui + 1];
		const go = (f: () => void) => {
			e.preventDefault();
			f();
		};
		if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) return go(send);
		if (e.key === 'ArrowLeft') return go(() => (i > 0 ? focusRow(row.key, i - 1) : prev?.type === 'text' && focusText(prev.end)));
		if (e.key === 'ArrowRight') return go(() => (i < n ? focusRow(row.key, i + 1) : next?.type === 'text' && focusText(next.start)));
		if (e.key === 'ArrowUp') return go(() => prev?.type === 'text' && focusText(prev.end));
		if (e.key === 'ArrowDown') return go(() => next?.type === 'text' && focusText(next.start));
		if (e.key === 'Home') return go(() => focusRow(row.key, 0));
		if (e.key === 'End') return go(() => focusRow(row.key, n));
		if (e.key === 'Enter') return go(() => rowEnter(ui, i));
		if (e.key === 'Backspace') return go(() => rowBackspace(ui, i));
		if (e.key === 'Delete') return go(() => i < n && rowBackspace(ui, i + 1));
	}

	/**
	 * スマホのキーボードは keydown で Enter・Backspace が分からないことがあるので、見えない入力欄の中身の変わり方で見る
	 * （中にはいつも見えない1文字を入れておき、消えたら Backspace）。打った文字は、そこで分けた文の欄に入れる
	 */
	function onHolderInput(e: Event, ui: number) {
		const el = e.currentTarget as HTMLTextAreaElement;
		if ((e as InputEvent).isComposing) return;
		const v = el.value;
		el.value = ZW;
		if (v === ZW || !rowCaret) return;
		const i = rowCaret.index;
		if (!v.includes(ZW)) return rowBackspace(ui, i);
		const typed = v.replace(ZW, '');
		if (typed.includes('\n')) return rowEnter(ui, i);
		// 文字を打った：そこで分けて、文の欄に入れる
		const row = units[ui] as BlockUnit & { type: 'row' };
		const r = splitRow(draft.text, row, i);
		draft.text = r.text.slice(0, r.caret) + typed + r.text.slice(r.caret);
		void focusText(r.caret + typed.length);
	}

	function onSegInput(e: Event, u: BlockUnit) {
		const el = e.currentTarget as HTMLTextAreaElement;
		draft.text = draft.text.slice(0, u.start) + el.value + draft.text.slice(u.end);
		autoGrow(el);
		updateSuggest();
	}

	function autoGrow(el: HTMLTextAreaElement) {
		el.style.height = 'auto';
		el.style.height = `${el.scrollHeight + 2}px`;
	}

	/** 文の欄から並びへ（← → ↑ ↓ と Backspace） */
	function onSegKey(e: KeyboardEvent, ui: number) {
		if (suggest && candidateCount > 0) return onKeydown(e);
		const el = e.currentTarget as HTMLTextAreaElement;
		const composingKey = e.isComposing || e.keyCode === 229;
		const at0 = el.selectionStart === 0 && el.selectionEnd === 0;
		const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
		const prev = units[ui - 1];
		const next = units[ui + 1];
		const u = units[ui];
		if (!composingKey && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
			if (prev?.type === 'row' && e.key === 'Backspace' && at0) {
				e.preventDefault();
				const last = prev.items[prev.items.length - 1];
				// 分けてできた空の欄なら、欄ごと消して並びをつなげる
				if (u.type === 'text' && u.text === '') draft.text = removeEmptyLine(draft.text, u.start);
				void focusRowByItem(last.key, true);
				return;
			}
			if (prev?.type === 'row' && (e.key === 'ArrowLeft' ? at0 : e.key === 'ArrowUp' && !el.value.slice(0, el.selectionStart).includes('\n'))) {
				e.preventDefault();
				return focusRow(prev.key, prev.items.length);
			}
			if (next?.type === 'row' && (e.key === 'ArrowRight' ? atEnd : e.key === 'ArrowDown' && !el.value.slice(el.selectionEnd).includes('\n'))) {
				e.preventDefault();
				return focusRow(next.key, 0);
			}
		}
		onKeydown(e);
	}

	/** 何も書かずに離れた空の欄（並びの間・前後）は消す。投稿欄の中のボタンへ移ったとき（添付など）は残す */
	function onSegFocusOut(key: string) {
		setTimeout(() => {
			const active = formEl?.ownerDocument.activeElement;
			if (active && formEl?.contains(active) && !(active as HTMLElement).matches('textarea.seg, .holder')) return;
			const ui = units.findIndex((x) => x.key === key);
			const u = units[ui];
			if (!u || u.type !== 'text' || u.text !== '' || units.length < 2) return;
			if (active instanceof HTMLTextAreaElement && active.dataset.key === key) return;
			if (units[ui - 1]?.type !== 'row' && units[ui + 1]?.type !== 'row') return;
			draft.text = removeEmptyLine(draft.text, u.start);
		}, 0);
	}

	function onBlockPaste(e: ClipboardEvent) {
		const files = pastedMedia(e.clipboardData);
		if (draft.poll) return;
		if (files.length > 0) {
			e.preventDefault();
			readCaret();
			const url = files.length === 1 && files[0].type === 'image/png' ? pastedImageUrl(e.clipboardData) : undefined;
			if (url) void fetchAnimatedOriginal(url).then((original) => attachHere([original ?? files[0]]));
			else attachHere(files);
			return;
		}
		const pasted = e.clipboardData?.getData('text/plain') ?? '';
		const parts = splitPasted(pasted, (u) => !!urlMediaType(u));
		if (!parts.some((p) => p.type !== 'text') || !textarea) return;
		e.preventDefault();
		let insertion = '';
		const refs = [];
		for (const [i, p] of parts.entries()) {
			if (p.type === 'text') {
				// 挟む部品の前後の空白・改行は詰める（部品は1行をまるごと使うので）
				let text = p.text;
				if (i > 0) text = text.replace(/^\s+/, '');
				if (i < parts.length - 1) text = text.replace(/\s+$/, '');
				insertion += text;
			}
			else if (p.type === 'raw') insertion += rawMark(p.text);
			else {
				const ref = extractQuoteRefs(`nostr:${p.bech}`).refs[0];
				if (!ref) continue;
				refs.push(ref);
				insertion += quoteMark(ref.id);
			}
		}
		const start = textarea.selectionStart + segOffset();
		const end = textarea.selectionEnd + segOffset();
		const res = insertAt(draft.text.slice(0, start) + draft.text.slice(end), start, insertion);
		addQuoteRefs(refs);
		draft.text = res.text;
		void focusText(res.caret);
	}

	function unwrap(it: BlockItem & { kind: 'r' }) {
		const r = unwrapRaw(draft.text, it.key, it.text);
		draft.text = r.text;
		if (r.caret >= 0) void focusText(r.caret);
	}

	function naddrPointer(text: string) {
		const p = decodePointer(text.replace(/^nostr:/, ''));
		return p?.type === 'address' ? p : undefined;
	}

	// 文の欄の高さを中身に合わせる（描き直したあと）
	$effect(() => {
		void draft.text;
		void units;
		void tick().then(() => textEls().forEach(autoGrow));
	});
</script>

{#snippet mediaThumb(a: (typeof draft.media)[number])}
	{@const size = sizeChange(a.originalSize, a.processedSize)}
	{@const hasAlt = altOf(a) !== ''}
	<li
		class:error={a.status === 'error'}
		title={a.error ??
			(a.status === 'processing'
				? t.composer.mediaShrinking
				: t.composer.mediaTip(a.name, size.long, a.status === 'uploading'))}
	>
		<!-- 押すと大きく出す（添付したものを前後に送れる。動画はそこで再生できる） -->
		<button
			type="button"
			class="open"
			aria-label={t.composer.mediaOpen(a.name)}
			onclick={() => viewAttachment(a.id)}
		>
			{#if a.kind === 'video'}
				<!-- 動画は最初のコマを出す（音は出さない） -->
				<video src={a.preview} muted playsinline preload="metadata" aria-hidden="true"></video>
				<span class="kind" aria-hidden="true"><Icon name="video" size={12} /></span>
			{:else}
				<img src={a.preview} alt="" />
			{/if}
		</button>
		{#if a.status !== 'done'}
			<span class="status" role="status"
				>{a.status === 'processing' && a.progress !== undefined
					? t.composer.mediaShrinkProgress(Math.round(a.progress * 100))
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
			aria-label={hasAlt ? t.composer.altEdit(a.name) : t.composer.altWrite(a.name)}
			title={hasAlt ? altOf(a) : t.composer.altWriteTip}
			onclick={() => openAlt(a.id)}>{hasAlt ? 'ALT✓' : 'ALT'}</button
		>
		<button type="button" class="remove" aria-label={t.composer.mediaRemove(a.name)} onclick={() => removeAttachment(a.id)}
			><Icon name="close" size={14} /></button
		>
	</li>
{/snippet}

<form
	bind:this={formEl}
	class="form"
	class:fill
	onsubmit={(e) => {
		e.preventDefault();
		send();
	}}
>
	<div class="body">
		{#if target.reply}
			<div class="context">
				<Icon name="reply-to" size={16} />
				<Avatar pubkey={target.reply.pubkey} size={18} />
				<span class="who">{displayName(target.reply.pubkey)}</span>
				<span class="text"><EmojiText text={summary(target.reply)} emojis={emojiMap(target.reply)} /></span>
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

		{#if composerMode.blocks}
			<!-- ブロックの書き方：文の欄と、画像・引用などの並びを交互に（src/lib/nostr/blocks.ts）。2026-12-03 試作 -->
			<div class="blocks">
				{#each units as u, ui (u.key)}
					{#if u.type === 'text'}
						<textarea
							class="seg"
							data-key={u.key}
							data-start={u.start}
							value={u.text}
							oninput={(e) => onSegInput(e, u)}
							onkeydown={(e) => onSegKey(e, ui)}
							onpaste={onBlockPaste}
							oncompositionstart={() => (composing = true)}
							oncompositionend={() => {
								composing = false;
								updateSuggest();
							}}
							onkeyup={(e) => {
								if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) updateSuggest();
							}}
							onclick={() => updateSuggest()}
							onfocus={(e) => {
								textarea = e.currentTarget;
								rowCaret = null;
								clearTimeout(blurTimer);
								readCaret();
							}}
							onblur={onTextareaBlur}
							onfocusout={() => onSegFocusOut(u.key)}
							placeholder={ui === 0 ? t.composer.textPlaceholder : ''}
							aria-label={ui === 0 ? t.composer.text : t.composer.textMore(units.slice(0, ui + 1).filter((x) => x.type === 'text').length)}
							rows="1"
						></textarea>
					{:else}
						{@const row = u}
						<div class="row" data-row-index={ui} role="group" aria-label={t.composer.row(row.items.length)}>
							<!-- 並びの中のカーソル。見えない入力欄で受ける（スマホでキーボードを出したままにするため） -->
							<textarea
								class="holder"
								value={ZW}
								rows="1"
								aria-label={t.composer.rowCaret}
								onkeydown={(e) => onHolderKey(e, ui)}
								oninput={(e) => onHolderInput(e, ui)}
								oncompositionend={(e) => onHolderInput(e, ui)}
								onfocus={(e) => {
									holderFocused = true;
									e.currentTarget.setSelectionRange(1, 1);
									if (rowCaret?.key !== row.key) focusRow(row.key, row.items.length);
								}}
								onblur={() => (holderFocused = false)}
							></textarea>
							<ul class="row-items media">
								{#each row.items as it, i (it.key)}
									<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
									<li
										class="gap"
										class:on={holderFocused && rowCaret?.key === row.key && rowCaret.index === i}
										aria-hidden="true"
										onpointerdown={(e) => e.preventDefault()}
										onclick={() => focusRow(row.key, i)}
									></li>
									{#if it.kind === 'm'}
										{@const a = draft.media.find((m) => m.id === it.id)}
										{#if a}{@render mediaThumb(a)}{/if}
									{:else if it.kind === 'q'}
										{@const q = target.quotes.find((x) => x.id === it.id)}
										{@const event = q ? quoteEvent(q) : undefined}
										<li class="card qcard" class:missing={!event && missingEvents.has(it.id)}>
											<span class="card-head">
												<Icon name="quote" size={14} />
												{#if event}
													<Avatar pubkey={event.pubkey} size={18} />
													<span class="who">{displayName(event.pubkey)}</span>
												{/if}
											</span>
											<span class="card-text"
												>{#if event}<EmojiText text={summary(event)} emojis={emojiMap(event)} />{:else if missingEvents.has(it.id)}{t.note
														.notFound}{:else}{t.common.loading}{/if}</span
											>
											<button type="button" class="remove" aria-label={t.composer.quoteRemove} title={t.composer.quoteRemove} onclick={() => removeItem(it)}
												><Icon name="close" size={14} /></button
											>
										</li>
									{:else}
										{@const media = urlMediaType(it.text)}
										{@const pointer = media ? undefined : naddrPointer(it.text)}
										<li class={media ? 'raw' : 'card raw-card'}>
											{#if media === 'video'}
												<video src={it.text} muted playsinline preload="metadata" aria-label={t.composer.rawVideo}></video>
											{:else if media}
												<img src={it.text} alt={t.composer.rawImage} referrerpolicy="no-referrer" />
											{:else if pointer}
												<div class="raw-embed"><NaddrEmbed {pointer} /></div>
											{:else}
												<span class="card-text">{it.text}</span>
											{/if}
											{#if media}<span class="raw-label" aria-hidden="true">{t.composer.rawLabel}</span>{/if}
											<span class="raw-tools">
												<button type="button" class="unwrap" aria-label={t.composer.rawUnwrap} title={t.composer.rawUnwrapTip} onclick={() => unwrap(it)}
													><Icon name="pencil" size={12} /></button
												>
												<button type="button" class="remove" aria-label={t.composer.rawRemove} title={t.composer.rawRemove} onclick={() => removeItem(it)}
													><Icon name="close" size={14} /></button
												>
											</span>
										</li>
									{/if}
								{/each}
								<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
								<li
									class="gap end"
									class:on={holderFocused && rowCaret?.key === row.key && rowCaret.index === row.items.length}
									aria-hidden="true"
									onpointerdown={(e) => e.preventDefault()}
									onclick={() => focusRow(row.key, row.items.length)}
								></li>
							</ul>
							<span class="row-move">
								<button
									type="button"
									aria-label={t.composer.rowUp}
									title={t.composer.rowUp}
									disabled={ui === 0}
									onclick={() => (draft.text = moveRow(draft.text, units, ui, -1))}>↑</button
								>
								<button
									type="button"
									aria-label={t.composer.rowDown}
									title={t.composer.rowDown}
									disabled={ui === units.length - 1}
									onclick={() => (draft.text = moveRow(draft.text, units, ui, 1))}>↓</button
								>
							</span>
						</div>
					{/if}
				{/each}
			</div>
			<p class="visually-hidden" aria-live="polite">{holderFocused ? blockStatus : ''}</p>
		{:else}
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
		{/if}

		{#if preview}
			<p class="preview" aria-label={t.composer.preview}>
				{#each preview as t, i (i)}{#if t.type === 'emoji'}<EmojiImage
							shortcode={t.name}
							url={t.emoji.url}
							address={t.emoji.address}
						/>{:else if t.type === 'mention'}<span class="mention">@{t.label}</span>{:else}{t.text}{/if}{/each}
			</p>
		{/if}

		<!-- 引用は送ると本文の下に付くので、本文の欄の下に出す（返信先は上のまま）。2026-12-02 -->
		{#if target.quotes.length > 0 && !composerMode.blocks}
			<div class="quotes" bind:this={quoteList}>
				{#each target.quotes as q, i (q.id)}
					{@const event = quoteEvent(q)}
					{@const missing = !event && missingEvents.has(q.id)}
					<div
						class="context"
						class:missing
						class:dragging={drag?.from === i}
						class:shifting={drag !== null}
						style:transform={quoteShift(i) ? `translateY(${quoteShift(i)}px)` : null}
					>
						{#if target.quotes.length > 1}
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
						{#if event}
							<Avatar pubkey={event.pubkey} size={18} />
							<span class="who">{displayName(event.pubkey)}</span>
							<span class="text"><EmojiText text={summary(event)} emojis={emojiMap(event)} /></span>
						{:else if missing}
							<span class="text">{t.note.notFound}</span>
						{:else}
							<span class="text">{t.common.loading}</span>
						{/if}
						<button type="button" class="remove" aria-label={t.composer.quoteRemove} title={t.composer.quoteRemove} onclick={() => removeQuote(q.id)}
							><Icon name="close" size={16} /></button
						>
					</div>
				{/each}
			</div>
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
			<div class="links" class:sep={target.quotes.length > 0} aria-label={t.composer.linkPreviews}>
				{#each links as { url, video, tweet } (url)}
					{#if video}<YouTube {video} />{:else if tweet}<Tweet post={tweet} />{:else}<LinkPreview {url} />{/if}
				{/each}
			</div>
		{/if}

		{#if draft.media.length > 0 && !composerMode.blocks}
			<ul class="media" class:sep={target.quotes.length > 0 && links.length === 0} aria-label={t.composer.media}>
				{#each draft.media as a (a.id)}
					{@render mediaThumb(a)}
				{/each}
			</ul>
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
		<span class="spacer"></span>
		<!-- 書き方の切り替え（試作）：押してあるときは画像・引用などを文の間に挟める。色だけでなく ✓ でも分かるように -->
		{#if !draft.poll}
			<button
				type="button"
				class="tool mode-toggle"
				class:on={composerMode.blocks}
				aria-pressed={composerMode.blocks}
				title={t.composer.blockModeTip}
				onclick={() => setBlockMode(!composerMode.blocks)}>{composerMode.blocks ? `${t.composer.blockMode}✓` : t.composer.blockMode}</button
			>
		{/if}
		{#if failed}
			<span class="hint error">{t.composer.removeFailed}</span>
		{:else if pending}
			<span class="hint">{t.composer.uploading}</span>
		{/if}
		<button type="submit" class="send" disabled={!canSend}>{draft.sending ? t.common.sending : t.composer.send}</button>
	</div>

	<input bind:this={fileInput} type="file" accept="image/*,video/*" multiple hidden onchange={onFiles} />
</form>

<Sheet bind:open={altOpen} title={altTarget?.kind === 'video' ? t.composer.altTitleVideo : t.composer.altTitleImage}>
	{#if altTarget}
		<div class="alt-edit">
			<div class="alt-row">
				{#if altTarget.kind === 'video'}
					<video class="alt-preview" src={altTarget.preview} muted playsinline preload="metadata" aria-hidden="true"></video>
				{:else}
					<img class="alt-preview" src={altTarget.preview} alt="" />
				{/if}
				<!-- svelte-ignore a11y_autofocus (開いたらすぐ書けるように) -->
				<textarea
					id="alt-text"
					aria-label={t.composer.altOf(altTarget.name)}
					aria-describedby="alt-hint"
					maxlength={ALT_MAX}
					placeholder={altTarget.kind === 'video' ? t.composer.altPlaceholderVideo : t.composer.altPlaceholderImage}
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
		border-radius: 8px;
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
		.context.shifting {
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
		border-radius: 8px;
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
	/* 引用と、画像・URL のプレビューの間の区切り（本文＋引用のまとまりと、添付のまとまりを分ける） */
	.sep {
		border-top: 1px solid var(--border-strong);
		padding-top: 0.5rem;
	}
	.links.sep {
		margin-top: 0.15rem;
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
		border-radius: 8px;
		overflow: hidden;
		border: 1px solid var(--border);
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
		border-radius: 8px;
		border: 1px solid var(--border);
		flex: none;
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
		border-radius: 8px;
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
		border-radius: 8px;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.tool.mode-toggle {
		white-space: nowrap;
		font-size: 0.78rem;
	}
	.tool.mode-toggle.on {
		color: var(--accent);
		background: var(--accent-soft);
		border-color: var(--accent);
	}
	/* ---- ブロックの書き方（2026-12-03 試作） ---- */
	.blocks {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		flex: none;
	}
	textarea.seg {
		/* 中身に合わせて伸びる（autoGrow）。最初の欄だけ少し高さを取る */
		height: auto;
		min-height: calc(1.5em + 0.9rem + 2px);
		overflow-y: hidden;
	}
	.blocks > textarea.seg:first-child {
		min-height: calc(4.5em + 0.9rem + 2px);
	}
	.row {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: 0.3rem;
		flex: none;
	}
	/* 並びの中のカーソルを受ける見えない入力欄（16px 未満だと iPhone で拡大される） */
	.holder {
		position: absolute;
		left: 0;
		top: 0;
		width: 1px;
		height: 1px;
		padding: 0;
		border: 0;
		opacity: 0;
		resize: none;
		overflow: hidden;
		font-size: 16px;
	}
	.row-items {
		flex: 1 1 auto;
		flex-wrap: wrap;
		align-items: stretch;
		row-gap: 0.4rem;
		gap: 0;
		min-width: 0;
		overflow: visible;
	}
	/* 画像の間のすき間。押すとそこにカーソル。カーソルがあるときは縦の線 */
	.row-items li.gap {
		width: 12px;
		height: auto;
		min-height: 60px;
		border: none;
		border-radius: 0;
		overflow: visible;
		cursor: text;
		position: relative;
	}
	.row-items li.gap.end {
		flex: 1 0 12px;
	}
	.row-items li.gap.on::after {
		content: '';
		position: absolute;
		left: 5px;
		top: 4px;
		bottom: 4px;
		width: 2px;
		background: var(--text);
		animation: caret-blink 1s steps(1) infinite;
	}
	@keyframes caret-blink {
		50% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.row-items li.gap.on::after {
			animation: none;
		}
	}
	.row-items li.card {
		flex: 1 1 14rem;
		width: auto;
		height: auto;
		max-width: 100%;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.35rem 1.9rem 0.4rem 0.55rem;
		background: var(--surface-2, var(--surface));
		font-size: 0.85rem;
		color: var(--muted);
	}
	.row-items li.card.missing {
		background: var(--warn-soft);
		color: var(--warn-text);
	}
	.card-head {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}
	.card-head .who {
		font-weight: 600;
		color: var(--text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.card-text {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
		color: var(--text);
	}
	.row-items li.raw img,
	.row-items li.raw video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.raw-label {
		position: absolute;
		left: 2px;
		bottom: 2px;
		font-size: 0.62rem;
		font-weight: 700;
		padding: 0 3px;
		border-radius: 4px;
		color: var(--text);
		background: var(--surface);
	}
	.raw-tools {
		position: absolute;
		top: 2px;
		right: 2px;
		display: flex;
		gap: 2px;
	}
	.raw-tools .remove {
		position: static;
	}
	.raw-card .raw-tools {
		position: absolute;
	}
	.unwrap {
		display: inline-grid;
		place-items: center;
		width: 20px;
		height: 20px;
		padding: 0;
		border: none;
		border-radius: 50%;
		color: #fff;
		background: rgb(0 0 0 / 0.55);
		cursor: pointer;
	}
	.raw-embed {
		max-height: 9rem;
		overflow: hidden;
		pointer-events: none;
	}
	.row-move {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		flex: none;
	}
	.row-move button {
		width: 30px;
		height: 28px;
		font: inherit;
		font-size: 0.85rem;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--muted);
		cursor: pointer;
	}
	.row-move button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.row-move button:focus-visible,
	.unwrap:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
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
		border-radius: 8px;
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
	.hint {
		font-size: 0.8rem;
		color: var(--muted);
		white-space: nowrap;
	}
	.hint.error {
		color: var(--danger);
	}
	.send {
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
</style>
