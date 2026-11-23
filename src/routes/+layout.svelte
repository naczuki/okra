<script lang="ts">
	import '../app.css';
	import { untrack } from 'svelte';
	import type { LayoutProps } from './$types';
	import Composer from '#lib/components/Composer.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import ReactionPicker from '#lib/components/ReactionPicker.svelte';
	import Toasts from '#lib/components/Toasts.svelte';
	import ZapDialog from '#lib/components/ZapDialog.svelte';
	import { watchRelayConnections } from '#lib/nostr/client.js';
	import { homeFeed, stopAllFeeds } from '#lib/nostr/feeds.svelte.js';
	import { endSession, session, startSession } from '#lib/nostr/session.svelte.js';
	import { auth, initAuth } from '#lib/stores/auth.svelte.js';
	import { composer } from '#lib/stores/composer.svelte.js';
	import { viewKey, viewStack } from '#lib/stores/nav.svelte.js';
	import EventInfoDialog from '#lib/components/EventInfoDialog.svelte';
	import EmojiInfoDialog from '#lib/components/EmojiInfoDialog.svelte';
	import ImageViewer from '#lib/components/ImageViewer.svelte';
	import Main from '#lib/Main.svelte';
	import RelayView from '#lib/views/RelayView.svelte';
	import ArticleView from '#lib/views/ArticleView.svelte';
	import AroundView from '#lib/views/AroundView.svelte';
	import ChannelView from '#lib/views/ChannelView.svelte';
	import ProfileView from '#lib/views/ProfileView.svelte';
	import SearchView from '#lib/views/SearchView.svelte';
	import SettingsView from '#lib/views/SettingsView.svelte';
	import ThreadView from '#lib/views/ThreadView.svelte';

	let { children }: LayoutProps = $props();

	$effect(() => {
		void initAuth();
	});

	// つながらなくなったリレーを、画面に戻ったとき・通信が戻ったとき・定期的につなぎ直す
	$effect(() => watchRelayConnections());

	// ログイン状態に合わせて読み込みを始める／止める
	$effect(() => {
		const pk = auth.pubkey;
		untrack(() => {
			stopAllFeeds();
			if (pk) void startSession(pk);
			else endSession();
		});
	});

	// 前回の内容で先に表示したあと、フォローが変わっていたらホームを読み直す
	$effect(() => {
		void session.followsVersion;
		untrack(() => {
			if (homeFeed.started) void homeFeed.restart();
		});
	});

	const stack = $derived(viewStack());
	const top = $derived(stack.at(-1));

	// タブはページ自体をスクロールさせているので、上に重ねた画面を開いている間は
	// 下のページが動かない（「引っ張って更新」も起きない）ようにする。スクロール位置はそのまま残る。
	// 投稿画面を開いている間は止めない（シートの外のスワイプでタイムラインを読めるように）。
	// ただしブラウザの「引っ張って更新」は止める（再読み込みで書きかけが消えるため）
	$effect(() => {
		document.documentElement.classList.toggle('scroll-locked', !!top);
		document.documentElement.classList.toggle('composer-open', composer.open);
	});
</script>

<Main />
{@render children()}

{#if top}
	{#key `${stack.length}:${viewKey(top)}`}
		{#if top.type === 'profile'}
			<ProfileView pubkey={top.pubkey} />
		{:else if top.type === 'thread'}
			<ThreadView id={top.id} relays={top.relays} author={top.author} />
		{:else if top.type === 'search'}
			<SearchView query={top.query} />
		{:else if top.type === 'settings'}
			<SettingsView />
		{:else if top.type === 'article'}
			<ArticleView address={top.address} relays={top.relays} />
		{:else if top.type === 'channel'}
			<ChannelView id={top.id} relays={top.relays} />
		{:else if top.type === 'around'}
			<AroundView id={top.id} at={top.at} source={top.source} />
		{:else if top.type === 'relay'}
			<RelayView url={top.url} />
		{/if}
	{/key}
{/if}

<Composer />
<ReactionPicker />
<ZapDialog />
<EventInfoDialog />
<EmojiInfoDialog />
<ImageViewer />
<ConfirmDialog />
<Toasts />
