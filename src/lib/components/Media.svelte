<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';
	import { openImageViewer } from '../stores/imageViewer.svelte';
	import { mediaName } from '../nostr/content';
	import { t } from '../i18n';
	import { imageSrc, isBroken, markBroken, unmarkBroken, watchStall } from './brokenImages.svelte';
	import { inThreadView } from '../stores/threadView';
	import { untrack } from 'svelte';

	let {
		url,
		type,
		gallery = [url],
		alts = {},
		thumb = false,
		dim
	}: {
		url: string;
		type: 'image' | 'video';
		/** 押したときに大きく出す画面で前後に送る画像（その投稿の画像全部） */
		gallery?: string[];
		/** URL -> 説明（imeta の alt、NIP-92）。読み上げ名と、大きく出す画面で使う */
		alts?: Record<string, string | undefined>;
		/** 小さいサムネイル（高さ 180px まで、切らずに全体）で出す。タイムライン用 */
		thumb?: boolean;
		/** 画像の大きさ（imeta の dim）。分かっていれば読み込む前から枠を取る */
		dim?: [number, number];
	} = $props();

	// 読み込めなかった・読み込み中のまま止まった画像は、札にして裏で間をおいて読み直す（アイコンと同じ brokenImages）。
	// 前は止まったままだと、タイムラインでは白い四角、スレッドでは大きさ 0 で何も出ないままだった（2026-12-03）
	const failed = $derived(type === 'image' && isBroken(url));
	// スレッド画面では、読み込めなくて札にしている画像も、開いたときに待たずに読み直す
	const fresh = inThreadView();
	let retried = '';
	$effect(() => {
		if (!fresh || type !== 'image' || url === retried) return;
		retried = url;
		if (untrack(() => isBroken(url))) unmarkBroken(url);
	});

	// 通信量を抑えるモードではタップしたときだけ読み込む
	let revealed = $state(false);
	const show = $derived(!settings.dataSaver || revealed);
	const host = $derived.by(() => {
		try {
			return new URL(url).host;
		} catch {
			return '';
		}
	});

	// 読み上げ名。画像は gallery の何枚目か（動画は1つずつ）
	const name = $derived(
		type === 'image'
			? mediaName('image', Math.max(gallery.indexOf(url), 0) + 1, gallery.includes(url) ? gallery.length : 1, alts[url])
			: mediaName('video', 1, 1, alts[url])
	);

	function view(e: MouseEvent) {
		// 新しいタブで開く操作（Ctrl・⌘・Shift 付き、中ボタン）はブラウザに任せる
		if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		// 引用カードの中では、外側のタップ（スレッドを開く）は動かさない
		e.stopPropagation();
		const list = gallery.includes(url) ? gallery : [url];
		openImageViewer(list, list.indexOf(url), [], list.map((u) => alts[u]));
	}
</script>

{#if show}
	{#if failed}
		<span class="failed" class:thumb>
			<button
				class="placeholder"
				type="button"
				aria-label={t.note.imageRetryLabel(host)}
				onclick={(e) => {
					e.stopPropagation();
					unmarkBroken(url);
				}}><Icon name="refresh" size="1.15em" />{t.note.imageFailed}<small>{host}</small></button
			><a
				class="open"
				href={url}
				target="_blank"
				rel="noopener noreferrer"
				aria-label={t.note.imageOpenLabel}
				onclick={(e) => e.stopPropagation()}>{t.note.imageOpen}<Icon name="external" size="0.95em" /></a
			>
		</span>
	{:else if type === 'image'}
		<a class="media" class:thumb href={url} target="_blank" rel="noopener noreferrer" onclick={view}>
			<img
				src={imageSrc(url)}
				alt={name}
				loading="lazy"
				decoding="async"
				referrerpolicy="no-referrer"
				class:sized={!!dim}
				style:--w={dim?.[0]}
				style:--h={dim?.[1]}
				onerror={() => markBroken(url)}
				{@attach watchStall(url)}
			/>
		</a>
	{:else}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video
			class="media"
			src={url}
			controls
			playsinline
			preload="metadata"
			aria-label={name}
			{...{ loading: 'lazy' }}
			width="640"
			height="360"
		></video>
	{/if}
{:else}
	<button class="placeholder" class:thumb type="button" onclick={() => (revealed = true)}>
		<Icon name={type === 'image' ? 'image' : 'video'} size="1.15em" />{type === 'image' ? t.note.loadImage : t.note.loadVideo}<small
			>{host}</small
		>
	</button>
{/if}

<style>
	.media {
		display: block;
		margin-top: 0.4rem;
		max-width: 100%;
	}
	video.media {
		width: 100%;
		height: auto;
		aspect-ratio: 16 / 9;
	}
	.media img,
	video.media {
		display: block;
		max-width: 100%;
		max-height: 360px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	/* タイムラインでは小さいサムネイル。切り抜かずに全体を出す（並べるのは NoteContent の .gallery） */
	.media.thumb {
		margin-top: 0;
	}
	.media.thumb img {
		width: auto;
		height: auto;
		/* 読み込む前も押せる大きさを取っておく（小さい画像は引き伸ばさずに真ん中に出す） */
		min-width: 48px;
		min-height: 48px;
		max-height: 180px;
		object-fit: scale-down;
		border-radius: 8px;
	}
	/* 大きさが分かっている画像は、読み込む前から同じ形の枠を取る（大きい画像は縮める。小さい画像は引き伸ばさない） */
	.media img.sized {
		width: min(calc(var(--w) * 1px), calc(360px * var(--w) / var(--h)));
		height: auto;
		aspect-ratio: var(--w) / var(--h);
		object-fit: contain;
	}
	.media.thumb img.sized {
		/* 横に並べるまとまり（.gallery）の中では % が効かないので、幅は 180px の高さから決める（狭い画面では max-width で縮む） */
		width: min(calc(var(--w) * 1px), calc(180px * var(--w) / var(--h)));
		min-width: 48px;
		min-height: 48px;
		object-fit: scale-down;
	}
	/* 札の右下に「開く」を小さく重ねる（札そのものは押すと読み直すボタン） */
	.failed {
		position: relative;
		display: flex;
		margin-top: 0.4rem;
		max-width: 100%;
		width: fit-content;
	}
	.failed.thumb {
		margin-top: 0;
	}
	.failed .placeholder {
		margin-top: 0;
		/* 右下の「開く」のぶん、下と右をあけておく */
		padding-bottom: 1.35rem;
		padding-right: 1rem;
		text-align: start;
		min-width: 0;
	}
	.open {
		position: absolute;
		right: 0.35rem;
		bottom: 0.1rem;
		display: inline-flex;
		gap: 0.15rem;
		align-items: center;
		/* 押せる大きさ（24px）は取る */
		min-height: 24px;
		padding: 0 0.3rem;
		color: var(--muted);
		font-size: var(--fs-xs);
		text-decoration: underline;
	}
	.open:hover {
		color: var(--link);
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
	.placeholder.thumb {
		margin-top: 0;
		max-width: 100%;
	}
	.placeholder small {
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
