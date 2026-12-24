<script lang="ts">
	// 長文記事（NIP-23 kind:30023）。押すと全文（記事の画面）を開く。
	// タイムラインなどでは投稿（Note）と同じ形（左にアイコン、右に名前・中身・ボタンの行）で出し、
	// 「記事」の印・題名・要約・画像のサムネイルで記事と分かるようにする（枠で囲むと引用に見えるため）。
	// 引用（本文中の naddr・引用の枠の中）では compact：枠で囲んだカードにする
	import { articleMeta } from '../nostr/article';
	import { putAddressable } from '../nostr/cache.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import { clock, fullTime, absoluteTime } from '../stores/ui.svelte';
	import ArticleActions from './ArticleActions.svelte';
	import Avatar from './Avatar.svelte';
	import BridgeBadge from './BridgeBadge.svelte';
	import Icon from './Icon.svelte';
	import UserName from './UserName.svelte';
	import UserStatus from './UserStatus.svelte';
	import { t } from '../i18n';

	let {
		event,
		compact = false,
		relays = []
	}: { event: NostrEvent; compact?: boolean; relays?: string[] } = $props();

	const meta = $derived(articleMeta(event));
	// 書き直した記事は、時刻を書き直した時刻にして「更新」を添える（TL では書き直した時刻の位置に並ぶ）。
	// 引用・リポストの中でも同じにして、古い記事なのか書き直されたから流れてきたのか分かるようにする
	const timeLabel = $derived(
		meta.updatedAt
			? t.note.articleUpdatedTime(absoluteTime(meta.updatedAt, clock.now))
			: absoluteTime(meta.publishedAt, clock.now)
	);
	const timeTitle = $derived(
		meta.updatedAt
			? t.note.articleTimeTitle(fullTime(meta.publishedAt), fullTime(meta.updatedAt))
			: fullTime(meta.publishedAt)
	);
	$effect(() => putAddressable(event));
	// 見出しの画像。通信量を抑えるモードでは出さない。読み込めなければ消す
	let imageFailed = $state(false);
	const image = $derived(meta.image && !settings.dataSaver && !imageFailed ? meta.image : undefined);

	function open() {
		openView({ type: 'article', address: meta.address, relays });
	}

	/** 押しても記事を開かない所：それぞれの動きがあるもの（ボタン・リンクなど）と、ボタンの行（Note と同じ） */
	const OWN_ACTION =
		'a, button, input, textarea, select, label, summary, video, audio, iframe, [role="button"], [role="link"], [tabindex], [popover], dialog, footer';

	// ボタンやリンクではない所（題名・要約・画像・余白）を押したら記事を開く（投稿を押すとスレッドを開くのと同じ）。
	// キーボードでは時刻のボタンで開ける。文字を選んだときと、新しいタブで開く操作では開かない
	function onPostClick(e: MouseEvent) {
		if (e.defaultPrevented) return;
		if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		const target = e.target;
		if (!(target instanceof Element)) return;
		const hit = target.closest(OWN_ACTION);
		if (hit && (e.currentTarget as Element).contains(hit)) return;
		if (window.getSelection()?.toString()) return;
		open();
	}
</script>

{#if compact}
	<article class="card">
		<header>
			<Avatar pubkey={event.pubkey} seenIn={event.id} size={20} link />
			<UserName pubkey={event.pubkey} seenIn={event.id} />
			<time title={timeTitle}>{timeLabel}</time>
		</header>
		<div
			class="body"
			role="link"
			tabindex="0"
			onclick={(e) => {
				e.stopPropagation();
				open();
			}}
			onkeydown={(e) => {
				if (e.key === 'Enter') open();
			}}
		>
			{#if image}
				<img
					class="thumb"
					src={image}
					alt=""
					loading="lazy"
					referrerpolicy="no-referrer"
					onerror={() => (imageFailed = true)}
				/>
			{/if}
			<div class="text">
				<span class="label"><Icon name="article" size="1.1em" /> {t.note.article}</span>
				<strong class="title">{meta.title}</strong>
				{#if meta.summary}<p class="summary">{meta.summary}</p>{/if}
				{#if meta.topics.length > 0}
					<p class="topics">{meta.topics.map((t) => `#${t}`).join(' ')}</p>
				{/if}
			</div>
		</div>
	</article>
{:else}
	<!-- 投稿と同じ形。class="note" は、リポストの中に出したときに下の線を消すため（Note.svelte の .repost :global(.note)） -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<article class="note post" onclick={onPostClick}>
		<Avatar pubkey={event.pubkey} seenIn={event.id} size={40} link />
		<div class="main">
			<header>
				<UserName pubkey={event.pubkey} seenIn={event.id} full />
				<button
					type="button"
					class="time"
					title={timeTitle}
					aria-label={t.note.timeOpenArticleLabel(timeLabel)}
					onclick={open}
				>
					{timeLabel}
				</button>
			</header>
			<BridgeBadge {event} />
			<UserStatus pubkey={event.pubkey} />
			<p class="kind"><Icon name="article" size="1.1em" /> {t.note.article}</p>
			<!-- 題名・要約・ハッシュタグの右に、見出しの画像のサムネイル -->
			<div class="post-body">
				<div class="post-text">
					<p class="post-title">{meta.title}</p>
					{#if meta.summary}<p class="post-summary">{meta.summary}</p>{/if}
					{#if meta.topics.length > 0}
						<p class="post-topics">{meta.topics.map((t) => `#${t}`).join(' ')}</p>
					{/if}
				</div>
				{#if image}
					<img
						class="post-thumb"
						src={image}
						alt=""
						loading="lazy"
						referrerpolicy="no-referrer"
						onerror={() => (imageFailed = true)}
					/>
				{/if}
			</div>
			<ArticleActions {event} />
		</div>
	</article>
{/if}

<style>
	/* ---- 引用の中（compact）：枠で囲んだカード ---- */
	.card {
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		font-size: 0.92em;
		/* 引用は投稿の本文（pre-wrap）の中に置くので、タグの間の改行を空白として出さない */
		white-space: normal;
	}
	.card header {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
		margin-bottom: 0.4rem;
	}
	.card time {
		margin-left: auto;
		flex: none;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.body {
		display: flex;
		gap: 0.7rem;
		cursor: pointer;
	}
	.thumb {
		width: 64px;
		min-height: 64px;
		object-fit: cover;
		flex: none;
		border-radius: var(--media-radius);
		background: var(--surface-2);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-width: 0;
	}
	.label {
		font-size: 0.75rem;
		color: var(--accent);
		font-weight: 600;
	}
	.title {
		font-size: 1.02rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.summary,
	.topics {
		margin: 0;
		color: var(--muted);
		font-size: 0.85rem;
		overflow: hidden;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 3;
		-webkit-line-clamp: 3;
	}
	.topics {
		color: var(--link);
		line-clamp: 1;
		-webkit-line-clamp: 1;
	}

	/* ---- タイムライン：投稿（Note）と同じ形 ---- */
	.post {
		display: flex;
		gap: 0.75rem;
		padding: 0.85rem 1rem 0.7rem;
		border-bottom: 1px solid var(--border);
		min-width: 0;
		cursor: pointer;
	}
	/* ボタンの行の隙間は押しても記事を開かない */
	.post :global(footer) {
		cursor: default;
	}
	.main {
		flex: 1;
		min-width: 0;
	}
	.main header {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		min-width: 0;
	}
	.time:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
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
	/* 「記事」の印。投稿の「〜へのリプライ」の行の位置に、アクセント色で出す。名前の行と詰まらないよう上を少し空ける */
	.kind {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		margin: 0.4rem 0 0.15rem;
		color: var(--accent);
		font-size: 0.8rem;
		font-weight: 600;
	}
	.post-title {
		margin: 0;
		font-size: 1.1rem;
		font-weight: 700;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	.post-summary {
		margin: 0.2rem 0 0;
		color: var(--muted);
		overflow: hidden;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		line-clamp: 3;
		-webkit-line-clamp: 3;
	}
	.post-topics {
		margin: 0.2rem 0 0;
		color: var(--link);
		font-size: 0.85rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.post-body {
		display: flex;
		gap: 0.75rem;
		align-items: flex-start;
	}
	.post-text {
		flex: 1;
		min-width: 0;
	}
	/* 見出しの画像は右に小さく。正方形に切り抜く（投稿の画像と同じ角と枠） */
	.post-thumb {
		flex: none;
		width: 76px;
		height: 76px;
		margin-top: 0.2rem;
		object-fit: cover;
		border-radius: var(--media-radius);
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
</style>
