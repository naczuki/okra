<script lang="ts">
	import { asset } from '$app/paths';
	import { goto } from '$app/navigation';
	import { auth } from '../stores/auth.svelte';
	import { guest, loginExisting, signup } from '../stores/guest.svelte';
	import { closeAllViews, closeView, openView, viewStack } from '../stores/nav.svelte';
	import { settings, showCustomEmoji, toggleDataSaver } from '../stores/settings.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	let {
		onhome
	}: {
		/** アプリ名を押したとき（重ねた画面は閉じてから呼ぶ）。タブがあればホームのタブにする */
		onhome?: () => void;
	} = $props();

	/**
	 * 一番上に出ている画面。検索・設定のアイコンは、その画面が一番上のときにもう一度押すと閉じる
	 * （2026-12-02 にユーザーと決めた。下に隠れているときは、今までどおり新しく開く）
	 */
	const top = $derived(viewStack().at(-1)?.type);
	function toggle(type: 'search' | 'settings') {
		// 検索画面は、中で検索し直した分（前の検索に戻るための履歴）もまとめて閉じる
		if (top === type) closeView(true);
		else openView({ type });
	}

	function home() {
		// ログインせずにのぞいているときは、はじめの画面に戻る（重ねた画面も一緒に閉じる）
		if (guest.peeking) {
			void goto('/');
			return;
		}
		closeAllViews();
		onhome?.();
	}

	// 幅が狭く文字が大きいと（ブラウザで大きく拡大したときも）、右端のボタン（自分のアイコン）が画面の外に押し出される。
	// 入りきらないときだけ、まず「okra」の文字を隠して星のアイコンだけにし、それでも入らなければ
	// 「FULL」「モバイル用」の文字も隠してアイコンだけにする（読み上げではどちらも文字のまま。モバイル用は黄色の面で分かる）。
	// 隠した文字（visually-hidden）は場所を取らないので、文字を出したときの幅（scrollWidth）を足して比べる
	// （隠したり出したりを繰り返さないように）
	let headerEl = $state<HTMLElement>();
	let wordEl = $state<HTMLElement>();
	let labelEl = $state<HTMLElement>();
	/** 0：全部出す　1：「okra」を隠す　2：切り替えの文字も隠し、ボタンとすき間も詰める */
	let squeeze = $state(0);
	/** 隠したときに減る幅（文字と、その前のすき間） */
	function hiddenWidth(el: HTMLElement | undefined): number {
		if (!el?.parentElement) return 0;
		return el.scrollWidth + (parseFloat(getComputedStyle(el.parentElement).columnGap) || 0);
	}
	function fit() {
		const header = headerEl;
		if (!header) return;
		const cs = getComputedStyle(header);
		const gap = parseFloat(cs.columnGap) || 0;
		const kids = [...header.children] as HTMLElement[];
		let now = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + gap * Math.max(0, kids.length - 1);
		for (const k of kids) now += k.offsetWidth;
		const word = hiddenWidth(wordEl);
		// 2 で詰める分（下の .tight の CSS と合わせる）：切り替えの左右の余白 0.45rem、
		// アイコンのボタン 1つにつき 6px、すき間 1つにつき 0.15rem
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		const tight =
			hiddenWidth(labelEl) +
			rem * 0.45 +
			6 * header.querySelectorAll('.icon').length +
			(squeeze >= 2 ? (rem * 0.15 * Math.max(0, kids.length - 1)) : 0);
		// 全部出したときの幅
		const full = now + (squeeze >= 1 ? word : 0) + (squeeze >= 2 ? tight : 0);
		const room = header.clientWidth + 0.5;
		squeeze = full <= room ? 0 : full - word <= room ? 1 : 2;
	}
	// 切り替えの文字（FULL ⇔ モバイル用）が変わったら測り直す（隠しているとボタンの幅が変わらず、大きさの変化で気づけないため）
	$effect(() => {
		void settings.dataSaver;
		requestAnimationFrame(fit);
	});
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

<header class="header" class:tight={squeeze >= 2} bind:this={headerEl} bind:offsetHeight={height}>
	<!-- アプリ名の前にアプリのアイコン（オクラの輪切り・背景透過版）。名前を書いてあるので画像の説明は空にする。
	     押すとホームに戻る（重ねた画面を閉じてホームのタブへ。ホームを出していれば一番上へ） -->
	<h1>
		<button type="button" class="home" title={t.nav.toHome} onclick={home}
			><img class="app-icon" src={asset('icon-transparent.svg')} alt="" width="24" height="24" /><span
				bind:this={wordEl}
				class="logo-word"
				class:visually-hidden={squeeze >= 1}>okra</span
			></button
		>
	</h1>

	<!-- 通信量モード：1タップで切り替え（ログイン前は画像の多い画面が無いので出さない） -->
	{#if auth.pubkey}
	<button
		type="button"
		class="saver"
		class:on={settings.dataSaver}
		aria-pressed={settings.dataSaver}
		title={settings.dataSaver
			? t.nav.saverOnTip(!showCustomEmoji(), settings.showStatus && !settings.showStatusInDataSaver)
			: t.nav.saverOffTip}
		onclick={toggleDataSaver}
	>
		<Icon name={settings.dataSaver ? 'phone' : 'wifi'} size="1.15em" /><span bind:this={labelEl} class:visually-hidden={squeeze >= 2}
			>{settings.dataSaver ? t.nav.saverOn : t.nav.saverOff}</span
		>
	</button>
	{/if}

	<button
		type="button"
		class="icon"
		aria-label={top === 'search' ? t.nav.closeSearch : t.nav.search}
		title={top === 'search' ? t.nav.closeSearch : t.nav.search}
		aria-pressed={top === 'search'}
		onclick={() => toggle('search')}
	>
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
			><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" /><path
				d="m16 16 4.5 4.5"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/></svg
		>
	</button>
	<button
		type="button"
		class="icon"
		aria-label={top === 'settings' ? t.nav.closeSettings : t.nav.settings}
		title={top === 'settings' ? t.nav.closeSettings : t.nav.settings}
		aria-pressed={top === 'settings'}
		onclick={() => toggle('settings')}
	>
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
		<!-- npub で見るだけログインしているときの札。色だけでなく文字で伝える（読み上げはアイコンのボタンの名前に入れる） -->
		{#if auth.method === 'readOnly'}<span class="read-only" aria-hidden="true">{t.readOnly.badge}</span>{/if}
		<button
			type="button"
			class="icon me"
			aria-label={auth.method === 'readOnly' ? t.readOnly.myProfileLabel : t.nav.myProfile}
			onclick={() => auth.pubkey && openView({ type: 'profile', pubkey: auth.pubkey })}
		>
			<Avatar pubkey={auth.pubkey} size={30} />
		</button>
	{:else if !auth.restoring && guest.peeking}
		<!-- ログインせずにのぞいているとき：主役は新規登録の「はじめる」。ログインは文字だけで小さく。
		     ログイン前のはじめの画面は真ん中に大きなログインがあるので、ここには出さない -->
		<button type="button" class="login-link" onclick={loginExisting}>{t.peek.login}</button>
		<button type="button" class="start" onclick={signup}>{t.peek.start}</button>
	{/if}
</header>

<style>
	.read-only {
		flex: none;
		padding: 0 0.35em;
		border: 1px solid currentColor;
		border-radius: 6px;
		background: var(--warn-soft);
		color: var(--warn-text);
		font-size: var(--fs-xs);
		font-weight: 700;
		white-space: nowrap;
	}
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
	/* 開いている画面のアイコン（もう一度押すと閉じる）：淡い面と下線（色だけで伝えない） */
	.icon[aria-pressed='true'] {
		position: relative;
		background: var(--accent-soft);
		color: var(--accent);
	}
	.icon[aria-pressed='true']::after {
		content: '';
		position: absolute;
		left: 10px;
		right: 10px;
		bottom: 1px;
		height: 3px;
		border-radius: 2px;
		background: currentColor;
	}
	/* 自分のアバターのボタン：アバターが四角なので、押したときの面も同じ形にする */
	.icon.me {
		border-radius: var(--media-radius);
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
	/* 狭い画面で大きく拡大したとき：切り替えはアイコンだけにして、ボタンとすき間を詰める */
	.header.tight {
		gap: 0.2rem;
		/* のぞいているときの「ログイン」「はじめる」は縮められないので、入りきらなければ次の行に送る */
		flex-wrap: wrap;
		justify-content: flex-end;
	}
	.tight .saver {
		padding-inline: 0.45rem;
	}
	.tight .icon {
		width: 34px;
	}
	.login-link {
		flex: none;
		min-height: 40px;
		padding: 0.25rem 0.35rem;
		color: var(--accent);
		font-weight: 700;
		font-size: var(--fs-s);
		text-decoration: underline;
		text-underline-offset: 0.2em;
		white-space: nowrap;
	}
	.start {
		flex: none;
		white-space: nowrap;
		padding: 0.35rem 0.9rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
</style>
