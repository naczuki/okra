<script lang="ts">
	import { watchRelayStates } from '#lib/nostr/relayStatus.svelte.js';
	import '../app.css';
	import { untrack } from 'svelte';
	import type { LayoutProps } from './$types';
	import Composer from '#lib/components/Composer.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import GuestDialog from '#lib/components/GuestDialog.svelte';
	import { guest } from '#lib/stores/guest.svelte.js';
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
	import ReleaseView from '#lib/views/ReleaseView.svelte';
	import SearchView from '#lib/views/SearchView.svelte';
	import SettingsView from '#lib/views/SettingsView.svelte';
	import ProfileEditView from '#lib/views/ProfileEditView.svelte';
	import FollowsView from '#lib/views/FollowsView.svelte';
	import ArticleEditView from '#lib/views/ArticleEditView.svelte';
	import ChannelEditView from '#lib/views/ChannelEditView.svelte';
	import ThreadView from '#lib/views/ThreadView.svelte';
	import PeekView from '#lib/views/PeekView.svelte';
	import { settings } from '#lib/stores/settings.svelte.js';
	import { setFontLink } from '#lib/fonts/appFont.js';
	import { applyTheme } from '#lib/theme.js';
	import { updateLayout, watchLayout } from '#lib/stores/layout.svelte.js';
	import { fontCssUrl, fontFamilyCss } from '#lib/fonts/webFonts.js';

	let { children }: LayoutProps = $props();

	$effect(() => {
		void initAuth();
	});

	// つながらなくなったリレーを、画面に戻ったとき・通信が戻ったとき・定期的につなぎ直す
	$effect(() => watchRelayConnections());
	// リレーの状態を覚えておく（わかる人用モードの印・補助リレーの一覧）
	watchRelayStates();

	// ログイン状態に合わせて読み込みを始める／止める
	$effect(() => {
		const pk = auth.pubkey;
		untrack(() => {
			stopAllFeeds();
			// ログイン・ログアウトしたら、のぞいている人への案内は閉じる
			guest.prompt = null;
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

	// テーマ（ライト・ダーク・端末の設定）
	$effect(() => applyTheme(settings.theme));

	// 文字の設定。書体はモバイル用（節約）の間は端末の標準に戻す（書体のファイルを読み込まない）
	$effect(() => {
		const root = document.documentElement;
		root.style.setProperty('--app-font-size', `${settings.fontSize}px`);
		const font = settings.dataSaver ? null : settings.appFont;
		setFontLink('okra-app-font', font ? fontCssUrl(font) : null);
		if (font) root.style.setProperty('--app-font', `${fontFamilyCss(font.family)}, var(--font-system)`);
		else root.style.removeProperty('--app-font');
		// ロゴの「okra」の字（.logo-word）も書体の設定に合わせる。端末の標準のときだけ Fredoka（app.css）
		if (font) root.dataset.appFont = '';
		else delete root.dataset.appFont;
	});

	// 画面の幅に合わせたレイアウト（広い画面では左にメニュー）。切り替える幅は文字の大きさで変わるので、文字サイズを変えたら決め直す
	$effect(() => watchLayout());
	$effect(() => {
		void settings.fontSize;
		updateLayout();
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

<!-- 重ねた画面は下のものも残しておき（見えなくするだけ）、上を閉じたときに開いていたタブ・スクロール位置・読み込んだ中身のまま戻る -->
{#each stack as view, i (`${i}:${viewKey(view)}`)}
	<div class="view-layer" class:below={i < stack.length - 1} inert={i < stack.length - 1}>
		{#if view.type === 'profile'}
			<ProfileView pubkey={view.pubkey} relays={view.relays} />
		{:else if view.type === 'thread'}
			<ThreadView id={view.id} relays={view.relays} author={view.author} />
		{:else if view.type === 'search'}
			<SearchView query={view.query} entry={view.entry} steps={view.steps} />
		{:else if view.type === 'follows'}
			<FollowsView pubkey={view.pubkey} relays={view.relays} />
		{:else if view.type === 'profile-edit'}
			<ProfileEditView />
		{:else if view.type === 'article-edit'}
			<ArticleEditView draft={view.draft} address={view.address} />
		{:else if view.type === 'channel-edit'}
			<ChannelEditView id={view.id} relays={view.relays} />
		{:else if view.type === 'settings'}
			<SettingsView section={view.section} />
		{:else if view.type === 'article'}
			<ArticleView address={view.address} relays={view.relays} />
		{:else if view.type === 'release'}
			<ReleaseView address={view.address} relays={view.relays} />
		{:else if view.type === 'channel'}
			<ChannelView id={view.id} relays={view.relays} />
		{:else if view.type === 'around'}
			<AroundView id={view.id} at={view.at} source={view.source} />
		{:else if view.type === 'relay'}
			<RelayView url={view.url} />
		{:else if view.type === 'peek'}
			<PeekView />
		{/if}
	</div>
{/each}

<Composer />
<ReactionPicker />
<ZapDialog />
<EventInfoDialog />
<EmojiInfoDialog />
<ImageViewer />
<ConfirmDialog />
<GuestDialog />
<Toasts />

<style>
	.view-layer {
		display: contents;
	}
	/* 下に残した画面は描かない（visibility なので、スクロール位置はそのまま残る） */
	.view-layer.below {
		visibility: hidden;
	}
</style>
