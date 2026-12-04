<script lang="ts">
	import { copyOkraLink } from '../stores/okraLink';
	import { repost, repostedEvent } from '../nostr/actions';
	import { undoRepost } from '../stores/reactionRepost';
	import { channels, loadChannel, type ChannelInfo } from '../nostr/channels.svelte';
	import { addressCache, addressKey, eventCache, putEvent, requestAddress, requestEvent } from '../nostr/cache.svelte';
	import { neventOf } from '../nostr/nip19';
	import { channelRef, clientName, replyAuthorHint, replyInfo } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { auth } from '../stores/auth.svelte';
	import { openQuote, openReply } from '../stores/composer.svelte';
	import { openView } from '../stores/nav.svelte';
	import { clock, errorText, fullTime, absoluteTime, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import BridgeBadge from './BridgeBadge.svelte';
	import ArticleCard from './ArticleCard.svelte';
	import EmbeddedNote from './EmbeddedNote.svelte';
	import EventMenu from './EventMenu.svelte';
	import NaddrEmbed from './NaddrEmbed.svelte';
	import { parseAddress } from '../nostr/article';
	import NoteContent from './NoteContent.svelte';
	import Collapsible from './Collapsible.svelte';
	import ReactionSummary from './ReactionSummary.svelte';
	import ActivityActions from './ActivityActions.svelte';
	import UserName from './UserName.svelte';
	import Note from './Note.svelte';
	import CommentTarget from './CommentTarget.svelte';
	import { deleteEvents, isDeleted } from '../nostr/deletions.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { mutedPubkeys, mutedThreads, muteState } from '../nostr/mutes.svelte';
	import { threadRootOf } from '../nostr/mutelist';
	import { muteThread, muteUser, unmuteThread, unmuteUser } from '../stores/mute';
	import { reactionEmoji as reactionEmojiOf } from '../nostr/tags';
	import ReactionContent from './ReactionContent.svelte';
	import ReactionTarget from './ReactionTarget.svelte';
	import ZapCard from './ZapCard.svelte';
	import UserStatus from './UserStatus.svelte';
	import PopupMenu from './PopupMenu.svelte';
	import MenuItem from './MenuItem.svelte';
	import MenuSection from './MenuSection.svelte';
	import { timelineSourceGetter } from '../stores/timelineSource';
	import { addMyRepost, reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { isPinnedByMe, myPins, setPinned } from '../nostr/pins.svelte';
	import BookmarkMenuItems from './BookmarkMenuItems.svelte';
	import PollView from './PollView.svelte';
	import { t } from '../i18n';

	let {
		event,
		channel,
		highlight = false,
		full = false
	}: {
		event: NostrEvent;
		channel?: ChannelInfo;
		highlight?: boolean;
		/**
		 * スレッド画面で開いた投稿そのもの。長くても畳まずに全部出し、一覧（▽）を最初から開く。
		 * 押してもスレッドを開き直さない
		 */
		full?: boolean;
	} = $props();

	const isRepost = $derived(event.kind === 6 || event.kind === 16);
	const inner = $derived(isRepost ? repostedEvent(event) : undefined);
	const innerId = $derived(isRepost ? event.tags.find((t) => t[0] === 'e')?.[1] : undefined);
	// 記事などのリポスト（kind:16）は a タグで最新版を引く
	const innerAddress = $derived.by(() => {
		if (!isRepost) return undefined;
		const a = event.tags.find((t) => t[0] === 'a' && t[1]);
		const parsed = a ? parseAddress(a[1]) : undefined;
		return parsed ? { type: 'address' as const, ...parsed, relays: a?.[2] ? [a[2]] : [] } : undefined;
	});
	$effect(() => {
		if (inner) putEvent(inner);
	});
	// a タグで引いた記事（kind:30023）は、ふつうの投稿と同じ形（ArticleCard）で出す。
	// 取れるまでと、見つからない・削除された・ミュートしている人のもの・記事以外（アプリのリリースなど）は引用の枠（NaddrEmbed）
	$effect(() => {
		const p = innerAddress;
		if (p && !inner) requestAddress(p.kind, p.pubkey, p.identifier, p.relays);
	});
	const innerArticle = $derived.by(() => {
		const p = innerAddress;
		if (!p || inner) return undefined;
		const e = addressCache.get(addressKey(p.kind, p.pubkey, p.identifier));
		return e && e.kind === 30023 && !isDeleted(e) && !mutedPubkeys.has(e.pubkey) ? e : undefined;
	});
	// content が空のリポスト（kind:6 に多い）は、e タグの ID で取ってきた元の投稿を
	// ふつうの投稿と同じ大きさで出す。取れるまでと、見つからない・削除された・
	// ミュートしている人のものは、引用の枠（EmbeddedNote）でその旨を出す
	const fetched = $derived.by(() => {
		if (inner || innerAddress || !innerId) return undefined;
		const e = eventCache.get(innerId);
		return e && !isDeleted(e) && !mutedPubkeys.has(e.pubkey) ? e : undefined;
	});

	// チャンネルへの書き込み（kind:42）をホームなどで出すときは、どのチャンネルかを添える
	const channelPointer = $derived(event.kind === 42 && !channel ? channelRef(event) : undefined);
	$effect(() => {
		const p = channelPointer;
		if (p) void loadChannel(p.id, p.relay ? [p.relay] : []);
	});
	const ownChannel = $derived(channel ?? (channelPointer ? channels.get(channelPointer.id) : undefined));

	function openChannel() {
		const p = channelPointer;
		if (p) openView({ type: 'channel', id: p.id, relays: p.relay ? [p.relay] : [] });
	}

	const reply = $derived(event.kind === 1 ? replyInfo(event).reply : undefined);
	// 送ったクライアントの名前（NIP-89 の client タグ）。カードの右下（ボタンの行の下）に「via 〇〇」で出す。
	// リポストは、リポストした人の行（上の行）の時刻の左に出す（右下は中の投稿の via になるため）
	const via = $derived(clientName(event));
	const mine = $derived(!!auth.pubkey && event.pubkey === auth.pubkey);
	// 自分がリポストした投稿は、リポストのボタンに色を付ける（自分のリポストがタイムラインに出ていればそれも使う）
	$effect(() => {
		if (isRepost && mine) addMyRepost(event);
	});
	const reposted = $derived(!!auth.pubkey && !isRepost && repostedByMe(reactionKey(event)));
	const repostLabel = $derived(reposted ? t.note.repostQuoteDone : t.note.repostQuote);
	const deleted = $derived(isDeleted(event));
	// リプライできるのは kind:1（→kind:1）と kind:1111・投票の kind:1068（→NIP-22 の kind:1111）。チャンネルは kind:42
	const canReply = $derived(
		event.kind === 1 || event.kind === 1111 || event.kind === 1068 || (event.kind === 42 && !!ownChannel)
	);
	// 「その他」と「リポスト・引用」は、ボタンのそばに浮かせたメニュー（PopupMenu）で出す
	const uid = $props.id();
	let moreOpen = $state(false);
	let moreButton = $state<HTMLElement>();
	let repostButton = $state<HTMLElement>();
	// 「〜への返信」に出す人。p タグ（NIP-10）が無い返信もあるので、そのときは
	// 返信先の e タグの5番目の値（作者）、それも無ければ手元にある返信先の投稿の作者にする
	const replyTo = $derived.by(() => {
		const ps = [...new Set(event.tags.filter((t) => t[0] === 'p' && t[1]).map((t) => t[1]))];
		if (ps.length > 0) return ps.slice(0, 3);
		if (!reply) return [];
		const author = replyAuthorHint(event) ?? eventCache.get(reply)?.pubkey;
		return author ? [author] : [];
	});
	let menuOpen = $state(false);

	// ミュート（「⋯」から）。スレッドは最初の投稿の ID で登録する
	const canMuteThread = $derived(event.kind === 1 || event.kind === 1111);
	const threadRoot = $derived(threadRootOf(event));
	const userMuted = $derived(mutedPubkeys.has(event.pubkey));
	const threadMuted = $derived(mutedThreads.has(threadRoot));

	function toggleUserMute() {
		moreOpen = false;
		void (userMuted ? unmuteUser(event.pubkey) : muteUser(event.pubkey));
	}

	function toggleThreadMute() {
		moreOpen = false;
		void (threadMuted ? unmuteThread(threadRoot) : muteThread(threadRoot));
	}

	const reactionEmoji = $derived(event.kind === 7 ? reactionEmojiOf(event) : undefined);
	// リポスト・リアクションのカードの「その他」の「リアクション・リポスト一覧」（そのリポスト・リアクションそのものへの反応）
	let activityOpen = $state(false);
	// リアクションの対象（最後の e タグ。NIP-25）。取れたら、ふつうの投稿と同じ形（ボタン付き）で出す。
	// 記事など（a タグ）・リアクションやリポストへのリアクション・取れないもの・削除やミュートしたものは引用の枠で出す
	const reactedTag = $derived(
		event.kind === 7 && !event.tags.some((t) => t[0] === 'a' && t[1])
			? event.tags.filter((t) => t[0] === 'e' && t[1]).at(-1)
			: undefined
	);
	$effect(() => {
		const t = reactedTag;
		if (!t) return;
		const author = t[4] || event.tags.filter((p) => p[0] === 'p' && p[1]).at(-1)?.[1];
		requestEvent(t[1], t[2]?.startsWith('wss://') ? [t[2]] : [], author);
	});
	const reactedNote = $derived.by(() => {
		const e = reactedTag ? eventCache.get(reactedTag[1]) : undefined;
		if (!e || isDeleted(e) || mutedPubkeys.has(e.pubkey)) return undefined;
		return [7, 6, 16, 30023].includes(e.kind) ? undefined : e;
	});

	// 前後のタイムライン：この投稿が出ているタイムライン（タブ・画面が知らせる。分からなければホーム）で出す
	const timelineSource = timelineSourceGetter();
	function openAround() {
		putEvent(event);
		openView({ type: 'around', id: event.id, at: event.created_at, source: $state.snapshot(timelineSource()) });
	}

	function openThread() {
		openView({ type: 'thread', id: event.id });
	}

	/** 押してもスレッドを開かない所：それぞれの動きがあるもの（ボタン・リンク・入力欄・動画・引用の枠・メニュー）と、ボタンの行 */
	const OWN_ACTION =
		'a, button, input, textarea, select, label, summary, video, audio, iframe, [role="button"], [role="link"], [tabindex], [popover], dialog, footer';

	// 投稿の、ボタンやリンクではない所（本文・余白）を押したらスレッドを開く（Twitter と同じ）。
	// キーボードでは時刻のボタンで開ける。ボタンの行は、ボタンを押しそこねたときに画面が移らないように外す。
	// 文字を選んだとき（ドラッグして離したときも click が来る）と、新しいタブで開く操作では開かない
	function onCardClick(e: MouseEvent) {
		if (full || e.defaultPrevented) return;
		if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		const target = e.target;
		if (!(target instanceof Element)) return;
		const hit = target.closest(OWN_ACTION);
		if (hit && (e.currentTarget as Element).contains(hit)) return;
		if (window.getSelection()?.toString()) return;
		openThread();
	}

	async function doRepost() {
		menuOpen = false;
		try {
			await repost(event);
			toast(event.kind === 7 ? t.note.toastReactionReposted : t.note.toastReposted);
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function remove() {
		moreOpen = false;
		const label = isRepost ? t.note.whatRepost : event.kind === 7 ? t.note.whatReaction : t.note.whatNote;
		// 付けたもの（リポスト・リアクション）は「取り消す」、書いたもの（投稿）は「削除」
		const undo = isRepost || event.kind === 7;
		const ok = await confirmAction({
			title: undo ? t.note.confirmUndoTitle(label) : t.note.confirmDeleteTitle(label),
			message: t.common.deleteRequestMessage,
			okLabel: undo ? t.common.undo : t.note.confirmDeleteOk,
			danger: true
		});
		if (!ok) return;
		try {
			await deleteEvents([event]);
			toast(undo ? t.note.toastUndone(label) : t.note.toastDeleted(label));
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	// プロフィールのピン留め（NIP-51 kind:10001。kind:1 の投稿。ほかの人の投稿もピン留めできる）
	const canPin = $derived(!!auth.pubkey && event.kind === 1);
	const pinned = $derived(canPin && isPinnedByMe(event.id));

	async function togglePin() {
		moreOpen = false;
		const unpin = pinned;
		try {
			await setPinned(event, !unpin);
			toast(unpin ? t.note.toastUnpinned : t.note.toastPinned);
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function copyLink() {
		moreOpen = false;
		try {
			await navigator.clipboard.writeText(`nostr:${neventOf(event)}`);
			toast(t.common.toastIdCopied('nevent'));
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}
</script>

<!-- via（クライアント名）。カードの右下。「その他」がボタンの行の右端なので、その下の行に右寄せで出す -->
{#snippet viaLine()}
	{#if via}<p class="via-line" title="via {via}">via {via}</p>{/if}
{/snippet}

<!-- リポスト・リアクションのカードの「その他」の先頭：そのリポスト・リアクションへの反応の一覧を開け閉めする -->
{#snippet activityMenuItem()}
	<MenuItem icon={activityOpen ? 'chevron-up' : 'chevron-down'} onclick={() => (activityOpen = !activityOpen)}
		>{activityOpen ? t.note.activityListClose : t.note.activityList}</MenuItem
	>
{/snippet}

<!-- ログインしていないとき（URL で開いて読むだけのとき）は「その他」の読むだけの項目だけ出す -->
{#snippet guestFooter()}
	<footer>
		<button
			bind:this={moreButton}
			type="button"
			class="more"
			aria-label={t.common.more}
			aria-expanded={moreOpen}
			popovertarget="{uid}-more"><Icon name="more" /></button
		>
		<PopupMenu id="{uid}-more" anchor={moreButton} bind:open={moreOpen} label={t.common.more}>
			<MenuItem icon="copy" onclick={copyLink}>{t.common.copyId('nevent')}</MenuItem>
			<MenuItem icon="link" onclick={() => copyOkraLink(neventOf(event))}>{t.common.copyOkraLink}</MenuItem>
			<MenuItem icon="code" onclick={() => showEventInfo(event)}>{t.common.eventInfo}</MenuItem>
		</PopupMenu>
	</footer>
{/snippet}

{#if deleted}
	<!-- 削除要求（NIP-09）が出ているものは出さない -->
{:else if event.kind === 30023}
	<ArticleCard {event} />
{:else if isRepost}
	<article class="note repost">
		<div class="repost-head">
			<Icon name="repost" size={16} />
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={18} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} />
			<!-- 「がリポスト」は画面には出さない（左のアイコンで分かる）。読み上げ用に残す -->
			<span class="visually-hidden">{t.note.repostedRead}</span>
			{#if via}<span class="via" title="via {via}">via {via}</span>{/if}
			<time title={fullTime(event.created_at)}>{absoluteTime(event.created_at, clock.now)}</time>
			{#if mine}
				<button type="button" class="undo" onclick={remove}>{t.common.undo}</button>
			{/if}
			<!-- リポスト（kind:6／16）そのものへのリポスト・リアクション。自分のリポストには出さない -->
			<ActivityActions {event} />
			<!-- リポスト（kind:6／16）そのものの ID と JSON・反応の一覧 -->
			<EventMenu {event} size={16} top={activityMenuItem} />
		</div>
		{#if activityOpen}<div class="activity-list"><ReactionSummary {event} part="list" bind:expanded={activityOpen} /></div>{/if}
		{#if inner}
			<Note event={inner} />
		{:else if innerArticle}
			<Note event={innerArticle} />
		{:else if innerAddress}
			<div class="repost-embed"><NaddrEmbed pointer={innerAddress} /></div>
		{:else if fetched}
			<Note event={fetched} />
		{:else if innerId}
			<div class="repost-embed">
				<EmbeddedNote
					id={innerId}
					relays={[event.tags.find((t) => t[0] === 'e')?.[2] ?? ''].filter(Boolean)}
					author={event.tags.find((t) => t[0] === 'p')?.[1]}
				/>
			</div>
		{/if}
	</article>
{:else if event.kind === 9735 || event.kind === 9734}
	<!-- zap の受領書（kind:9735）・ザップリクエスト（kind:9734）。引用から開いたときなど -->
	<article class="note zap-note" class:highlight><ZapCard {event} /></article>
{:else if event.kind === 7}
	<!-- リアクション（kind:7）。リアクションのリポスト（kind:16）の中身・プロフィールの「リアクション」タブ・スレッド画面で出る。
	     リポストと同じく「誰が何でリアクションしたか」の行の下に対象の投稿を出し、対象の投稿のボタンはその投稿に効くようにする。
	     リアクションそのもののリポスト・リアクションは、上の行の右の枠つきのボタンから（対象の投稿のボタンと形で見分ける）。
	     そのリアクションへの反応の一覧と取り消しは「その他」から -->
	<article class="note repost reaction-card" class:highlight>
		<div class="repost-head">
			<span class="reaction-mark"
				><ReactionContent
					content={event.content}
					emojiUrl={reactionEmoji?.url}
					emojiSet={reactionEmoji?.address}
					tappable
				/></span
			>
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={18} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} />
			<!-- 「がリアクション」は画面には出さない（左の絵文字で分かる）。読み上げ用に残す -->
			<span class="visually-hidden">{t.note.reactedRead}</span>
			{#if via}<span class="via" title="via {via}">via {via}</span>{/if}
			<time title={fullTime(event.created_at)}>{absoluteTime(event.created_at, clock.now)}</time>
			<ActivityActions {event} />
			<EventMenu {event} size={16} top={activityMenuItem}>
				{#if auth.pubkey}
					{#if mine}
						<!-- 取り消しは線で区切って一番下に（よく使う項目から離す） -->
						<MenuSection><MenuItem icon="trash" danger onclick={remove}>{t.common.undo}</MenuItem></MenuSection>
					{:else}
						<MenuItem icon="user-mute" disabled={muteState.busy} onclick={toggleUserMute}
							>{userMuted ? t.common.unmuteUser : t.common.muteUser}</MenuItem
						>
					{/if}
				{/if}
			</EventMenu>
		</div>
		{#if activityOpen}<div class="activity-list"><ReactionSummary {event} part="list" bind:expanded={activityOpen} /></div>{/if}
		{#if reactedNote}
			<Note event={reactedNote} />
		{:else}
			<div class="repost-embed"><ReactionTarget {event} /></div>
		{/if}
	</article>
{:else}
	<!-- 押すとスレッドを開く（onCardClick）。キーボードでは時刻のボタンで開けるので、article 自体はフォーカスさせない -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<article class="note" class:highlight class:tappable={!full} onclick={onCardClick}>
		<Avatar pubkey={event.pubkey} seenIn={event.id} size={40} link />
		<div class="main">
			<header>
				<UserName pubkey={event.pubkey} seenIn={event.id} full />
				<button
					type="button"
					class="time"
					title={fullTime(event.created_at)}
					aria-label={t.note.timeOpenThreadLabel(absoluteTime(event.created_at, clock.now))}
					onclick={openThread}
				>
					{absoluteTime(event.created_at, clock.now)}
				</button>
			</header>
			<!-- ブリッジ経由（Mastodon・Misskey・Bluesky など）なら、名前の行の下に元の SNS とサーバーの印 -->
			<BridgeBadge {event} />
			<UserStatus pubkey={event.pubkey} />
			{#if channelPointer}
				<button type="button" class="channel-chip" onclick={openChannel}>
					#{ownChannel?.name ?? t.note.channelFallback}
				</button>
			{/if}
			{#if event.kind === 1111}
				<CommentTarget {event} />
			{:else if reply}
				<!-- 名前はそれぞれプロフィールを開くボタンなので、全体をボタンにすると入れ子になる。
				     行のどこを押しても返信先を開き、キーボードでは「へのリプライ」のボタンで開く -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
				<div
					class="reply-to"
					onclick={(e) => {
						e.stopPropagation();
						openView({ type: 'thread', id: reply });
					}}
				>
					<Icon name="reply-to" size="1.1em" /> {#if replyTo.length > 0}{#each replyTo as pk, i (pk)}{#if i > 0}、{/if}<UserName pubkey={pk} at />{/each}
						<button type="button" class="reply-link">{t.note.replyTo}</button>{:else}<button type="button" class="reply-link"
							>{t.note.replyToNote}</button
						>{/if}
				</div>
			{/if}
			<Collapsible {full}><NoteContent {event} /></Collapsible>
			{#if event.kind === 1068}
				<!-- 投票（NIP-88）：本文が質問、その下に選択肢と結果 -->
				<PollView {event} />
			{/if}
			{#if auth.pubkey}
				<footer>
					{#if canReply}
						<button type="button" aria-label={t.note.reply} title={t.note.reply} onclick={() => openReply(event, ownChannel)}
							><Icon name="reply" /></button
						>
					{/if}
					<button
						bind:this={repostButton}
						type="button"
						class:reposted
						aria-label={repostLabel}
						title={repostLabel}
						aria-expanded={menuOpen}
						popovertarget="{uid}-repost"><Icon name="repost" /></button
					>
					<PopupMenu id="{uid}-repost" anchor={repostButton} bind:open={menuOpen} label={t.note.repostQuote}>
						<MenuItem icon="repost" onclick={doRepost}>{t.note.repost}</MenuItem>
						<MenuItem icon="quote" onclick={() => openQuote(event)}>{t.note.quote}</MenuItem>
						{#if reposted}
							<MenuSection><MenuItem icon="undo" danger onclick={() => undoRepost(event)}>{t.note.undoRepost}</MenuItem></MenuSection>
						{/if}
					</PopupMenu>
					<!-- 並びは「リプライ・リポスト・リアクション・zap・▽（一覧）」。zap は ReactionSummary がリアクションと ▽ の間に出す -->
					<ReactionSummary {event} zap open={full} />
					<button
						bind:this={moreButton}
						type="button"
						class="more"
						aria-label={t.common.more}
						aria-expanded={moreOpen}
						popovertarget="{uid}-more"><Icon name="more" /></button
					>
					<PopupMenu id="{uid}-more" anchor={moreButton} bind:open={moreOpen} label={t.common.more}>
						<MenuItem icon="around" onclick={openAround}>{t.note.around}</MenuItem>
						<MenuItem icon="copy" onclick={copyLink}>{t.common.copyId('nevent')}</MenuItem>
						<MenuItem icon="link" onclick={() => copyOkraLink(neventOf(event))}>{t.common.copyOkraLink}</MenuItem>
						<MenuItem icon="code" onclick={() => showEventInfo(event)}>{t.common.eventInfo}</MenuItem>
						{#if event.kind === 1}
							<!-- ブックマーク（NIP-51 kind:10003 の e タグは kind:1 の投稿） -->
							<BookmarkMenuItems {event} />
						{/if}
						{#if canPin}
							<MenuItem icon="pin" disabled={myPins.busy} onclick={togglePin}
								>{pinned ? t.note.unpin : t.note.pin}</MenuItem
							>
						{/if}
						{#if !mine || canMuteThread}
							<MenuSection title={t.common.muteSection}>
								{#if !mine}
									<MenuItem icon="user-mute" disabled={muteState.busy} onclick={toggleUserMute}
										>{userMuted ? t.common.unmuteUser : t.common.muteUser}</MenuItem
									>
								{/if}
								{#if canMuteThread}
									<MenuItem icon="mute" disabled={muteState.busy} onclick={toggleThreadMute}
										>{threadMuted ? t.common.unmuteThread : t.common.muteThread}</MenuItem
									>
								{/if}
							</MenuSection>
						{/if}
						{#if mine}
							<!-- 削除は線で区切って一番下に（よく使う項目から離す） -->
							<MenuSection><MenuItem icon="trash" danger onclick={remove}>{t.note.delete}</MenuItem></MenuSection>
						{/if}
					</PopupMenu>
				</footer>
			{:else}
				{@render guestFooter()}
			{/if}
			{@render viaLine()}
		</div>
	</article>
{/if}

<style>
	.note {
		display: flex;
		gap: 0.75rem;
		padding: 0.85rem 1rem 0.7rem;
		border-bottom: 1px solid var(--border);
		min-width: 0;
	}
	/* 押すとスレッドを開く投稿 */
	.note.tappable {
		cursor: pointer;
	}
	/* ボタンの行の隙間は押してもスレッドを開かない */
	.note.tappable footer {
		cursor: default;
	}
	/* スレッドなどで開いている投稿：薄い緑の面と、左端の太線（アクセント）で示す */
	.note.highlight {
		background: var(--accent-soft);
		box-shadow: inset 5px 0 0 var(--accent);
	}
	.repost {
		display: block;
		padding: 0.5rem 0 0;
	}
	.repost :global(.note) {
		border-bottom: none;
	}
	.repost-embed {
		padding: 0 1rem 0.5rem;
	}
	.zap-note {
		display: block;
		padding: 0.7rem 1rem;
	}
	.reaction-card.highlight {
		background: var(--accent-soft);
	}
	.reaction-card > .repost-embed {
		padding-top: 0.35rem;
	}
	/* 付けたリアクション（絵文字・カスタム絵文字）。リポストのアイコンの位置に出す */
	.reaction-mark {
		display: inline-flex;
		align-items: center;
		flex: none;
		max-width: 40%;
		color: var(--text);
		font-size: 1rem;
	}
	.reaction-mark :global(.custom-emoji) {
		height: 1.3rem;
		max-width: 100%;
	}
	.repost-head {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0 1rem;
		font-size: 0.85rem;
		color: var(--muted);
		min-width: 0;
	}
	/* リポスト・リアクションそのものへの反応の一覧（「その他」から開く）。名前の行と同じ左右の余白 */
	.activity-list {
		padding: 0 1rem 0.4rem;
	}
	.repost-head time {
		margin-left: auto;
		flex: none;
		font-variant-numeric: tabular-nums;
	}
	/* リポストの via は、リポストした人の行の時刻のすぐ左。縮めるのは名前の方で、via は長いときだけ決まった幅で切る */
	.repost-head .via {
		margin-left: auto;
		flex: none;
		max-width: 9em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.72rem;
	}
	.repost-head .via + time {
		margin-left: 0;
	}
	/* 投稿の via はカードの右下。長いときは見た目だけ「…」にする（文字列は切らない） */
	.via-line {
		margin: 0.1rem 0 0;
		text-align: right;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
		font-size: 0.72rem;
		line-height: 1.3;
	}
	.main {
		flex: 1;
		min-width: 0;
	}
	header {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		min-width: 0;
	}
	.time {
		all: unset;
		margin-left: auto;
		flex: none;
		color: var(--muted);
		font-size: var(--fs-s);
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	.reply-to {
		display: block;
		font-size: 0.8rem;
		color: var(--muted);
		cursor: pointer;
		margin: 0.1rem 0 0.2rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.reply-link {
		all: unset;
		cursor: pointer;
	}
	/* 行は1行で切る（overflow: hidden）ので、枠は内側に描く */
	.reply-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
		border-radius: 3px;
	}
	.time:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.reply-to :global(.name:focus-visible) {
		outline-offset: -2px;
		border-radius: 3px;
	}
	.reply-to :global(.name) {
		font-weight: 500;
	}
	.channel-chip {
		all: unset;
		display: inline-block;
		max-width: 100%;
		font-size: 0.78rem;
		color: var(--accent);
		background: var(--accent-soft);
		border-radius: 999px;
		padding: 0.05rem 0.55rem;
		margin: 0.1rem 0 0.25rem;
		cursor: pointer;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		box-sizing: border-box;
	}
	.channel-chip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	footer {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		margin-top: 0.35rem;
		flex-wrap: wrap;
	}
	footer > button {
		display: inline-flex;
		align-items: center;
		font: inherit;
		background: none;
		border: 1px solid transparent;
		border-radius: 999px;
		padding: 0.15rem 0.55rem;
		min-height: 32px;
		cursor: pointer;
		color: var(--muted);
	}
	footer > button:hover {
		background: var(--surface-2);
	}
	/* メニューを開いているボタン（どのメニューが開いているか分かるように） */
	footer > button[aria-expanded='true'] {
		background: var(--surface-2);
		border-color: var(--border-strong);
		color: var(--text);
	}
	/* 自分がリポストしたもの */
	footer > button.reposted {
		color: var(--accent);
		border-color: var(--accent);
	}
	footer > .more {
		margin-left: auto;
	}
	.undo {
		flex: none;
		white-space: nowrap;
		font: inherit;
		font-size: 0.75rem;
		padding: 0.05rem 0.5rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
</style>
