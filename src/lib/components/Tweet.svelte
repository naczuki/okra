<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';
	import { tweetEmbedUrl, type TweetPost } from '../nostr/twitter';
	import { isDarkTheme } from '../theme';
	import { t } from '../i18n';

	let { post }: { post: TweetPost } = $props();

	// フルモードでは最初から公式埋め込み（iframe）を読み込む。
	// 節約モードでは最初は何も読み込まず、押してから読み込む（X への通信はタップまで発生しない）
	let tapped = $state(false);
	const loaded = $derived(tapped || !settings.dataSaver);
	let height = $state(300);
	/** 埋め込みの中身が出た（高さが届いた）。X 側の枠が出るので、待っている間の枠は消す */
	let shown = $state(false);

	// 埋め込み側が postMessage で送ってくる高さ通知と対応付ける ID
	const uid = $props.id();
	const embedId = `tweet${uid.replace(/[^A-Za-z0-9]/g, '')}`;

	const src = $derived(loaded ? tweetEmbedUrl(post, { embedId, dark: isDarkTheme() }) : undefined);

	function load(e: MouseEvent) {
		// 引用カードの中では、外側のタップ（スレッドを開く）は動かさない
		e.stopPropagation();
		tapped = true;
	}

	/**
	 * 埋め込みは中で X のページを丸ごと動かしていて重い（1件で数十MB）。投稿がタイムラインに残っている間
	 * （最大200件・裏のタブも）ずっと置いておくと、長く開いているうちにブラウザが重くなるので、
	 * 画面から2画面ぶんほど離れたら外して、同じ高さの枠だけ残す。近づいたらまた読み込む（2026-12-15 1A案）。
	 * 隠れているタブ（display: none）の中では見えていない扱いになるので、それも外れる
	 */
	let box = $state<HTMLElement>();
	let near = $state(true);
	$effect(() => {
		if (!loaded || !box || typeof IntersectionObserver === 'undefined') return;
		const io = new IntersectionObserver(
			(entries) => {
				near = entries.some((e) => e.isIntersecting);
				if (!near) shown = false;
			},
			{ rootMargin: '200% 0px' }
		);
		io.observe(box);
		return () => io.disconnect();
	});

	// 埋め込み側からの高さ通知（twttr.private.resize）を受けて iframe の高さを合わせる。
	// 送り元オリジンと embedId が自分のものと一致したときだけ反映する
	$effect(() => {
		if (!loaded) return;
		function onMessage(message: MessageEvent) {
			if (message.origin !== 'https://platform.twitter.com') return;
			const embed = (message.data as { 'twttr.embed'?: unknown } | null)?.['twttr.embed'] as
				| { method?: string; id?: string; params?: { height?: number }[] }
				| undefined;
			if (embed?.method !== 'twttr.private.resize' || embed.id !== embedId) return;
			const h = embed.params?.[0]?.height;
			if (typeof h === 'number' && h > 0) {
				height = h;
				shown = true;
			}
		}
		window.addEventListener('message', onMessage);
		return () => window.removeEventListener('message', onMessage);
	});
</script>

{#if loaded}
	<div class="tweet" class:shown style:height={`${height}px`} bind:this={box}>
		{#if near}
			<iframe
				src={src}
				title={t.note.tweetTip}
				loading="lazy"
				sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
				referrerpolicy="strict-origin-when-cross-origin"
			></iframe>
		{/if}
	</div>
{:else}
	<button class="placeholder" type="button" onclick={load}>
		<Icon name="link" size="1.15em" />{t.note.loadPost}<small>
			X{post.user ? ` · @${post.user}` : ''}
		</small>
	</button>
{/if}

<style>
	.tweet {
		display: block;
		width: 100%;
		max-width: 550px;
		margin-top: 0.4rem;
		border: 1px solid var(--border);
		/* X の埋め込みが中で描く枠と同じ丸み。違う丸みにすると、角に線や下地がはみ出す */
		border-radius: 12px;
		background: var(--surface);
		overflow: hidden;
	}
	/* 中身が出たら X 側の枠だけにする（okra の枠と二重にしない） */
	.tweet.shown {
		border: 0;
		background: none;
	}
	.tweet iframe {
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
		/* ダークテーマのとき、ブラウザが iframe の下地を白く塗って角に白がにじむのを防ぐ（X のページは light 扱い） */
		color-scheme: light;
	}
	.placeholder {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin-top: 0.4rem;
		padding: 0.5rem 0.75rem;
		border: 1px dashed var(--border-strong);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
	.placeholder small {
		color: var(--muted);
	}
</style>
