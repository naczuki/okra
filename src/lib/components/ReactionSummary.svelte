<script lang="ts">
	// 各ポストのリアクション：1タップでデフォルト、＋でピッカー、▽ でリアクション・リポスト・引用・zap の一覧。
	// 件数は最初は出さず、▽ を開いたときだけ取りに行く（通信量と初期表示の軽さのため）。
	// 投稿のボタンは「リプライ・リポスト・リアクション・zap・▽」、一覧の中は「リアクション・リポスト・引用・zap」の順
	import { deleteEvents, isDeleted } from '../nostr/deletions.svelte';
	import {
		fullyLoaded,
		groupReactions,
		loadQuotes,
		loadReposts,
		quotes,
		quotesLoaded,
		react,
		reactionKey,
		reactionGroupKey,
		reactions,
		reposts,
		repostsLoaded,
		sameReaction,
		trackMine,
		trackReactions
	} from '../nostr/reactions.svelte';
	import { session } from '../nostr/session.svelte';
	import { isTextMuted, mutedPubkeys } from '../nostr/mutes.svelte';
	import { emojiTags, reactionEmojiUrl, reactionEmoji as reactionEmojiOf } from '../nostr/tags';
	import { putEvent } from '../nostr/cache.svelte';
	import { previewText } from '../nostr/content';
	import { openView } from '../stores/nav.svelte';
	import EmojiText from './EmojiText.svelte';
	import { repostReaction } from '../stores/reactionRepost';
	import Icon from './Icon.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { onMount } from 'svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { clock, errorText, openPicker, absoluteTime, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import ReactionContent from './ReactionContent.svelte';
	import UserName from './UserName.svelte';
	import ZapButton from './ZapButton.svelte';
	import { afterReposts, elapsedLabel, loadAfterReposts } from '../nostr/afterRepost.svelte';
	import { inThreadView } from '../stores/threadView';
	import { t } from '../i18n';
	import {
		loadZaps,
		receiptInfo,
		requestZapVerification,
		zapReceipts,
		zapsLoaded,
		zapVerdict
	} from '../nostr/zaps.svelte';

	let {
		event,
		zap = false,
		open = false,
		part = 'all',
		expanded = $bindable(false),
		quoted = false,
		band = false
	}: {
		event: NostrEvent;
		/** リアクションと ▽ の間に zap のボタンを出す（投稿のボタン列で使う） */
		zap?: boolean;
		/** 一覧を最初から開いておく（スレッド画面で開いた投稿） */
		open?: boolean;
		/**
		 * 出す部分。all：ボタンと ▽ と一覧。buttons：リアクションのボタンだけ（▽ と一覧は出さない）。
		 * list：一覧だけ（開くのは expanded。リアクション・リポストの行の「その他」の「リアクション・リポスト一覧」から）
		 */
		part?: 'all' | 'buttons' | 'list';
		/** 一覧を開いているか（part="list" のとき、外から開け閉めする） */
		expanded?: boolean;
		/** 引用カードの名前の行に出す小さい形（▽ と zap は出さず、読み上げ名を「引用先に〜」にする） */
		quoted?: boolean;
		/**
		 * 一覧を、カード（枠・背景）ではなく投稿の下半分の帯として出す（投稿のボタン列で使う）。
		 * 帯の色と左右の広げ方は、外（Note）が --band-bg・--band-left・--band-right で決める
		 */
		band?: boolean;
	} = $props();

	const undoLabel = $derived(quoted ? t.embed.quotedUndo : t.reaction.undo);
	const sendLabel = $derived(quoted ? t.embed.quotedSendDefault : t.reaction.sendDefault);
	const pickLabel = $derived(quoted ? t.embed.quotedPickOther : t.reaction.pickOther);

	const key = $derived(reactionKey(event));
	const me = $derived(session.pubkey);

	// 自分のリアクションとリポストだけは先に調べる（「付けた」「リポストした」と分かるようにする）
	$effect(() => {
		if (me) trackMine(key, me);
	});

	let sending = $state(false);

	const list = $derived((reactions.get(key) ?? []).filter((e) => !isDeleted(e)));
	// 一覧と件数には、ミュートしているユーザーのものを出さない（自分のは 1 タップのボタン用に list に残す）
	// ミュートした単語（絵文字のショートコード・URL など）に当たるリアクションも出さない
	const shownList = $derived(list.filter((e) => !mutedPubkeys.has(e.pubkey) && !isTextMuted(e)));
	const groups = $derived(groupReactions(shownList));
	const repostList = $derived(
		(reposts.get(key) ?? []).filter((e) => !isDeleted(e) && !mutedPubkeys.has(e.pubkey))
	);
	const loaded = $derived(fullyLoaded.has(key));
	// 引用（NIP-18 の q タグ）。本文は1行の抜粋で出し、押すとその投稿を開く
	const quoteList = $derived(
		(quotes.get(key) ?? []).filter((e) => !isDeleted(e) && !mutedPubkeys.has(e.pubkey))
	);

	function openQuoting(e: NostrEvent) {
		putEvent(e);
		openView({ type: 'thread', id: e.id });
	}

	// スレッド画面では、リポストした人の「リポストの直後の投稿」を取れる（押したときだけ取る）
	const threadView = inThreadView();
	const afterLoading = $derived(repostList.some((r) => afterReposts.get(r.id)?.state === 'loading'));
	// まだ取っていないもの（あとから届いたリポストを含む）・返事が無かったものがあれば、ボタンを出す
	const afterPending = $derived(
		repostList.filter((r) => {
			const st = afterReposts.get(r.id)?.state;
			return st === undefined || st === 'failed';
		})
	);
	const afterTried = $derived(repostList.some((r) => afterReposts.has(r.id)));

	// ザップ（NIP-57 の受領書）。受け取り手の LNURL サーバーの nostrPubkey と照合する。
	// 合わないもの・確かめられないものも隠さず、印を付けて一覧の下に出す（合計と件数には入れない）
	const zapList = $derived(
		expanded ? (zapReceipts.get(key) ?? []).filter((e) => !mutedPubkeys.has(receiptInfo(e).sender)) : []
	);
	$effect(() => {
		for (const e of zapList) requestZapVerification(e);
	});
	const zapChecked = $derived(zapList.map((e) => ({ event: e, verdict: zapVerdict(e) })));
	const validZaps = $derived(zapChecked.filter((z) => z.verdict === 'ok').map((z) => z.event));
	const zapPending = $derived(zapChecked.filter((z) => z.verdict === 'pending').length);
	const flaggedZaps = $derived(zapChecked.filter((z) => z.verdict === 'bad' || z.verdict === 'unknown'));
	const zapTotal = $derived(
		validZaps.reduce((sum, e) => sum + Math.floor((receiptInfo(e).msats ?? 0) / 1000), 0)
	);
	const defaultReaction = $derived(session.appSettings.defaultReaction);
	const mine = $derived(me ? list.filter((e) => e.pubkey === me) : []);
	const myDefault = $derived(mine.filter((e) => sameReaction(e, defaultReaction)));
	// デフォルト以外のリアクションだけを付けているときは、1タップのボタンに付けたもの（一番新しいもの）を出す。
	// 押すと、それと見た目が同じ自分のリアクションを取り消す
	const myOther = $derived.by(() => {
		if (myDefault.length > 0 || mine.length === 0) return [];
		const latest = mine.reduce((a, b) => (b.created_at > a.created_at ? b : a));
		const k = reactionGroupKey(latest.content === '' ? '+' : latest.content, reactionEmojiUrl(latest));
		return mine.filter((e) => reactionGroupKey(e.content === '' ? '+' : e.content, reactionEmojiUrl(e)) === k);
	});
	/** 1タップのボタンが表しているもの（付けていれば押すと取り消す） */
	const myShown = $derived(myDefault.length > 0 ? myDefault : myOther);
	const shownReaction = $derived.by(() => {
		const r = myOther[0];
		if (!r) return { content: defaultReaction.content, emojiUrl: defaultReaction.emoji?.url };
		return { content: r.content === '' ? '+' : r.content, emojiUrl: reactionEmojiUrl(r) };
	});

	function setExpanded(value: boolean) {
		expanded = value;
	}
	// 一覧を開いたら取りに行く（外から開いたときも）
	$effect(() => {
		if (!expanded) return;
		trackReactions(key);
		void loadReposts(event);
		void loadQuotes(event);
		void loadZaps(event);
	});

	// スレッド画面で開いた投稿は、一覧を最初から開いて取りに行く
	onMount(() => {
		if (open) setExpanded(true);
	});

	function toggle(e: MouseEvent) {
		e.stopPropagation();
		setExpanded(!expanded);
	}

	// 1タップでデフォルトのリアクション。付けてあれば（デフォルト以外でも）取り消す
	async function sendDefault(e: MouseEvent) {
		e.stopPropagation();
		if (sending) return;
		if (myShown.length > 0) {
			await undo(myShown);
			return;
		}
		sending = true;
		try {
			await react(event, defaultReaction);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			sending = false;
		}
	}

	async function undo(targets: NostrEvent[]) {
		const ok = await confirmAction({
			title: t.reaction.confirmUndoTitle,
			message: t.common.deleteRequestMessage,
			okLabel: t.common.undo,
			danger: true
		});
		if (!ok) return;
		sending = true;
		try {
			await deleteEvents(targets);
			toast(t.reaction.toastUndone);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			sending = false;
		}
	}
</script>

{#if part !== 'list'}
<div class="summary" class:quoted>
	<span class="react-group" class:mine={myShown.length > 0}>
		<button
			type="button"
			class="react"
			class:sent={myShown.length > 0}
			aria-label={myShown.length > 0 ? undoLabel : sendLabel}
			title={myShown.length > 0 ? undoLabel : sendLabel}
			disabled={sending}
			onclick={sendDefault}
			><ReactionContent content={shownReaction.content} emojiUrl={shownReaction.emojiUrl} /></button
		><button
			type="button"
			class="pick"
			aria-label={pickLabel}
			title={pickLabel}
			onclick={(e) => {
				e.stopPropagation();
				openPicker(event);
			}}><Icon name="plus" size={16} /></button
		>
	</span>
	{#if zap && !quoted}<ZapButton {event} />{/if}
	{#if part === 'all' && !quoted}
		<button
			type="button"
			class="toggle"
			aria-expanded={expanded}
			aria-label={t.reaction.summary}
			title={t.reaction.summary}
			onclick={toggle}><Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} /></button
		>
	{/if}
</div>
{/if}

{#if expanded && part !== 'buttons'}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="breakdown" class:band onclick={(e) => e.stopPropagation()}>
		<section>
			<!-- 見出しは種類のアイコンと件数（読み上げ用に「リアクション」などを残す）。
			     届いた分から出す。取っている間の件数は途中のもので、同じ行に「読み込み中…」を出す（0件なら取り終えてから「0」） -->
			<div class="section-head">
				<h4>
					<Icon name="okra" size="1.1em" /><span class="visually-hidden">{t.reaction.headReaction}</span>
					{loaded || shownList.length > 0 ? shownList.length : ''}
				</h4>
				{#if !loaded}
					<p class="muted">{t.common.loading}</p>
				{/if}
			</div>
			<!-- 左の列に「絵文字＋数」、右の列に付けた人。2人目からは右の列にそろえて並べる -->
			<div class="groups">
				{#each groups as g (g.key)}
					<div class="group">
						<div class="group-head">
							<ReactionContent
								content={g.content}
								emojiUrl={g.emojiUrl}
								emojiSet={g.events.map((r) => reactionEmojiOf(r)?.address).find(Boolean)}
								tappable
							/>
							<span class="n">{g.events.length}</span>
						</div>
						<ul>
							{#each g.events as r (r.id)}
								<li>
									<Avatar pubkey={r.pubkey} seenIn={r.id} size={20} link />
									<UserName pubkey={r.pubkey} seenIn={r.id} />
									{#if r.pubkey === me}
										<button type="button" class="small danger" disabled={sending} onclick={() => undo([r])}>
											{t.common.undo}
										</button>
									{:else if me}
										<span class="row-actions">
											<!-- リアクション（kind:7）そのもののリポスト -->
											<button
												type="button"
												class="small"
												aria-label={t.reaction.repostThis}
												title={t.reaction.repostThis}
												onclick={() => repostReaction(r)}><Icon name="repost" size={15} /></button
											>
											<!-- リアクション（kind:7）そのものへのリアクション -->
											<button
												type="button"
												class="small"
												aria-label={t.reaction.reactToThis}
												title={t.reaction.reactToThis}
												onclick={() => openPicker(r)}><Icon name="smile-plus" size={16} /></button
											>
										</span>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
		</section>
		<section>
			<div class="section-head">
				<h4>
					<Icon name="repost" size="1.1em" /><span class="visually-hidden">{t.reaction.headRepost}</span>
					{reposts.has(key) ? repostList.length : ''}
				</h4>
				{#if !repostsLoaded.has(key)}
					<p class="muted">{t.common.loading}</p>
				{/if}
				{#if threadView && (afterLoading || afterPending.length > 0)}
					<button
						type="button"
						class="small"
						disabled={afterLoading}
						title={t.reaction.afterFetchTip}
						onclick={() => loadAfterReposts(afterPending)}
						>{afterLoading ? t.reaction.afterFetching : afterTried ? t.reaction.afterRefetch : t.reaction.afterFetch}</button
					>
				{/if}
			</div>
			<ul>
				{#each repostList as r (r.id)}
					{@const after = threadView ? afterReposts.get(r.id) : undefined}
					{#if after}
						<!-- 1行目にリポストした人と時刻、2行目にリポストの直後の投稿（押すとその投稿を開く） -->
						<li class="quote">
							<Avatar pubkey={r.pubkey} seenIn={r.id} size={20} link />
							<div class="quote-body">
								<div class="quote-head">
									<UserName pubkey={r.pubkey} seenIn={r.id} />
									<time class="muted">{absoluteTime(r.created_at, clock.now)}</time>
								</div>
								{#if after.state === 'found'}
									{@const next = after.event}
									{@const text = previewText(next)}
									<button
										type="button"
										class="quote-text"
										title={t.reaction.afterOpenTip(absoluteTime(next.created_at, clock.now))}
										onclick={() => openQuoting(next)}
									>
										<span class="after-gap">{elapsedLabel(next.created_at - r.created_at)}</span>
										{#if text}<EmojiText
												{text}
												emojis={Object.fromEntries(emojiTags(next).map((e) => [e.shortcode, e.url]))}
											/>{:else}<span class="muted">{t.common.noText}</span>{/if}
									</button>
								{:else}
									<p class="muted after-msg">
										{after.state === 'loading'
											? t.reaction.afterSearching
											: after.state === 'none'
												? t.reaction.afterNotFound
												: t.reaction.afterNoAnswer}
									</p>
								{/if}
							</div>
						</li>
					{:else}
						<li>
							<Avatar pubkey={r.pubkey} seenIn={r.id} size={20} link />
							<UserName pubkey={r.pubkey} seenIn={r.id} />
							<time class="muted">{absoluteTime(r.created_at, clock.now)}</time>
						</li>
					{/if}
				{/each}
			</ul>
		</section>
		<section>
			<div class="section-head">
				<h4>
					<Icon name="quote" size="1.1em" /><span class="visually-hidden">{t.reaction.headQuote}</span>
					{quotes.has(key) ? quoteList.length : ''}
				</h4>
				{#if !quotesLoaded.has(key)}
					<p class="muted">{t.common.loading}</p>
				{/if}
			</div>
			<ul>
				{#each quoteList as q (q.id)}
					{@const text = previewText(q)}
					<li class="quote">
						<Avatar pubkey={q.pubkey} size={20} link />
						<div class="quote-body">
							<div class="quote-head">
								<UserName pubkey={q.pubkey} />
								<time class="muted">{absoluteTime(q.created_at, clock.now)}</time>
							</div>
							<button type="button" class="quote-text" title={t.reaction.openQuote} onclick={() => openQuoting(q)}>
								{#if text}<EmojiText
										{text}
										emojis={Object.fromEntries(emojiTags(q).map((e) => [e.shortcode, e.url]))}
									/>{:else}<span class="muted">{t.common.noText}</span>{/if}
							</button>
						</div>
					</li>
				{/each}
			</ul>
		</section>
		<section>
			<div class="section-head">
				<h4>
					<Icon name="zap" size="1.1em" /><span class="visually-hidden">zap</span>
					{validZaps.length > 0 || (zapsLoaded.has(key) && zapPending === 0) ? validZaps.length : ''}
					{#if validZaps.length > 0}<span class="total">{t.reaction.zapTotal(zapTotal.toLocaleString())}</span>{/if}
				</h4>
				{#if !zapsLoaded.has(key) || zapPending > 0}
					<p class="muted">{t.common.loading}</p>
				{/if}
			</div>
			<ul>
				{#each validZaps as z (z.id)}
					{@const info = receiptInfo(z)}
					<li class="zap">
						<Avatar pubkey={info.sender} size={20} link />
						<UserName pubkey={info.sender} />
						<span class="sats"><Icon name="zap" size="1em" />{Math.floor((info.msats ?? 0) / 1000).toLocaleString()}</span>
						{#if info.comment}<span class="zap-comment">{info.comment}</span>{/if}
						<time class="muted">{absoluteTime(z.created_at, clock.now)}</time>
					</li>
				{/each}
			</ul>
			{#if flaggedZaps.length > 0}
				<ul class="flagged">
					{#each flaggedZaps as { event: z, verdict } (z.id)}
						{@const info = receiptInfo(z)}
						<li class="zap">
							<Avatar pubkey={info.sender} size={20} link />
							<UserName pubkey={info.sender} />
							<span class="sats"><Icon name="zap" size="1em" />{Math.floor((info.msats ?? 0) / 1000).toLocaleString()}</span>
							<!-- 色だけに頼らず、記号と文字で区別する -->
							{#if verdict === 'bad'}
								<span class="flag bad" title={t.zap.cardMismatchTip}><span aria-hidden="true">⚠ </span>{t.zap.cardMismatch}<span class="visually-hidden">（{t.zap.cardMismatchTip}）</span></span>
							{:else}
								<span class="flag" title={t.zap.cardUnknownTip}><span aria-hidden="true">? </span>{t.zap.cardUnknown}<span class="visually-hidden">（{t.zap.cardUnknownTip}）</span></span>
							{/if}
							{#if info.comment}<span class="zap-comment">{info.comment}</span>{/if}
							<time class="muted">{absoluteTime(z.created_at, clock.now)}</time>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
{/if}

<style>
	.summary {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-width: 0;
	}
	button {
		font: inherit;
		color: var(--muted);
		background: none;
		border: 1px solid transparent;
		border-radius: 999px;
		padding: 0.15rem 0.5rem;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		min-height: 32px;
	}
	button:hover {
		background: var(--surface-2);
	}
	button:disabled {
		opacity: 0.5;
	}
	.react-group {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--border);
		border-radius: 999px;
	}
	.react-group button {
		border: none;
		border-radius: 999px;
	}
	.react {
		padding-right: 0.25rem;
		filter: grayscale(0.6);
		opacity: 0.75;
	}
	.react.sent,
	.react:hover {
		filter: none;
		opacity: 1;
	}
	.react-group.mine {
		border-color: var(--accent);
	}
	.react :global(.custom-emoji) {
		height: 1.25em;
	}
	.pick {
		padding-left: 0.3rem;
	}
	.toggle {
		font-size: 0.8rem;
	}
	/* 引用カードの名前の行：外側の投稿と同じ見た目のまま小さくする */
	.quoted {
		flex: none;
		font-size: 0.85rem;
	}
	.quoted button {
		min-height: 28px;
		min-width: 28px;
		padding: 0 0.35rem;
		justify-content: center;
	}
	.breakdown {
		margin-top: 0.4rem;
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		display: grid;
		gap: 0.6rem;
		font-size: 0.9rem;
		width: 100%;
		/* 親（ポストの下のボタン列）の中で、ほかのボタンより後ろの行に出す */
		order: 1;
		flex-basis: 100%;
	}
	/* 投稿の下半分の帯：投稿の端から端まで、投稿よりほんの少し違う色で塗る。境目は細い線（色の差が小さいので）。
	   中身は名前の列にそろえる（左を --band-left だけ空ける） */
	.breakdown.band {
		border: none;
		border-top: 1px solid var(--band-line, var(--border));
		border-radius: 0;
		background: var(--band-bg, var(--surface-2));
		gap: 0.5rem;
		margin: 0.45rem calc(-1 * var(--band-right, 0px)) 0 calc(-1 * var(--band-left, 0px));
		padding: 0.5rem var(--band-right, 0.6rem) 0.6rem var(--band-left, 0.6rem);
		/* ボタンの行（flex）の中で、左右に広げたぶんも幅に入れる */
		width: auto;
		flex-basis: calc(100% + var(--band-left, 0px) + var(--band-right, 0px));
		box-sizing: border-box;
	}
	h4 {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.groups {
		margin-top: 0.3rem;
		display: grid;
		grid-template-columns: minmax(2.8em, max-content) minmax(0, 1fr);
		column-gap: 0.6rem;
		row-gap: 0.45rem;
	}
	/* 絵文字の列の幅をすべてのグループでそろえる */
	.group {
		display: contents;
	}
	.group-head {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 600;
		min-height: 28px;
		align-self: start;
		white-space: nowrap;
	}
	.group-head :global(.reaction-text) {
		max-width: 6em;
	}
	.group-head :global(.custom-emoji) {
		height: 1.4em;
	}
	.groups ul {
		margin: 0;
	}
	.groups li {
		min-height: 28px;
	}
	.n {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	ul {
		list-style: none;
		margin: 0.3rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.2rem;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}
	li > :last-child:is(button, time, .row-actions) {
		margin-left: auto;
		flex: none;
	}
	.row-actions {
		display: inline-flex;
		gap: 0.25rem;
	}
	.small {
		font-size: 0.8rem;
		min-height: 28px;
		border-color: var(--border);
	}
	.small.danger {
		color: var(--danger);
		border-color: var(--danger);
	}
	.muted {
		color: var(--muted);
		margin: 0;
		font-size: 0.85rem;
	}
	.total {
		font-weight: 400;
	}
	.sats {
		display: inline-flex;
		align-items: center;
		gap: 0.1rem;
		flex: none;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--warn-text);
	}
	.zap-comment {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
		font-size: 0.85rem;
	}
	/* 確かめられなかった・合わなかった zap。金額は合計に入れないので色を落とす */
	.flagged .sats {
		color: var(--muted);
	}
	.flag {
		flex: none;
		font-size: 0.72rem;
		border-radius: 999px;
		padding: 0 0.45rem;
		border: 1px solid var(--border-strong);
		color: var(--muted);
		white-space: nowrap;
	}
	.flag.bad {
		border-color: var(--warn);
		background: var(--warn-soft);
		color: var(--warn-text);
	}
	/* 引用：1行目に名前と時刻、2行目に本文の抜粋（押すとその投稿を開く） */
	.quote {
		align-items: flex-start;
	}
	.quote-body {
		flex: 1;
		min-width: 0;
	}
	.quote-head {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
		min-height: 20px;
	}
	.quote-head time {
		margin-left: auto;
		flex: none;
	}
	.quote-text {
		display: block;
		width: 100%;
		min-height: 0;
		padding: 0.1rem 0 0;
		border: none;
		border-radius: 0;
		text-align: left;
		color: var(--text);
		font-size: 0.85rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.quote-text:hover {
		background: none;
		text-decoration: underline;
	}
	.quote-text:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.quote-text :global(.custom-emoji) {
		height: 1.2em;
		vertical-align: middle;
	}
	/* 各欄の見出しの行：種類のアイコンと件数、「読み込み中…」、（リポストは）「直後の投稿を取得」 */
	.section-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.2rem 0.5rem;
		min-height: 24px;
	}
	/* 0件の欄は見出しの行だけにする（空の一覧の余白を取らない） */
	.groups:empty,
	ul:empty {
		display: none;
	}
	.section-head button {
		margin-left: auto;
	}
	.after-gap {
		color: var(--muted);
		margin-right: 0.35em;
		font-variant-numeric: tabular-nums;
	}
	.after-msg {
		padding-top: 0.1rem;
		font-size: 0.82rem;
	}
</style>
