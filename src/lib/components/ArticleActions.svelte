<script lang="ts">
	// 長文記事（NIP-23 kind:30023）とアプリのリリース（kind:30063）のボタンの行。
	// タイムラインの記事（ArticleCard）・記事の画面（ArticleView）・リリースの画面（ReleaseView）で使う。
	// 並びは投稿（Note）と同じ：「リポスト・引用」（メニュー）・リアクション・zap・▽（一覧）と、右端の「その他」。
	// 返信（kind:1111）はまだ書けないので、リプライのボタンは無い（投稿でも返信できない kind では出さない）。
	// ブックマーク（NIP-51 の a タグは kind:30023 の記事）と「前後のタイムライン」（タイムラインに出るのは記事だけ）は記事だけ。
	// ログインしていないときは「その他」の読むだけの項目だけ。下に via（クライアント名）を右寄せで出す
	import { copyOkraLink } from '../stores/okraLink';
	import { repost } from '../nostr/actions';
	import { matometrEditUrl, naddrOf } from '../nostr/article';
	import { putEvent } from '../nostr/cache.svelte';
	import { deleteEvents } from '../nostr/deletions.svelte';
	import { mutedPubkeys, muteState } from '../nostr/mutes.svelte';
	import { reactionKey, repostedByMe } from '../nostr/reactions.svelte';
	import { addressOf, clientName } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { auth } from '../stores/auth.svelte';
	import { openQuote } from '../stores/composer.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { muteUser, unmuteUser } from '../stores/mute';
	import { openView } from '../stores/nav.svelte';
	import { timelineSourceGetter } from '../stores/timelineSource';
	import { errorText, toast } from '../stores/ui.svelte';
	import BookmarkMenuItems from './BookmarkMenuItems.svelte';
	import Icon from './Icon.svelte';
	import MenuItem from './MenuItem.svelte';
	import MenuSection from './MenuSection.svelte';
	import { undoRepost } from '../stores/reactionRepost';
	import PopupMenu from './PopupMenu.svelte';
	import ReactionSummary from './ReactionSummary.svelte';
	import { t } from '../i18n';

	let {
		event,
		open = false
	}: {
		event: NostrEvent;
		/** 一覧（▽）を最初から開いておく（記事の画面。スレッド画面で開いた投稿と同じ） */
		open?: boolean;
	} = $props();

	const mine = $derived(!!auth.pubkey && event.pubkey === auth.pubkey);
	const isArticle = $derived(event.kind === 30023);
	// まとめたー・nosli のまとめは、okra の記事を書く画面ではなくまとめたーで編集する（本文が引用の並びなので）
	const matometrEdit = $derived(matometrEditUrl(event));
	/** 削除の確認・知らせで呼ぶ名前 */
	const noun = $derived(isArticle ? t.note.whatArticle : t.note.whatRelease);
	const via = $derived(clientName(event));
	// 自分がリポストした記事は、リポストのボタンに色を付ける
	const reposted = $derived(!!auth.pubkey && repostedByMe(reactionKey(event)));
	const repostLabel = $derived(reposted ? t.note.repostQuoteDone : t.note.repostQuote);
	const njump = $derived(`https://njump.me/${naddrOf(event)}`);
	const userMuted = $derived(mutedPubkeys.has(event.pubkey));

	// 「リポスト・引用」と「その他」は、ボタンのそばに浮かせたメニュー（PopupMenu）で出す
	const uid = $props.id();
	let repostOpen = $state(false);
	let repostButton = $state<HTMLElement>();
	let moreOpen = $state(false);
	let moreButton = $state<HTMLElement>();

	// 前後のタイムライン：この記事が出ているタイムライン（タブ・画面が知らせる。分からなければホーム）で出す
	const timelineSource = timelineSourceGetter();
	function openAround() {
		putEvent(event);
		openView({ type: 'around', id: event.id, at: event.created_at, source: $state.snapshot(timelineSource()) });
	}

	async function doRepost() {
		repostOpen = false;
		try {
			await repost(event);
			toast(t.note.toastReposted);
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function remove() {
		moreOpen = false;
		const ok = await confirmAction({
			title: t.note.confirmDeleteTitle(noun),
			message: t.common.deleteRequestMessage,
			okLabel: t.note.confirmDeleteOk,
			danger: true
		});
		if (!ok) return;
		try {
			await deleteEvents([event]);
			toast(t.note.toastDeleted(noun));
		} catch (e) {
			toast(errorText(e), true);
		}
	}

	async function copyLink() {
		moreOpen = false;
		try {
			await navigator.clipboard.writeText(`nostr:${naddrOf(event)}`);
			toast(t.common.toastIdCopied('naddr'));
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}

	/** 記事を書く画面で書き直す（この端末に書き直し中の下書きがあればその続き） */
	function rewrite() {
		moreOpen = false;
		putEvent(event);
		openView({ type: 'article-edit', address: addressOf(event) });
	}

	function toggleUserMute() {
		moreOpen = false;
		void (userMuted ? unmuteUser(event.pubkey) : muteUser(event.pubkey));
	}
</script>

<footer>
	{#if auth.pubkey}
		<button
			bind:this={repostButton}
			type="button"
			class:reposted
			aria-label={repostLabel}
			title={repostLabel}
			aria-expanded={repostOpen}
			popovertarget="{uid}-repost"><Icon name="repost" /></button
		>
		<PopupMenu id="{uid}-repost" anchor={repostButton} bind:open={repostOpen} label={t.note.repostQuote}>
			<MenuItem icon="repost" onclick={doRepost}>{t.note.repost}</MenuItem>
			<MenuItem icon="quote" onclick={() => openQuote(event)}>{t.note.quote}</MenuItem>
			{#if reposted}
				<MenuSection><MenuItem icon="undo" danger onclick={() => undoRepost(event)}>{t.note.undoRepost}</MenuItem></MenuSection>
			{/if}
		</PopupMenu>
		<ReactionSummary {event} zap {open} />
	{/if}
	<button
		bind:this={moreButton}
		type="button"
		class="more"
		aria-label={t.common.more}
		title={t.common.more}
		aria-expanded={moreOpen}
		popovertarget="{uid}-more"><Icon name="more" /></button
	>
	<PopupMenu id="{uid}-more" anchor={moreButton} bind:open={moreOpen} label={t.common.more}>
		{#if auth.pubkey && isArticle}
			<MenuItem icon="around" onclick={openAround}>{t.note.around}</MenuItem>
		{/if}
		<MenuItem icon="copy" onclick={copyLink}>{t.common.copyId('naddr')}</MenuItem>
		<MenuItem icon="link" onclick={() => copyOkraLink(naddrOf(event))}>{t.common.copyOkraLink}</MenuItem>
		<MenuItem icon="code" onclick={() => showEventInfo(event)}>{t.common.eventInfo}</MenuItem>
		<MenuItem icon="external" href={njump}>{t.common.openNjump}</MenuItem>
		{#if auth.pubkey}
			{#if isArticle}
				<!-- ブックマーク（NIP-51 kind:10003 の a タグ） -->
				<BookmarkMenuItems {event} />
			{/if}
			{#if mine && isArticle}
				{#if matometrEdit}
					<MenuItem icon="pencil" href={matometrEdit}>{t.articleEdit.editInMatometr}</MenuItem>
				{:else}
					<MenuItem icon="pencil" onclick={rewrite}>{t.articleEdit.rewrite}</MenuItem>
				{/if}
			{/if}
			{#if mine}
				<!-- 削除は線で区切って一番下に（よく使う項目から離す） -->
				<MenuSection><MenuItem icon="trash" danger onclick={remove}>{t.note.delete}</MenuItem></MenuSection>
			{:else}
				<MenuSection title={t.common.muteSection}>
					<MenuItem icon="user-mute" disabled={muteState.busy} onclick={toggleUserMute}
						>{userMuted ? t.common.unmuteUser : t.common.muteUser}</MenuItem
					>
				</MenuSection>
			{/if}
		{/if}
	</PopupMenu>
</footer>
{#if via}<p class="via-line" title="via {via}">via {via}</p>{/if}

<style>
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
	/* 自分がリポストした記事 */
	footer > button.reposted {
		color: var(--accent);
		border-color: var(--accent);
	}
	footer > .more {
		margin-left: auto;
	}
	/* via はボタンの行の右下。長いときは見た目だけ「…」にする（文字列は切らない） */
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
</style>
