<script lang="ts">
	// 広い画面の横のメニュー（2026-12-01〜02 にユーザーと決めた。src/lib/stores/layout.svelte.ts）。
	// 狭い画面の上のヘッダー（Header.svelte）・下のタブの見出し（SwipeTabs.svelte）・真ん中の投稿ボタン（PostButton.svelte）を、ここにまとめる。
	// - 真ん中の列にくっつけて置く。一番上の ▷ ◁ で列の左右どちらにも動かせる
	// - メニューの上でホイールを回すとタブを切り替える（Shift＋ホイールはタブの並びのスクロール）。タブの上では ↑↓ キーでも切り替える
	// - 画面が低くて入りきらないときは、タブの並びだけをスクロールする（検索〜投稿は下に固定）
	// 幅が足りないときはアイコンだけにする（文字は見えなくするだけで、読み上げには残す。ポインターを乗せると名前が出る）
	import { asset } from '$app/paths';
	import { tick } from 'svelte';
	import { auth } from '../stores/auth.svelte';
	import { layout, toggleNavSide } from '../stores/layout.svelte';
	import { closeAllViews, openView } from '../stores/nav.svelte';
	import { settings, showCustomEmoji, toggleDataSaver } from '../stores/settings.svelte';
	import { tabPrefix, type TabDef } from '../stores/tabs.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';
	import { hasUnreadNotifications } from '../nostr/notifUnread.svelte';
	import { wheelStepper } from '../wheelTabs';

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
		if (key.startsWith('search:')) return 'search-feed' as const;
		if (key === 'channels') return 'chat' as const;
		if (key === 'global') return 'globe' as const;
		return 'list' as const;
	}

	function home() {
		closeAllViews();
		onhome();
	}

	// ホイールでタブを切り替える（ためてから1つ進める。src/lib/wheelTabs.ts）。Shift を押しているときは、タブの並びをスクロールする
	let tablist = $state<HTMLElement>();

	function step(dir: 1 | -1): string | undefined {
		const i = tabs.findIndex((t) => t.key === active);
		const next = tabs[i + dir];
		if (!next) return undefined;
		onselect(next.key);
		return next.key;
	}

	const wheelStep = wheelStepper(step);

	function onWheel(e: WheelEvent) {
		if (e.ctrlKey) return; // 拡大・縮小はそのまま
		// 設定でオフにしているときは、ホイールはふつうに動かす（並びがはみ出していれば並びがスクロールする）
		if (!settings.wheelSwitchTabs && !e.shiftKey) return;
		e.preventDefault();
		if (e.shiftKey) {
			if (tablist) tablist.scrollTop += e.deltaY || e.deltaX;
			return;
		}
		wheelStep(e);
	}

	// ホイールを止めるには passive でないリスナーが要る（onwheel 属性は passive になることがある）
	let root = $state<HTMLElement>();
	$effect(() => {
		const el = root;
		if (!el) return;
		el.addEventListener('wheel', onWheel, { passive: false });
		return () => el.removeEventListener('wheel', onWheel);
	});

	/** タブの上の ↑↓：タブを切り替えて、フォーカスもついていく */
	function onTabKeydown(e: KeyboardEvent) {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		e.preventDefault();
		const key = step(e.key === 'ArrowDown' ? 1 : -1);
		if (key) tablist?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus();
	}

	// 切り替えたタブがメニューの中で見えるように、タブの並びをついていかせる
	$effect(() => {
		const key = active;
		const el = tablist?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
		el?.scrollIntoView({ block: 'nearest' });
	});

	// 左右を入れ替えるとメニューを置き直す（Tab・読み上げの順を見た目に合わせるため、Main.svelte でタイムラインの前か後ろに置く）。
	// フォーカスは置き直したメニューの同じボタンへ戻す
	async function moveSide() {
		toggleNavSide();
		await tick();
		document.querySelector<HTMLElement>('header.side .side-toggle')?.focus();
	}

	const sideLabel = $derived(layout.side === 'left' ? t.nav.moveMenuRight : t.nav.moveMenuLeft);

	// 真ん中の列の位置は、このメニューの幅から決める（app.css の --col-left）
	let width = $state(0);
	$effect(() => {
		const root = document.documentElement;
		root.style.setProperty('--nav-w', `${width}px`);
		return () => root.style.removeProperty('--nav-w');
	});

	const saverTitle = $derived(
		settings.dataSaver
			? t.nav.saverOnTip(!showCustomEmoji(), settings.showStatus && !settings.showStatusInDataSaver)
			: t.nav.saverOffTip
	);

	// 通知タブの新着の点
	const unread = $derived(hasUnreadNotifications());
</script>

<!-- 狭い画面のヘッダーと同じく、ページのヘッダー（banner）にする -->
<header class="side" class:compact class:right={layout.side === 'right'} bind:offsetWidth={width} bind:this={root}>
	<div class="top">
		<h1>
			<button type="button" class="item home" title={t.nav.toHome} onclick={home}
				><img class="app-icon" src={asset('icon-transparent.svg')} alt="" width="26" height="26" /><span class="label"
					><span class="logo-word">okra</span></span
				></button
			>
		</h1>
		<button type="button" class="side-toggle" aria-label={sideLabel} title={sideLabel} onclick={moveSide}
			><Icon name={layout.side === 'left' ? 'chevron-right' : 'chevron-left'} size="1.1em" /></button
		>
	</div>

	<nav aria-label={t.nav.sideTabs} bind:this={tablist}>
		{#each tabs as tab (tab.key)}
			<button
				type="button"
				class="item"
				data-key={tab.key}
				class:active={tab.key === active}
				aria-current={tab.key === active ? 'page' : undefined}
				title={compact ? tab.label : undefined}
				onclick={() => onselect(tab.key)}
				onkeydown={onTabKeydown}
				><span class="tab-icon"
					><Icon name={tabIcon(tab.key)} size="1.3em" />{#if tab.key === 'notifications' && unread}<span
							class="unread-dot"
							aria-hidden="true"
						></span>{/if}</span
				><span class="label"
					>{#if tab.mark}<span class="visually-hidden">{tabPrefix(tab)}</span>{/if}{tab.label}{#if tab.key === 'notifications' && unread}<span
							class="visually-hidden">{t.nav.unreadNotifications}</span
						>{/if}</span
				></button
			>
		{/each}
	</nav>

	<div class="foot">
	<button type="button" class="item" title={compact ? t.nav.search : undefined} onclick={() => openView({ type: 'search' })}
		><Icon name="search" size="1.3em" /><span class="label">{t.nav.search}</span></button
	>
	<button type="button" class="item" title={compact ? t.nav.settings : undefined} onclick={() => openView({ type: 'settings' })}
		><Icon name="settings" size="1.3em" /><span class="label">{t.nav.settings}</span></button
	>
	{#if auth.pubkey}
		<button
			type="button"
			class="item"
			title={compact ? t.nav.myProfile : undefined}
			onclick={() => auth.pubkey && openView({ type: 'profile', pubkey: auth.pubkey })}
			><span class="me"><Avatar pubkey={auth.pubkey} size={26} /></span><span class="label">{t.nav.myProfile}</span></button
		>
	{/if}

	<!-- 通信量モード：1クリックで切り替え（狭い画面のヘッダーと同じ） -->
	<button
		type="button"
		class="item saver"
		class:on={settings.dataSaver}
		aria-pressed={settings.dataSaver}
		title={saverTitle}
		onclick={toggleDataSaver}
		><Icon name={settings.dataSaver ? 'phone' : 'wifi'} size="1.3em" /><span class="label"
			>{settings.dataSaver ? t.nav.saverOn : t.nav.saverOff}</span
		></button
	>

	<button type="button" class="post" aria-label={postLabel} title={compact ? postLabel : undefined} disabled={postHidden} onclick={onpost}
		><Icon name="pencil" size="1.25em" /><span class="label" aria-hidden="true">{t.nav.post}</span></button
	>
	</div>
</header>

<style>
	/* 真ん中の列の隣に固定する。高さは画面いっぱいで、入りきらなければタブの並びだけスクロール */
	.side {
		position: fixed;
		top: 0;
		bottom: 0;
		left: calc(var(--col-left, 0px) - var(--nav-w, 0px));
		z-index: 15;
		width: 15em;
		display: flex;
		flex-direction: column;
		padding: 0.75rem 0.6rem;
		padding-bottom: max(0.75rem, env(safe-area-inset-bottom));
		background: var(--surface);
		border-left: 1px solid var(--border);
		font-feature-settings: 'palt';
	}
	.side.right {
		left: calc(var(--col-left, 0px) + var(--col-w, 0px));
		border-left: none;
		border-right: 1px solid var(--border);
	}
	.top {
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin-bottom: 0.4rem;
	}
	.right .top {
		flex-direction: row-reverse;
	}
	.compact .top,
	.right.compact .top {
		flex-direction: column;
	}
	.top h1 {
		flex: 1;
		min-width: 0;
	}
	/* メニューを左右に動かすボタン。目立たせず、枠で押せることが分かるようにする */
	.side-toggle {
		flex: none;
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		color: var(--muted);
	}
	.side-toggle:hover {
		background: var(--surface-2);
		color: var(--text);
	}
	/* タブの並び：ここだけスクロールする。スクロールバーは細く、上下の端はぼかして続きがあることを見せる */
	nav {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		padding-block: 0.35rem;
		mask-image: linear-gradient(to bottom, transparent 0, #000 0.6rem, #000 calc(100% - 0.6rem), transparent 100%);
	}
	.foot {
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding-top: 0.4rem;
		border-top: 1px solid var(--border);
	}
	.compact .foot {
		align-items: center;
	}
	.side.compact {
		width: auto;
		align-items: center;
		padding-inline: 0.45rem;
	}
	h1 {
		margin: 0;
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
	/* 通知の新着の点：アイコンの右上（アイコンだけのときも見える） */
	.tab-icon {
		position: relative;
		display: inline-flex;
		flex: none;
	}
	.unread-dot {
		position: absolute;
		top: -2px;
		right: -3px;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 0 2px var(--surface);
	}
	@media (forced-colors: active) {
		.unread-dot {
			background: CanvasText;
		}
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
	/* アイコン（26px）は他のアイコン（1.3em）より大きい。枠は他と同じ幅にして、はみ出す分を左右に均等に出す
	   （grid だとはみ出しが右にだけ出て、アイコンだけの表示で中心が右にずれる） */
	.me {
		display: flex;
		justify-content: center;
		align-items: center;
		width: 1.3em;
		flex: none;
	}
	/* 画面が低いとき：行を詰める（タブの並びのスクロールを減らす） */
	@media (max-height: 640px) {
		.item {
			min-height: 36px;
			padding-block: 0.2rem;
		}
		.post {
			min-height: 40px;
		}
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
