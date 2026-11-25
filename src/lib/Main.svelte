<script lang="ts">
	// アプリ本体（タブ・ヘッダー・投稿ボタン。ログインしていなければ案内）。
	// / と /npub1… などの URL のどちらで開いても同じものを出すので、ページではなくレイアウトに置く
	// （URL が変わってもタブなどを作り直さない）
	import Icon from '#lib/components/Icon.svelte';
	import Header from '#lib/components/Header.svelte';
	import SwipeTabs from '#lib/components/SwipeTabs.svelte';
	import { channels, loadChannels } from '#lib/nostr/channels.svelte.js';
	import { session } from '#lib/nostr/session.svelte.js';
	import { auth, login } from '#lib/stores/auth.svelte.js';
	import { composer, openNewPost, openShared } from '#lib/stores/composer.svelte.js';
	import { SHARE_LOST, sharedText, takeSharedFiles } from '#lib/stores/share.js';
	import { toast } from '#lib/stores/ui.svelte.js';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { loadActiveTab, saveActiveTab, visibleTabs, type TabDef } from '#lib/stores/tabs.svelte.js';
	import ChannelTab from '#lib/tabs/ChannelTab.svelte';
	import ChannelsTab from '#lib/tabs/ChannelsTab.svelte';
	import GlobalTab from '#lib/tabs/GlobalTab.svelte';
	import HomeTab from '#lib/tabs/HomeTab.svelte';
	import ListTab from '#lib/tabs/ListTab.svelte';
	import NotificationsTab from '#lib/tabs/NotificationsTab.svelte';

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
	// 開いてすぐに取り出しておく。アドレス欄からは消す（再読み込みでもう一度開かないように）
	let shared = $state.raw<{ text: string; files: Promise<File[]> } | undefined>();
	$effect(() => {
		const params = page.url.searchParams;
		if (page.url.pathname !== '/') return;
		if (!['text', 'url', 'title', 'share'].some((k) => params.has(k))) return;
		// 中で知らせ（toast）の配列を触るので、URL のほかは追わない（追うと、アドレス欄から消す前にもう一度動く）
		untrack(() => {
			const text = sharedText(params);
			const id = params.get('share');
			if (id === SHARE_LOST) toast('共有された画像・動画を受け取れませんでした。もう一度共有してください', true);
			const files =
				id && id !== SHARE_LOST
					? takeSharedFiles(id).then(
							(list) => {
								if (list.length === 0) toast('共有された画像・動画が見つかりませんでした', true);
								return list;
							},
							() => {
								toast('共有された画像・動画を読み込めませんでした', true);
								return [];
							}
						)
					: Promise.resolve([]);
			if (text || (id && id !== SHARE_LOST)) shared = { text, files };
			void goto('/', { replace: true, shallow: true, state: { stack: [], depth: 0 } });
		});
	});
	$effect(() => {
		if (shared === undefined || !auth.pubkey || !session.ready) return;
		const { text, files } = shared;
		shared = undefined;
		void files.then((list) => {
			if (text || list.length > 0) openShared(text, list);
		});
	});

	let swipe = $state<SwipeTabs>();
	/** ヘッダーのアプリ名：ホームのタブ（隠していれば先頭のタブ）へ */
	function goHome() {
		const home = tabs.find((t) => t.key === 'home') ?? tabs[0];
		if (home) swipe?.show(home.key);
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

<div class="app">
	{#if !auth.pubkey}
		<Header />
		<main class="welcome">
			<h2>okra</h2>
			<p>自分専用のNostrクライアントです。拡張機能（NIP-07）・Nostr Connect（NIP-46）・秘密鍵（nsec）でログインしてください。</p>
			<!-- 右上のボタンと同じく、nostr-login の準備（init）が終わるのを待たない。
			     init は前回のログインの確かめ（拡張機能の返事など）を待つので、終わらないと押せないままになる -->
			<button type="button" onclick={login}>ログイン</button>
		</main>
	{:else if !session.ready}
		<Header />
		<main class="welcome">
			<p>読み込み中…（リレーリスト・フォロー・絵文字・ピン留めを取得しています）</p>
		</main>
	{:else}
		<SwipeTabs bind:this={swipe} {tabs} bind:active>
			{#snippet header()}
				<Header onhome={goHome} />
			{/snippet}
			{#snippet panel(tab: TabDef, visited: boolean)}
				{#if visited}
					{#if tab.key === 'home'}
						<HomeTab active={visited} />
					{:else if tab.key === 'notifications'}
						<NotificationsTab active={visited} />
					{:else if tab.key === 'channels'}
						<ChannelsTab active={visited} />
					{:else if tab.key === 'global'}
						<GlobalTab active={visited} />
					{:else if tab.key === 'list'}
						<ListTab active={visited} />
					{:else if tab.key.startsWith('channel:')}
						{@const pin = session.pinnedChannels.find((p) => `channel:${p.id}` === tab.key)}
						{#if pin}<ChannelTab {pin} active={visited} />{/if}
					{/if}
				{/if}
			{/snippet}
		</SwipeTabs>

		<button
			type="button"
			class="fab"
			class:hidden={composer.open}
			aria-label={current?.key.startsWith('channel:') ? `${current.label} に投稿` : '投稿'}
			onclick={newPost}><Icon name="pencil" size={24} /></button
		>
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
	.welcome {
		padding: 2rem 1.25rem;
		line-height: 1.7;
	}
	.welcome h2 {
		margin: 0 0 0.5rem;
	}
	.welcome button {
		font: inherit;
		font-weight: 600;
		padding: 0.6rem 1.4rem;
		border-radius: 999px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.fab {
		position: fixed;
		left: 50%;
		translate: -50% 0;
		/* 下に固定したタブの見出し（下端の余白を含む）の上に出す */
		bottom: calc(1.25rem + max(var(--bottom-bar, 0px), env(safe-area-inset-bottom)));
		width: 56px;
		height: 56px;
		border-radius: 50%;
		border: none;
		display: grid;
		place-items: center;
		background: var(--accent);
		color: var(--on-accent);
		font-size: 1.5rem;
		box-shadow: 0 6px 18px rgb(0 0 0 / 0.25);
		cursor: pointer;
		z-index: 10;
	}
	.fab.hidden {
		visibility: hidden;
	}
</style>
