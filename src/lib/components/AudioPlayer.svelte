<script lang="ts" module>
	/** 鳴っている音声は1つだけにする（別のを再生したら前のを止める） */
	const players = new Set<HTMLAudioElement>();
	function pauseOthers(current: HTMLAudioElement) {
		for (const p of players) if (p !== current && !p.paused) p.pause();
	}
</script>

<script lang="ts">
	import { settings } from '../stores/settings.svelte';
	import { t } from '../i18n';

	/**
	 * 投稿の音声（mp3・m4a など）。ブラウザ標準の再生欄で出す（nostter・lumilumi と同じ。12-08 A案）。
	 * ブラウザが再生できない形式・読み込めないときは、壊れた再生欄の代わりにふつうのリンクに戻す
	 */
	let { url, alt }: { url: string; alt?: string } = $props();

	const host = $derived.by(() => {
		try {
			return new URL(url).host;
		} catch {
			return '';
		}
	});
	const name = $derived(alt ? t.note.mediaAudioAlt(alt) : t.note.mediaAudio(host));

	let failed = $state(false);
	// 画面に近づいてから長さなどを読む（通信量を抑えるモードでは、再生を押すまで何も読まない）
	let near = $state(false);

	function setup(el: HTMLAudioElement) {
		players.add(el);
		const onPlay = () => pauseOthers(el);
		el.addEventListener('play', onPlay);
		let io: IntersectionObserver | undefined;
		if (typeof IntersectionObserver === 'undefined') near = true;
		else {
			io = new IntersectionObserver(
				(entries) => {
					if (entries.some((e) => e.isIntersecting)) {
						near = true;
						io?.disconnect();
					}
				},
				{ rootMargin: '600px 0px' }
			);
			io.observe(el);
		}
		return () => {
			io?.disconnect();
			el.removeEventListener('play', onPlay);
			players.delete(el);
		};
	}
</script>

{#if failed}
	<a href={url} target="_blank" rel="noopener noreferrer" onclick={(e) => e.stopPropagation()}>{url}</a>
{:else}
	<span class="audio-wrap">
		<!-- svelte-ignore a11y_media_has_caption -->
		<audio
			src={url}
			controls
			preload={near && !settings.dataSaver ? 'metadata' : 'none'}
			aria-label={name}
			title={alt}
			onerror={() => (failed = true)}
			{@attach setup}
		></audio>
	</span>
{/if}

<style>
	.audio-wrap {
		display: block;
		margin-top: 0.4rem;
	}
	audio {
		display: block;
		width: 100%;
		max-width: 28rem;
	}
	a {
		color: var(--link);
		overflow-wrap: anywhere;
	}
</style>
