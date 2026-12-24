<script lang="ts">
	import { eventCache, missingEvents, requestEvent, retryEvents } from '../nostr/cache.svelte';
	import { inThreadView } from '../stores/threadView';
	import { untrack } from 'svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import { clock, absoluteTime, fullTime } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import NoteContent from './NoteContent.svelte';
	import ArticleCard from './ArticleCard.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import UserName from './UserName.svelte';
	import BridgeBadge from './BridgeBadge.svelte';
	import ReplyTo from './ReplyTo.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import ReactionTarget from './ReactionTarget.svelte';
	import { reactionEmoji as reactionEmojiOf } from '../nostr/tags';
	import { parsePoll } from '../nostr/poll';
	import Icon from './Icon.svelte';
	import ZapCard from './ZapCard.svelte';
	import ChannelCard from './ChannelCard.svelte';
	import { repostedEvent } from '../nostr/actions';
	import { summarizeKind } from '../nostr/kindSummary';
	import KindSummaryCard from './KindSummaryCard.svelte';
	import SfxCard from './SfxCard.svelte';
	import CalendarCard from './CalendarCard.svelte';
	import { parseCalendar } from '../nostr/calendar';
	import { sfxTypeOfEvent } from '../nostr/sfx';
	import ProfileCard from './ProfileCard.svelte';
	import EmbeddedNote from './EmbeddedNote.svelte';
	import QuoteActions from './QuoteActions.svelte';
	import { auth } from '../stores/auth.svelte';
	import { t } from '../i18n';

	let {
		id,
		relays = [],
		author,
		depth = 1,
		event: given,
		actions = false,
		flat = false,
		chain = 0
	}: {
		id: string;
		relays?: string[];
		author?: string;
		depth?: number;
		event?: NostrEvent;
		/** 名前の行に、引用先へのリアクション・リポストのボタンを出す（投稿の本文の引用だけ。2段目の引用には出さない） */
		actions?: boolean;
		/**
		 * リポスト・リアクションの対象として出す。これもリポスト・リアクションなら、枠を重ねずに
		 * 左の線でつないだ1行にする（段に数えず、元の投稿まで出す）
		 */
		flat?: boolean;
		/** リポスト・リアクションが何個続いたか（flat のとき）。続きすぎたら止める */
		chain?: number;
	} = $props();

	/** リポスト・リアクションが続くときは、何個まで続けてたどるか */
	const MAX_CHAIN = 5;

	// スレッド画面では、前に見つからなかった引用ももう一度探す（開くたびに1回）
	const fresh = inThreadView();
	let retried = '';
	$effect(() => {
		if (given) return;
		requestEvent(id, relays, author);
		if (fresh && retried !== id && untrack(() => missingEvents.has(id))) {
			retried = id;
			void retryEvents([{ id, relays, author }]);
		}
	});
	const event = $derived(given ?? eventCache.get(id));
	const repostInner = $derived(event?.kind === 6 || event?.kind === 16 ? repostedEvent(event) : undefined);
	/** リスト・暗号化されたものなど、本文をそのまま出さないもの */
	/** 画像・動画の投稿（kind:20・21・22）の題名 */
	const mediaTitle = $derived(
		event && [20, 21, 22].includes(event.kind) ? event.tags.find((t) => t[0] === 'title')?.[1]?.trim() : undefined
	);
	const summary = $derived(event ? summarizeKind(event) : undefined);
	/** カレンダーの予定（NIP-52）なら日時などを読んだもの */
	const calendar = $derived(event ? parseCalendar(event, clock.now) : undefined);
	const reactionEmoji = $derived(event?.kind === 7 ? reactionEmojiOf(event) : undefined);
	/** 中身（名前・本文）を出しているか。出していないとき（読み込み中・削除・ミュートなど）は、枠全体を1つのリンクにする */
	/** リポスト・リアクションの対象を出すか。続いているときは段の数ではなく、続いた数で止める */
	const showTarget = $derived(flat ? chain < MAX_CHAIN : depth < 2);
	const shown = $derived(!!event && !isDeleted(event) && !mutedPubkeys.has(event.pubkey));

	function openThread() {
		openView({ type: 'thread', id, relays });
	}

	/** 押しても投稿を開かない所：それぞれの動きがあるもの（Note と同じ） */
	const OWN_ACTION =
		'a, button, input, textarea, select, label, summary, video, audio, iframe, [role="button"], [role="link"], [tabindex], [popover], dialog, footer';

	// 中身を出しているときは、枠の中に名前・本文のボタンやリンクがあるので、枠をリンクにはしない（押せるものの入れ子になるため）。
	// ボタンやリンクではない所を押したら開き、キーボードでは時刻のボタンで開く（Note と同じ）
	function onEmbedClick(e: MouseEvent) {
		if (e.defaultPrevented) return;
		if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		const target = e.target;
		if (!(target instanceof Element)) return;
		const hit = target.closest(OWN_ACTION);
		if (hit && (e.currentTarget as Element).contains(hit)) return;
		// 外側の投稿（引用した投稿）のスレッドは開かない
		e.stopPropagation();
		if (window.getSelection()?.toString()) return;
		openThread();
	}
</script>

{#if event?.kind === 30023 && !isDeleted(event)}
	<ArticleCard {event} compact {relays} />
{:else if event?.kind === 7 && !isDeleted(event) && !mutedPubkeys.has(event.pubkey)}
	<!-- リアクション（kind:7）の引用：タイムラインと同じく「絵文字・アイコン・名前・時刻」の行と、その下に対象。
	     「がリアクション」は画面には出さない（左の絵文字で分かる）。読み上げ用に残す -->
	<!-- 名前が長くて行が埋まっても開けるように、時刻はボタン（キーボードでもここで開く）。枠のボタン・リンクではない所を押しても開く -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (キーボードでは時刻のボタンで開く) -->
	<div class={flat ? 'flat' : 'embed reaction'} onclick={onEmbedClick}>
		<div class="head" class:chained={flat}>
			<span class="mark"
				><ReactionContent
					content={event.content}
					emojiUrl={reactionEmoji?.url}
					emojiSet={reactionEmoji?.address}
					tappable
				/></span
			>
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} />
			<span class="visually-hidden">{t.note.reactedRead}</span>
			<button
				type="button"
				class="time"
				title={fullTime(event.created_at)}
				aria-label={t.note.timeOpenThreadLabel(absoluteTime(event.created_at, clock.now))}
				onclick={openThread}
				>{absoluteTime(event.created_at, clock.now)}</button
			>
		</div>
		{#if showTarget}
			<ReactionTarget {event} depth={depth + 1} chain={chain + 1} />
		{/if}
	</div>
{:else if (event?.kind === 6 || event?.kind === 16) && !isDeleted(event) && !mutedPubkeys.has(event.pubkey)}
	<!-- リポスト（kind:6・16）の引用：タイムラインと同じく「リポストの印・アイコン・名前・時刻」の行と、その下にリポストされたもの。
	     前は中身の JSON をそのまま本文に出していた。「がリポスト」は画面には出さない（左の印で分かる）。読み上げ用に残す -->
	<!-- 名前が長くて行が埋まっても開けるように、時刻はボタン（キーボードでもここで開く）。枠のボタン・リンクではない所を押しても開く -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (キーボードでは時刻のボタンで開く) -->
	<div class={flat ? 'flat' : 'embed reaction'} onclick={onEmbedClick}>
		<div class="head" class:chained={flat}>
			<span class="mark"><Icon name="repost" size="1.1em" /></span>
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} />
			<span class="visually-hidden">{t.note.repostedRead}</span>
			<button
				type="button"
				class="time"
				title={fullTime(event.created_at)}
				aria-label={t.note.timeOpenThreadLabel(absoluteTime(event.created_at, clock.now))}
				onclick={openThread}
				>{absoluteTime(event.created_at, clock.now)}</button
			>
		</div>
		{#if showTarget}
			{#if repostInner}
				<EmbeddedNote id={repostInner.id} event={repostInner} depth={depth + 1} chain={chain + 1} flat />
			{:else}
				<!-- 中身が無い・壊れているときは e タグ（記事などは a タグ）から読み込む -->
				<ReactionTarget {event} depth={depth + 1} chain={chain + 1} />
			{/if}
		{/if}
	</div>
{:else if event?.kind === 9735 || event?.kind === 9734}
	<!-- zap の受領書（kind:9735）・ザップリクエスト（kind:9734）の引用：⚡金額 送った人 → 受け取った人、コメント、zap された投稿。
	     受領書の作者はウォレットのサーバーなので、作者の名前では出さない -->
	<div class="embed zap"><ZapCard {event} {depth} /></div>
{:else if (event?.kind === 40 || event?.kind === 41) && shown}
	<!-- チャンネル（NIP-28）の作成・情報の更新の引用：中身の JSON ではなく、チャンネルの画像・名前・説明のカード -->
	<ChannelCard {event} {relays} />
{:else if event?.kind === 0 && shown}
	<!-- プロフィール（kind:0）の引用：JSON ではなく、アイコン・名前・自己紹介のカード -->
	<ProfileCard {event} />
{:else if shown && event && calendar}
	<!-- カレンダーの予定（NIP-52 kind:31922・31923）：説明文だけでなく、日めくりの札・題名・日時・場所のカード -->
	<CalendarCard {event} info={calendar} {relays} />
{:else if shown && event && sfxTypeOfEvent(event)}
	<!-- nokakoi の曲・効果音パック：JSON ではなく鳴らせるカード -->
	<SfxCard {event} />
{:else if shown && event && summary}
	<!-- リスト・暗号化されたメッセージなど：中身の代わりに種類と件数 -->
	<KindSummaryCard {event} {summary} />
{:else if shown && event}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (キーボードでは時刻のボタンで開く) -->
	<div class="embed" class:chain-end={flat} onclick={onEmbedClick}>
		<div class="head">
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} full />
			<button
				type="button"
				class="time"
				title={fullTime(event.created_at)}
				aria-label={t.note.timeOpenThreadLabel(absoluteTime(event.created_at, clock.now))}
				onclick={openThread}
				>{absoluteTime(event.created_at, clock.now)}</button
			>
			{#if actions && depth === 1 && auth.pubkey}<QuoteActions {event} />{/if}
		</div>
		<BridgeBadge {event} />
		<!-- 引用先がリプライ・コメントなら、タイムラインと同じ「↩ @名前 へのリプライ」の行 -->
		<ReplyTo {event} />
		{#if mediaTitle}<p class="media-title">{mediaTitle}</p>{/if}
		<div class="body"><NoteContent {event} {depth} /></div>
		{#if event.kind === 1068}
			<!-- 投票（NIP-88）。選択肢は開いた先で -->
			<p class="poll-hint"><Icon name="poll" size="1em" /> {t.note.pollHint(parsePoll(event).options.length)}</p>
		{/if}
	</div>
{:else}
<div
	class="embed"
	role="link"
	tabindex="0"
	onclick={(e) => {
		e.stopPropagation();
		openThread();
	}}
	onkeydown={(e) => {
		if (e.key === 'Enter') openThread();
	}}
>
	{#if event && isDeleted(event)}
		<span class="muted">{t.note.deleted}</span>
	{:else if event && mutedPubkeys.has(event.pubkey)}
		<span class="muted">{t.note.muted}</span>
	{:else if missingEvents.has(id)}
		<span class="muted">{t.note.notFound}</span>
	{:else}
		<span class="muted">{t.note.loading}</span>
	{/if}
</div>
{/if}

<style>
	.embed {
		display: block;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		cursor: pointer;
		white-space: normal;
		font-size: 0.92em;
	}
	.media-title {
		margin: 0 0 0.1rem;
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.poll-hint {
		margin: 0.25rem 0 0;
		color: var(--muted);
		font-size: 0.85em;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		margin-bottom: 0.2rem;
	}
	.time {
		all: unset;
		margin-left: auto;
		flex: none;
		color: var(--muted);
		font-size: 0.8em;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	.time:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* 引用先は高さで切らず全部出す（横にはみ出すものだけ隠す） */
	.body {
		overflow: hidden;
	}
	.muted {
		color: var(--muted);
	}
	.zap {
		cursor: default;
	}
	/* リポスト・リアクションが続くとき：枠を重ねず、左の線でつないだ行にする。元の投稿の枠は線の外（左端）に揃える */
	.flat {
		margin: 0.15rem 0 0;
	}
	/* リポストが続いたあとの元の投稿：線の行より少しだけ右に寄せる */
	.chain-end {
		margin-left: 0.6rem;
	}
	.chained {
		padding-left: 0.55rem;
		border-left: 2px solid var(--border-strong);
		margin-bottom: 0;
	}
	/* リポストの印・付けたリアクション。タイムラインと同じく、アイコンの左に出す */
	.mark {
		display: inline-flex;
		align-items: center;
		flex: none;
		max-width: 40%;
		color: var(--muted);
		margin-right: 0.15rem;
	}
	.mark :global(.custom-emoji) {
		height: 1.3em;
		max-width: 100%;
	}
</style>
