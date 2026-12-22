<script lang="ts" module>
	/** 共有で開いた URL を見たか（Main を作り直しても、同じ読み込みの間は二度見ない） */
	let shareChecked = false;
</script>

<script lang="ts">
	// アプリ本体（タブ・ヘッダー・投稿ボタン。ログインしていなければ案内）。
	// / と /npub1… などの URL のどちらで開いても同じものを出すので、ページではなくレイアウトに置く
	// （URL が変わってもタブなどを作り直さない）
	import Icon from '#lib/components/Icon.svelte';
	import Header from '#lib/components/Header.svelte';
	import OkraStar from '#lib/components/OkraStar.svelte';
	import PostButton from '#lib/components/PostButton.svelte';
	import PeekTimeline from '#lib/components/PeekTimeline.svelte';
	import { guest, PEEK_PATH } from '#lib/stores/guest.svelte.js';
	import SideMenu from '#lib/components/SideMenu.svelte';
	import { layout } from '#lib/stores/layout.svelte.js';
	import SwipeTabs from '#lib/components/SwipeTabs.svelte';
	import { channels, loadChannels } from '#lib/nostr/channels.svelte.js';
	import { session } from '#lib/nostr/session.svelte.js';
	import { auth, login } from '#lib/stores/auth.svelte.js';
	import { composer, openNewPost, openShared } from '#lib/stores/composer.svelte.js';
	import { openAtStartup } from '#lib/stores/composerWindow.svelte.js';
	import { SHARE_LOST, sharedText, takeSharedFiles } from '#lib/stores/share.js';
	import { toast } from '#lib/stores/ui.svelte.js';
	import { viewStack } from '#lib/stores/nav.svelte.js';
	import { background, holdBackground } from '#lib/stores/background.svelte.js';
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { loadActiveTab, saveActiveTab, visibleTabs, type TabDef } from '#lib/stores/tabs.svelte.js';
	import ChannelTab from '#lib/tabs/ChannelTab.svelte';
	import ChannelsTab from '#lib/tabs/ChannelsTab.svelte';
	import GlobalTab from '#lib/tabs/GlobalTab.svelte';
	import HomeTab from '#lib/tabs/HomeTab.svelte';
	import ListTab from '#lib/tabs/ListTab.svelte';
	import PinnedListTab from '#lib/tabs/PinnedListTab.svelte';
	import SavedSearchTab from '#lib/tabs/SavedSearchTab.svelte';
	import { conditionKey } from '#lib/nostr/savedSearch.js';
	import { savedSearches } from '#lib/nostr/savedSearches.svelte.js';
	import { dTag } from '#lib/nostr/tags.js';
	import NotificationsTab from '#lib/tabs/NotificationsTab.svelte';
	import { t } from './i18n';

	// ホーム → 通知 → ピン留めチャンネル（1チャンネル1タブ）→ チャンネル一覧 → グローバル → リスト
	// （設定で隠したタブは出さない）
	const tabs = $derived<TabDef[]>(visibleTabs());

	// 開いていたタブを覚えておき、再読み込み（引っ張って更新を含む）や次に開いたときも同じタブから始める
	let active = $state(loadActiveTab());
	$effect(() => saveActiveTab(active));

	// 覚えていたタブが無くなっていたら（設定で隠した・ピン留めを外した）先頭のタブにする。
	// 起動直後はピン留めなどを読み込んでいる途中なので、読み終わるまで待つ
	$effect(() => {
		if (session.ready && !session.loading && tabs.length > 0 && !tabs.some((t) => t.key === active)) {
			active = tabs[0].key;
		}
	});

	// ピン留めチャンネルのタブ名は、タブを開く前（アプリを開いたとき）にまとめて取得しておく。
	// ピン留めは前回の内容→最新の順に届くので、増えた分だけ取り直す（取得済み・取得中のものは問い合わせない）
	$effect(() => {
		if (!session.ready) return;
		const pins = session.pinnedChannels;
		if (pins.length === 0) return;
		void loadChannels(
			pins.map((p) => p.id),
			{ relays: [...new Set(pins.flatMap((p) => p.relays))] }
		);
	});

	const current = $derived(tabs.find((t) => t.key === active) ?? tabs[0]);

	// ほかのアプリの「共有」から開いた（/?title=…&text=…&url=…&share=…）：ログインして読み込みが済んだら、
	// その文と画像・動画を入れた投稿画面を開く。画像・動画は Service Worker が端末に置いたもの（share=<id>。src/lib/stores/share.ts）を、
	// 開いてすぐに取り出しておく。アドレス欄からは消す（再読み込みでもう一度開かないように）。
	// 見るのは開いたとき（共有のたびに Service Worker から開き直すので、読み込みごとに1回）だけにする。
	// アドレス欄を消すのは画面を重ねるのと同じ shallow の goto なので、page.url は共有の URL のまま残り、
	// 重ねた画面を「戻る」で閉じるたびにその URL がもう一度入ってくる。それを追うと、取り出し済みのファイルを
	// また探して「見つかりません」と知らせたり、同じ文で投稿画面をまた開いたりしていた
	let shared = $state.raw<{ text: string; files: Promise<File[]> } | undefined>();
	onMount(() => {
		if (shareChecked) return;
		shareChecked = true;
		const params = page.url.searchParams;
		if (page.url.pathname !== '/') return;
		if (!['text', 'url', 'title', 'share'].some((k) => params.has(k))) return;
		const text = sharedText(params);
		const id = params.get('share');
		if (id === SHARE_LOST) toast(t.nav.toastShareLost, true);
		const files =
			id && id !== SHARE_LOST
				? takeSharedFiles(id).then(
						(list) => {
							if (list.length === 0) toast(t.nav.toastShareNotFound, true);
							return list;
						},
						() => {
							toast(t.nav.toastShareFailed, true);
							return [];
						}
					)
				: Promise.resolve([]);
		if (text || (id && id !== SHARE_LOST)) shared = { text, files };
		void goto('/', { replace: true, shallow: true, state: { stack: [], depth: 0 } });
	});
	$effect(() => {
		if (shared === undefined || !auth.pubkey || !session.ready) return;
		const { text, files } = shared;
		shared = undefined;
		void files.then((list) => {
			if (text || list.length > 0) openShared(text, list);
		});
	});

	// ログインせずにのぞく TL は /nozoku で出す（ご新規さんに URL で紹介できるように。「戻る」ではじめの画面に戻る）。
	// ログインしていれば、/nozoku でもいつもの画面
	$effect(() => {
		const on = page.url.pathname === PEEK_PATH && !auth.pubkey;
		const loggedIn = !!auth.pubkey;
		untrack(() => {
			// のぞいている画面から「はじめる」「ログイン」でログインしたら、ホームへ（/nozoku のままだと、のぞく TL を重ねた画面になる）
			if (guest.peeking && loggedIn && page.url.pathname === PEEK_PATH) void goto('/', { replaceState: true });
			guest.peeking = on;
		});
	});

	// 上に画面を重ねて開いている間は、下のタイムラインと投稿ボタンを読み上げ・Tab の対象から外す
	const covered = $derived(viewStack().length > 0);
	// /npub1… などでプロフィールを直接開いた（リロードした）ときは、プロフィールの投稿が出るまで後ろのタブを作らない
	// （ProfileView が解く）。起動したときだけ。あとから開いたプロフィールでは、すでに読んでいるタブを止めない
	if (untrack(() => viewStack()[0]?.type === 'profile')) holdBackground();

	let swipe = $state<SwipeTabs>();
	/** ヘッダーのアプリ名：ホームのタブ（隠していれば先頭のタブ）へ */
	function goHome() {
		const home = tabs.find((t) => t.key === 'home') ?? tabs[0];
		if (home) swipe?.show(home.key);
	}

	const postLabel = $derived(current?.key.startsWith('channel:') ? t.nav.postTo(current.label) : t.nav.post);

	// 「起動時に開く」なら、ログインして読み込みが済んだら投稿欄の窓を開く（PC だけ）
	let startupDone = false;
	$effect(() => {
		if (startupDone || !auth.pubkey || !session.ready) return;
		startupDone = true;
		untrack(() => openAtStartup());
	});

	/**
	 * n キーで投稿欄を開く（別ウィンドウに出していれば、その窓の本文の欄へ。2026-12-02 にユーザーから）。
	 * 文字を打つ欄の中・変換中・修飾キーつき・ダイアログを開いているとき・投稿欄を開いているときは何もしない
	 */
	function onShortcut(e: KeyboardEvent) {
		if (e.key !== 'n' || e.repeat || e.isComposing || e.defaultPrevented) return;
		if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
		if (!auth.pubkey || !session.ready || composer.open) return;
		const t = e.target;
		if (t instanceof Element && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog')) return;
		if (document.querySelector('dialog[open]')) return;
		e.preventDefault();
		newPost();
	}

	function newPost() {
		const key = current?.key ?? '';
		if (key.startsWith('channel:')) {
			const info = channels.get(key.slice('channel:'.length));
			openNewPost(info);
		} else {
			openNewPost();
		}
	}
</script>

{#snippet sideMenu()}
	<!-- 広い画面：ヘッダー・タブの見出し・投稿ボタンは横のメニューにまとめる -->
	<SideMenu
		{tabs}
		active={current?.key ?? ''}
		onselect={(key) => swipe?.show(key)}
		onhome={goHome}
		{postLabel}
		onpost={newPost}
		postHidden={composer.open}
	/>
{/snippet}

<svelte:window onkeydown={onShortcut} />

<div class="app">
	{#if !auth.pubkey && !auth.restoring && guest.peeking}
		<!-- ログインせずにのぞく：タブは出さず、「いまの日本語 Nostr」の TL 1本だけ -->
		<Header />
		<!-- 画面を重ねて開いている間は、隠れた中身に読み上げ・Tab で入れないようにする（ログイン中の SwipeTabs と同じ） -->
		<main class="peek" inert={covered}>
			<PeekTimeline />
		</main>
	{:else if !auth.pubkey && !auth.restoring}
		<Header />
		<main class="welcome" inert={covered}>
			<!-- 右にはみ出す大きな星の線画（飾り）。文字より後ろに置く -->
			<span class="mark" aria-hidden="true"><OkraStar size="100%" ring ridges /></span>
			<h2><span class="logo-word">okra</span></h2>
			<p class="lead">{t.nav.lead}</p>
			<!-- 右上のボタンと同じく、nostr-login の準備（init）が終わるのを待たない。
			     init は前回のログインの確かめ（拡張機能の返事など）を待つので、終わらないと押せないままになる -->
			<div class="welcome-actions">
				<button type="button" onclick={login}>{t.nav.login}</button>
				<button type="button" class="sub" onclick={() => goto(PEEK_PATH)}>{t.peek.peekButton}</button>
			</div>
		</main>
	{:else if !auth.pubkey || !session.ready}
		<!-- 前回のログインを復元している間（auth.restoring）も、ログインの案内ではなくこちらを出す -->
		<Header />
		<main class="welcome loading" role="status">
			<OkraStar size={40} ring ridges spin />
			<p>{t.common.loading}</p>
		</main>
	{:else}
		{#if layout.wide && layout.side === 'left'}{@render sideMenu()}{/if}
		<SwipeTabs bind:this={swipe} {tabs} bind:active {covered} wide={layout.wide}>
			{#snippet header()}
				{#if layout.wide}
					<!-- 広い画面：列の上には今のタブの名前だけを出す。見出し（h2）は中身の先頭にある（SwipeTabs）ので、読み上げは二重にしない -->
					<div class="col-title" aria-hidden="true"><span>{current?.label}</span></div>
				{:else}
					<Header onhome={goHome} />
				{/if}
			{/snippet}
			{#snippet panel(tab: TabDef, visited: boolean, shown: boolean)}
				{#if visited && !background.held}
					{#if tab.key === 'home'}
						<HomeTab active={visited} />
					{:else if tab.key === 'notifications'}
						<NotificationsTab active={visited} />
					{:else if tab.key === 'channels'}
						<ChannelsTab active={visited} />
					{:else if tab.key === 'global'}
						<GlobalTab {shown} />
					{:else if tab.key === 'list'}
						<ListTab active={visited} />
					{:else if tab.key.startsWith('list:')}
						{@const set = session.followSets.find((e) => `list:${dTag(e)}` === tab.key)}
						{#if set}<PinnedListTab {set} active={visited} />{/if}
					{:else if tab.key.startsWith('channel:')}
						{@const pin = session.pinnedChannels.find((p) => `channel:${p.id}` === tab.key)}
						{#if pin}<ChannelTab {pin} active={visited} />{/if}
					{:else if tab.key.startsWith('search:')}
						{@const saved = savedSearches.get(tab.key.slice('search:'.length))}
						<!-- 条件を更新したら作り直す（タグ検索かどうかで聞き方が変わるため） -->
						{#if saved}{#key conditionKey(saved)}<SavedSearchTab {saved} active={visited} />{/key}{/if}
					{/if}
				{/if}
			{/snippet}
		</SwipeTabs>

		<!-- メニューを右に置いたときは、タイムラインの後ろに置く（Tab・読み上げの順を見た目の並びに合わせる） -->
		{#if layout.wide && layout.side === 'right'}{@render sideMenu()}{/if}

		{#if !layout.wide}
			<PostButton hidden={composer.open || covered} label={postLabel} onclick={newPost} />
		{/if}
	{/if}
</div>

<style>
	/* ページ自体をスクロールさせる（ブラウザ標準の「引っ張って更新」が効くように） */
	.app {
		min-height: 100dvh;
		max-width: 680px;
		margin: 0 auto;
		background: var(--surface);
		border-inline: 1px solid var(--border);
		overflow-x: clip;
	}
	/* 広い画面：左のメニューの右に置く（位置と幅は app.css の --col-left・--col-w） */
	:global(html.wide) .app {
		max-width: none;
		width: var(--col-w);
		margin: 0 0 0 var(--col-left);
	}
	.col-title {
		display: flex;
		align-items: center;
		min-height: 3rem;
		padding: 0.4rem 1rem;
		font-feature-settings: 'palt';
	}
	.col-title span {
		font-size: var(--fs-l);
		font-weight: 700;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* 横にはみ出す分は .app が切る。縦は切らず、星は下へそのまま続ける */
	.welcome {
		position: relative;
		padding: 3.5rem 1.5rem 2.5rem;
		line-height: 1.7;
	}
	.welcome:not(.loading) {
		min-height: 22rem;
	}
	/* 右下に半分はみ出す星の輪。細い線で、文字やボタンより目立たせない（文字は左上、星は右下に分ける） */
	.mark {
		position: absolute;
		bottom: -5rem;
		right: -6rem;
		width: 20rem;
		aspect-ratio: 1;
		color: color-mix(in oklab, var(--accent) 24%, var(--surface));
		pointer-events: none;
	}
	.welcome h2 {
		position: relative;
		color: var(--logo);
		margin: 0;
		font-size: 2.8rem;
		line-height: 1.1;
		font-weight: 700;
		letter-spacing: -0.02em;
	}
	.lead {
		position: relative;
		margin: 0.45rem 0 1.75rem;
		font-size: 1.1rem;
		font-weight: 600;
		font-feature-settings: 'palt';
	}
	.welcome-actions {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
	}
	.welcome button {
		position: relative;
		font: inherit;
		font-weight: 600;
		padding: 0.65rem 1.6rem;
		border-radius: 999px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	/* 「ログインせずにのぞく」：枠だけ（主役のログインより控えめに） */
	.welcome button.sub {
		background: var(--surface);
		color: var(--accent);
		box-shadow: inset 0 0 0 1.5px var(--accent);
	}
	/* 復元・読み込み中：星がゆっくり回る */
	.welcome.loading {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		color: var(--muted);
	}
	.welcome.loading p {
		margin: 0;
	}
	.welcome.loading :global(.star) {
		color: var(--accent);
	}
</style>
