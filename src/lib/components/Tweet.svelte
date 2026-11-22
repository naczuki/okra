<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';
	import { tweetEmbedUrl, type TweetPost } from '../nostr/twitter';

	let { post }: { post: TweetPost } = $props();

	// フルモードでは最初から公式埋め込み（iframe）を読み込む。
	// 節約モードでは最初は何も読み込まず、押してから読み込む（X への通信はタップまで発生しない）
	let tapped = $state(false);
	const loaded = $derived(tapped || !settings.dataSaver);
	let height = $state(300);

	// 埋め込み側が postMessage で送ってくる高さ通知と対応付ける ID
	const uid = $props.id();
	const embedId = `tweet${uid.replace(/[^A-Za-z0-9]/g, '')}`;

	function isDark(): boolean {
		const t = document.documentElement.dataset.theme;
		if (t === 'dark') return true;
		if (t === 'light') return false;
		return window.matchMedia('(prefers-color-scheme: dark)').matches;
	}

	const src = $derived(loaded ? tweetEmbedUrl(post, { embedId, dark: isDark() }) : undefined);

	function load(e: MouseEvent) {
		// 引用カードの中では、外側のタップ（スレッドを開く）は動かさない
		e.stopPropagation();
		tapped = true;
	}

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
			if (typeof h === 'number' && h > 0) height = h;
		}
		window.addEventListener('message', onMessage);
		return () => window.removeEventListener('message', onMessage);
	});
</script>

{#if loaded}
	<iframe
		class="tweet"
		style:height={`${height}px`}
		src={src}
		title="X のポスト"
		loading="lazy"
		sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
		referrerpolicy="strict-origin-when-cross-origin"
	></iframe>
{:else}
	<button class="placeholder" type="button" onclick={load}>
		<Icon name="link" size="1.15em" />ポストを読み込む<small>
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
		border-radius: 10px;
		background: var(--surface);
	}
	.placeholder {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin-top: 0.4rem;
		padding: 0.5rem 0.75rem;
		border: 1px dashed var(--border-strong);
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
	.placeholder small {
		color: var(--muted);
	}
</style>
