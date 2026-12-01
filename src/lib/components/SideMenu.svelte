<script lang="ts">
	// 広い画面の左のメニュー（2026-12-01 にユーザーと決めた「A 左にメニュー」）。
	// 狭い画面の上のヘッダー（Header.svelte）・下のタブの見出し（SwipeTabs.svelte）・真ん中の投稿ボタン（PostButton.svelte）を、ここにまとめる。
	// 幅が足りないときはアイコンだけにする（文字は見えなくするだけで、読み上げには残す。ポインターを乗せると名前が出る）
	import { asset } from '$app/paths';
	import { auth } from '../stores/auth.svelte';
	import { layout } from '../stores/layout.svelte';
	import { closeAllViews, openView } from '../stores/nav.svelte';
	import { settings, showCustomEmoji, toggleDataSaver } from '../stores/settings.svelte';
	import type { TabDef } from '../stores/tabs.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';

	let {
		tabs,
		active,
		onselect,
		onhome,
		postLabel,
		onpost,
		postHidden = false
	}: {
		tabs: TabDef[];
		/** 表示中のタブの key */
		active: string;
		/** タブを押したとき（重ねた画面を閉じる・同じタブなら一番上へ、は呼ぶ側） */
		onselect: (key: string) => void;
		/** アプリ名を押したとき（重ねた画面は閉じてから呼ぶ） */
		onhome: () => void;
		/** 投稿ボタンの読み上げ用の名前（「投稿」「#チャンネル名 に投稿」） */
		postLabel: string;
		onpost: () => void;
		/** 投稿画面を開いている間は押せなくする */
		postHidden?: boolean;
	} = $props();

	const compact = $derived(!layout.navFull);

	function tabIcon(key: string) {
		if (key === 'home') return 'home' as const;
		if (key === 'notifications') return 'bell' as const;
		if (key.startsWith('channel:')) return 'pin' as const;
		if (key === 'channels') return 'chat' as const;
		if (key === 'global') return 'globe' as const;
		return 'list' as const;
	}

	function home() {
		closeAllViews();
		onhome();
	}

	// 真ん中の列の位置は、このメニューの幅から決める（app.css の --col-left）
	let width = $state(0);
	$effect(() => {
		const root = document.documentElement;
		root.style.setProperty('--nav-w', `${width}px`);
		return () => root.style.removeProperty('--nav-w');
	});

	const saverTitle = $derived(
		settings.dataSaver
			? `モバイル用：画像・動画・アイコン・リンクプレビュー${showCustomEmoji() ? '' : '・カスタム絵文字'}${settings.showStatus && !settings.showStatusInDataSaver ? '・ステータス' : ''}を停止しています（クリックで FULL に切替）`
			: 'FULL：すべて表示しています（クリックでモバイル用に切替）'
	);
</script>

<!-- 狭い画面のヘッダーと同じく、ページのヘッダー（banner）にする -->
<header class="side" class:compact bind:offsetWidth={width}>
	<h1>
		<button type="button" class="item home" title="ホームへ" onclick={home}
			><img class="app-icon" src={asset('icon-transparent.svg')} alt="" width="26" height="26" /><span class="label"
				>okra</span
			></button
		>
	</h1>

	<nav aria-label="タブ">
		{#each tabs as tab (tab.key)}
			<button
				type="button"
				class="item"
				class:active={tab.key === active}
				aria-current={tab.key === active ? 'page' : undefined}
				title={compact ? tab.label : undefined}
				onclick={() => onselect(tab.key)}
				><Icon name={tabIcon(tab.key)} size="1.3em" /><span class="label">{tab.label}</span></button
			>
		{/each}
	</nav>

	<hr />

	<button type="button" class="item" title={compact ? '検索' : undefined} onclick={() => openView({ type: 'search' })}
		><Icon name="search" size="1.3em" /><span class="label">検索</span></button
	>
	<button type="button" class="item" title={compact ? '設定' : undefined} onclick={() => openView({ type: 'settings' })}
		><Icon name="settings" size="1.3em" /><span class="label">設定</span></button
	>
	{#if auth.pubkey}
		<button
			type="button"
			class="item"
			title={compact ? '自分のプロフィール' : undefined}
			onclick={() => auth.pubkey && openView({ type: 'profile', pubkey: auth.pubkey })}
			><span class="me"><Avatar pubkey={auth.pubkey} size={26} /></span><span class="label">自分のプロフィール</span></button
		>
	{/if}

	<div class="grow"></div>

	<!-- 通信量モード：1クリックで切り替え（狭い画面のヘッダーと同じ） -->
	<button
		type="button"
		class="item saver"
		class:on={settings.dataSaver}
		aria-pressed={settings.dataSaver}
		title={saverTitle}
		onclick={toggleDataSaver}
		><Icon name={settings.dataSaver ? 'phone' : 'wifi'} size="1.3em" /><span class="label"
			>{settings.dataSaver ? 'モバイル用' : 'FULL'}</span
		></button
	>

	<button type="button" class="post" aria-label={postLabel} title={compact ? postLabel : undefined} disabled={postHidden} onclick={onpost}
		><Icon name="pencil" size="1.25em" /><span class="label" aria-hidden="true">投稿</span></button
	>
</header>

<style>
	/* 真ん中の列の左に固定する。高さは画面いっぱいで、入りきらなければメニューの中だけスクロール */
	.side {
		position: fixed;
		top: 0;
		bottom: 0;
		left: calc(var(--col-left, 0px) - var(--nav-w, 0px));
		z-index: 15;
		width: 15em;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.75rem 0.6rem;
		padding-bottom: max(0.75rem, env(safe-area-inset-bottom));
		overflow-y: auto;
		background: var(--surface);
		border-left: 1px solid var(--border);
		font-feature-settings: 'palt';
	}
	.side.compact {
		width: auto;
		align-items: center;
		padding-inline: 0.45rem;
	}
	h1 {
		margin: 0 0 0.5rem;
		font-size: var(--fs-l);
		font-weight: 700;
		letter-spacing: -0.01em;
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	.compact nav {
		align-items: center;
	}
	button {
		font: inherit;
		color: var(--text);
		background: none;
		border: none;
		cursor: pointer;
	}
	.item {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.7rem;
		width: 100%;
		min-height: 44px;
		padding: 0.45rem 0.8rem;
		border-radius: var(--r-m);
		text-align: left;
	}
	.item:hover {
		background: var(--surface-2);
	}
	.label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	h1 .item {
		font-weight: inherit;
		letter-spacing: inherit;
		gap: 0.45rem;
	}
	/* 今のタブ：薄い緑の面に太字、左に縦線。色だけでなく太さと形でも分かる */
	.item.active {
		background: var(--accent-soft);
		font-weight: 700;
	}
	.item.active::before {
		content: '';
		position: absolute;
		left: 0;
		top: 22%;
		bottom: 22%;
		width: 4px;
		border-radius: 0 3px 3px 0;
		background: var(--accent);
	}
	.me {
		display: grid;
		place-items: center;
		width: 1.3em;
		flex: none;
	}
	hr {
		align-self: stretch;
		border: none;
		border-top: 1px solid var(--border);
		margin: 0.4rem 0.3rem;
	}
	.grow {
		flex: 1;
		min-height: 0.5rem;
	}
	/* 通信量モード：FULL は文字色を抑え、モバイル用は警告の黄色の面にする（狭い画面のヘッダーと同じ） */
	.saver {
		color: var(--muted);
		font-size: var(--fs-s);
		font-weight: 600;
	}
	.saver.on {
		background: var(--warn-soft);
		color: var(--warn-text);
		box-shadow: inset 0 0 0 1px var(--warn);
	}
	.post {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		width: 100%;
		min-height: 46px;
		margin-top: 0.4rem;
		padding: 0.6rem 1rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 700;
		box-shadow: 0 2px 8px rgb(var(--float-shadow) / 0.25);
	}
	.post .label {
		flex: none;
	}
	.post:disabled {
		opacity: 0.5;
		cursor: default;
	}

	/* 幅が足りないとき：アイコンだけ（文字は読み上げ用に残す） */
	.compact .label {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.compact .item {
		width: auto;
		justify-content: center;
		min-width: 44px;
		padding: 0.45rem;
	}
	.compact h1 .item {
		padding: 0.45rem;
	}
	.compact .post {
		width: 46px;
		height: 46px;
		padding: 0;
		border-radius: 50%;
	}
	@media (forced-colors: active) {
		.item.active::before {
			background: Highlight;
		}
		.post {
			border: 1px solid ButtonText;
		}
	}
</style>
