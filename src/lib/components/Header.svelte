<script lang="ts">
	import { asset } from '$app/paths';
	import { auth, login } from '../stores/auth.svelte';
	import { closeAllViews, openView } from '../stores/nav.svelte';
	import { settings, showCustomEmoji, toggleDataSaver } from '../stores/settings.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';

	let {
		onhome
	}: {
		/** アプリ名を押したとき（重ねた画面は閉じてから呼ぶ）。タブがあればホームのタブにする */
		onhome?: () => void;
	} = $props();

	function home() {
		closeAllViews();
		onhome?.();
	}

	// 幅が狭く文字が大きいと、右端のボタン（自分のアイコン）が画面の外に押し出される。
	// 入りきらないときだけ「okra」の文字を隠して星のアイコンだけにする（読み上げでは「okra」のまま）。
	// 中身の幅は「okra」を出したときの幅で比べる（隠したり出したりを繰り返さないように）
	let headerEl = $state<HTMLElement>();
	let wordEl = $state<HTMLElement>();
	let compact = $state(false);
	let wordWidth = 0;
	function fit() {
		const header = headerEl;
		if (!header) return;
		if (!compact && wordEl) wordWidth = wordEl.offsetWidth;
		const cs = getComputedStyle(header);
		const gap = parseFloat(cs.columnGap) || 0;
		const kids = [...header.children] as HTMLElement[];
		let need = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + gap * Math.max(0, kids.length - 1);
		for (const k of kids) need += k.offsetWidth;
		if (compact) need += wordWidth;
		compact = need > header.clientWidth + 0.5;
	}
	$effect(() => {
		const header = headerEl;
		if (!header) return;
		const ro = new ResizeObserver(() => fit());
		ro.observe(header);
		for (const k of header.children) ro.observe(k);
		return () => ro.disconnect();
	});

	// ヘッダーの高さを、重ねて開く画面（その下に出す）に知らせる
	let height = $state(0);
	$effect(() => {
		const root = document.documentElement;
		root.style.setProperty('--top-bar', `${height}px`);
		return () => root.style.removeProperty('--top-bar');
	});
</script>

<header class="header" bind:this={headerEl} bind:offsetHeight={height}>
	<!-- アプリ名の前にアプリのアイコン（オクラの輪切り・背景透過版）。名前を書いてあるので画像の説明は空にする。
	     押すとホームに戻る（重ねた画面を閉じてホームのタブへ。ホームを出していれば一番上へ） -->
	<h1>
		<button type="button" class="home" title="ホームへ" onclick={home}
			><img class="app-icon" src={asset('icon-transparent.svg')} alt="" width="24" height="24" /><span
				bind:this={wordEl}
				class:visually-hidden={compact}>okra</span
			></button
		>
	</h1>

	<!-- 通信量モード：1タップで切り替え -->
	<button
		type="button"
		class="saver"
		class:on={settings.dataSaver}
		aria-pressed={settings.dataSaver}
		title={settings.dataSaver
			? `モバイル用：画像・動画・アイコン・リンクプレビュー${showCustomEmoji() ? '' : '・カスタム絵文字'}${settings.showStatus && !settings.showStatusInDataSaver ? '・ステータス' : ''}を停止しています（クリックで FULL に切替）`
			: 'FULL：すべて表示しています（クリックでモバイル用に切替）'}
		onclick={toggleDataSaver}
	>
		<Icon name={settings.dataSaver ? 'phone' : 'wifi'} size="1.15em" />{settings.dataSaver ? 'モバイル用' : 'FULL'}
	</button>

	<button type="button" class="icon" aria-label="検索" onclick={() => openView({ type: 'search' })}>
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
			><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" /><path
				d="m16 16 4.5 4.5"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/></svg
		>
	</button>
	<button type="button" class="icon" aria-label="設定" onclick={() => openView({ type: 'settings' })}>
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
			><path
				d="M4 7h10M18 7h2M4 17h4M12 17h8"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/><circle cx="16" cy="7" r="2" fill="none" stroke="currentColor" stroke-width="2" /><circle
				cx="10"
				cy="17"
				r="2"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
			/></svg
		>
	</button>
	{#if auth.pubkey}
		<button
			type="button"
			class="icon me"
			aria-label="自分のプロフィール"
			onclick={() => auth.pubkey && openView({ type: 'profile', pubkey: auth.pubkey })}
		>
			<Avatar pubkey={auth.pubkey} size={30} />
		</button>
	{:else if !auth.restoring}
		<button type="button" class="login" onclick={login}>ログイン</button>
	{/if}
</header>

<style>
	.header {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.4rem 0.6rem 0.4rem 1rem;
		padding-top: max(0.4rem, env(safe-area-inset-top));
		background: var(--surface);
		flex: none;
		/* 画面の部品の文字（名前・ボタン）は、かなの幅を詰めてすっきり見せる */
		font-feature-settings: 'palt';
	}
	h1 {
		margin: 0;
		font-size: var(--fs-l);
		font-weight: 700;
		letter-spacing: -0.01em;
		margin-right: auto;
		white-space: nowrap;
	}
	.home {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-weight: inherit;
		letter-spacing: inherit;
		padding: 0.25rem 0.4rem 0.25rem 0;
		min-height: 40px;
	}
	.app-icon {
		flex: none;
	}
	button {
		font: inherit;
		color: var(--text);
		background: none;
		border: none;
		cursor: pointer;
	}
	.icon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
	}
	.icon:hover {
		background: var(--surface-2);
	}
	/* 自分のアバターのボタン：アバターが角丸の四角なので、押したときの面も同じ形にする */
	.icon.me {
		border-radius: var(--r-m);
	}
	/* 通信量モードの切り替え。FULL は輪郭だけ、モバイル用は色を付けて「いま絞っている」と分かるようにする */
	.saver {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: var(--fs-s);
		font-weight: 600;
		padding: 0.3rem 0.75rem 0.3rem 0.6rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		color: var(--muted);
		min-height: 34px;
		white-space: nowrap;
	}
	.saver:hover {
		background: var(--surface-2);
	}
	.saver.on {
		background: var(--warn-soft);
		border-color: var(--warn);
		color: var(--warn-text);
	}
	.login {
		padding: 0.35rem 0.9rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
</style>
