<script lang="ts">
	// 本文の画像・投稿画面に添付した画像や動画を押したときに、アプリの中で画面いっぱいに大きく出す。
	// 前後の画像へは左右のボタン・矢印キー・左右のスワイプで（動画の上のスワイプは再生の操作に任せる）。
	// 閉じるのはボタン・画像の外を押す・Esc・戻る操作
	import Icon from './Icon.svelte';
	import { imageViewer } from '../stores/imageViewer.svelte';
	import { mediaName } from '../nostr/content';
	import { t } from '../i18n';
	import { imageSrc } from './brokenImages.svelte';

	let dialog = $state<HTMLDialogElement>();
	const count = $derived(imageViewer.urls.length);
	const url = $derived(imageViewer.urls[imageViewer.index]);
	const video = $derived(!!imageViewer.videos[imageViewer.index]);
	const hasVideo = $derived(imageViewer.videos.some(Boolean));
	// 読み上げ名：説明（imeta の alt）か「画像 2枚目（全3枚）」。画像と動画が混ざるときは、それぞれの中で数える
	// 画像の説明（imeta の alt）。画像の下に出す（動画は再生の操作と重なるので出さない）
	const altText = $derived(video ? undefined : imageViewer.alts[imageViewer.index]?.trim() || undefined);
	const name = $derived.by(() => {
		const same = imageViewer.urls.map((_, i) => !!imageViewer.videos[i] === video);
		const n = same.slice(0, imageViewer.index + 1).filter(Boolean).length;
		const total = same.filter(Boolean).length;
		return mediaName(video ? 'video' : 'image', n, total, imageViewer.alts[imageViewer.index]);
	});

	$effect(() => {
		if (!dialog) return;
		if (imageViewer.open && !dialog.open) dialog.showModal();
		else if (!imageViewer.open && dialog.open) dialog.close();
	});

	function close() {
		imageViewer.open = false;
	}

	function go(step: number) {
		if (count < 2) return;
		imageViewer.index = (imageViewer.index + step + count) % count;
	}

	// 投稿欄の添付から開いたときだけ：いま出している1枚を前後に移す（投稿欄の並びも変わる）
	let moved = $state('');
	function shift(d: -1 | 1) {
		const from = imageViewer.index;
		const to = from + d;
		if (!imageViewer.move || to < 0 || to >= count) return;
		imageViewer.move(from, to);
		const swap = <T,>(list: T[]) => {
			if (list.length <= Math.max(from, to)) return list;
			const next = [...list];
			[next[from], next[to]] = [next[to], next[from]];
			return next;
		};
		imageViewer.urls = swap(imageViewer.urls);
		imageViewer.videos = swap(imageViewer.videos);
		imageViewer.alts = swap(imageViewer.alts);
		imageViewer.index = to;
		moved = t.note.viewerMoved(to + 1, count);
	}

	$effect(() => {
		if (!imageViewer.open) moved = '';
	});

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowLeft') {
			e.preventDefault();
			go(-1);
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			go(1);
		}
	}

	// 左右のスワイプで前後へ（指・ペンだけ）。スワイプのあとの click では閉じない
	let start: { x: number; y: number } | undefined;
	let swiped = false;

	function onpointerdown(e: PointerEvent) {
		swiped = false;
		// 動画の上の指の操作（再生位置の移動など）は前後に送らない
		const onVideo = e.target instanceof HTMLVideoElement;
		start = e.pointerType === 'mouse' || onVideo ? undefined : { x: e.clientX, y: e.clientY };
	}

	function onpointerup(e: PointerEvent) {
		if (!start) return;
		const dx = e.clientX - start.x;
		const dy = e.clientY - start.y;
		start = undefined;
		if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
			swiped = true;
			go(dx < 0 ? 1 : -1);
		}
	}

	// 画面いっぱいのダイアログなので、::backdrop ではなく画像の外（暗いところ）を押したかを自分で見る
	function onStageClick(e: MouseEvent) {
		if (swiped) {
			swiped = false;
			return;
		}
		if (e.target === e.currentTarget) close();
	}
</script>

<dialog bind:this={dialog} class="viewer" aria-label={hasVideo ? t.note.viewerMedia : t.note.viewerImage} onclose={close} {onkeydown}>
	{#if imageViewer.open && url}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (キーボードでは Esc・閉じるボタンで閉じる) -->
		<div class="stage" onclick={onStageClick} {onpointerdown} {onpointerup}>
			{#key url}
				{#if video}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video src={url} controls autoplay playsinline aria-label={name}></video>
				{:else}
					<!-- 直接では読み込めなかった画像は、TL と同じく中継（/api/image）を通す -->
					<img src={imageSrc(url)} alt={name} decoding="async" referrerpolicy="no-referrer" />
				{/if}
			{/key}
		</div>
		{#if altText}
			<!-- 読み上げでは画像の名前として読まれるので、ここは見た目だけ -->
			<p class="alt-caption" class:above-moves={!!imageViewer.move && count > 1} aria-hidden="true">
				<span class="alt-tag">{t.note.altBadge}</span>{altText}
			</p>
		{/if}
		{#if count > 1}
			<button type="button" class="round nav prev" aria-label={hasVideo ? t.note.viewerPrev : t.note.viewerPrevImage} onclick={() => go(-1)}>
				<Icon name="chevron-left" size={26} />
			</button>
			<button type="button" class="round nav next" aria-label={hasVideo ? t.note.viewerNext : t.note.viewerNextImage} onclick={() => go(1)}>
				<Icon name="chevron-right" size={26} />
			</button>
		{/if}
		{#if imageViewer.move && count > 1}
			<!-- 並べ替え（投稿欄の添付から開いたとき）。端では押せない -->
			<div class="moves">
				<button type="button" class="pill" disabled={imageViewer.index === 0} onclick={() => shift(-1)}
					><Icon name="chevron-left" size={18} />{t.note.viewerMoveBack}</button
				>
				<button type="button" class="pill" disabled={imageViewer.index === count - 1} onclick={() => shift(1)}
					>{t.note.viewerMoveForward}<Icon name="chevron-right" size={18} /></button
				>
			</div>
			<p class="visually-hidden" role="status">{moved}</p>
		{/if}
		<div class="bar">
			{#if count > 1}<span class="count">{imageViewer.index + 1} / {count}</span>{/if}
			<a
				class="round"
				href={url}
				target="_blank"
				rel="noopener noreferrer"
				aria-label={video ? t.note.viewerOpenVideo : t.note.viewerOpenImage}
				title={video ? t.note.viewerOpenVideo : t.note.viewerOpenImage}><Icon name="external" size={20} /></a
			>
			<!-- svelte-ignore a11y_autofocus (開いたときは閉じるボタンに) -->
			<button type="button" class="round" aria-label={t.common.close} title={t.common.close} autofocus onclick={close}>
				<Icon name="close" size={22} />
			</button>
		</div>
	{/if}
</dialog>

<style>
	.viewer {
		width: 100vw;
		height: 100dvh;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: #fff;
		overflow: hidden;
		/* 中でのスクロールの操作を下の画面に伝えない */
		overscroll-behavior: contain;
	}
	.viewer::backdrop {
		background: rgb(0 0 0 / 0.94);
		overflow: hidden;
		overscroll-behavior: contain;
	}
	.stage {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		/* 横のスワイプは自分で受け取る（ピンチでの拡大はブラウザに任せる） */
		touch-action: pinch-zoom;
	}
	.stage img,
	.stage video {
		display: block;
		max-width: calc(100vw - 24px);
		max-height: calc(100dvh - 120px);
		object-fit: contain;
		user-select: none;
		-webkit-user-drag: none;
	}
	.round {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: rgb(0 0 0 / 0.55);
		color: #fff;
		cursor: pointer;
	}
	.round:hover {
		background: rgb(0 0 0 / 0.8);
	}
	.round:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 2px;
	}
	.bar {
		position: absolute;
		top: 0;
		right: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) 8px 8px;
	}
	.count {
		padding: 0 0.4rem;
		font-size: 0.9rem;
		font-variant-numeric: tabular-nums;
		text-shadow: 0 1px 2px rgb(0 0 0 / 0.8);
	}
	.moves {
		position: absolute;
		left: 50%;
		bottom: max(12px, env(safe-area-inset-bottom));
		translate: -50% 0;
		display: flex;
		gap: 0.5rem;
	}
	.pill {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		min-height: 44px;
		padding: 0 0.9rem;
		border: 1px solid rgb(255 255 255 / 0.5);
		border-radius: 999px;
		background: rgb(0 0 0 / 0.55);
		color: #fff;
		font: inherit;
		font-size: 0.9rem;
		white-space: nowrap;
		cursor: pointer;
	}
	.pill:hover:not(:disabled) {
		background: rgb(0 0 0 / 0.8);
	}
	.pill:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.pill:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 2px;
	}
	/* 画像の説明。画面の下に、長ければ中でスクロール */
	.alt-caption {
		position: absolute;
		left: 50%;
		bottom: max(12px, env(safe-area-inset-bottom));
		translate: -50% 0;
		width: min(calc(100vw - 24px), 40rem);
		max-height: 30dvh;
		overflow-y: auto;
		margin: 0;
		padding: 0.5rem 0.75rem;
		border: 1px solid rgb(255 255 255 / 0.3);
		border-radius: 8px;
		background: rgb(0 0 0 / 0.75);
		color: #fff;
		font-size: 0.9rem;
		line-height: 1.55;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.alt-caption.above-moves {
		bottom: calc(max(12px, env(safe-area-inset-bottom)) + 56px);
	}
	.alt-tag {
		display: inline-block;
		margin-right: 0.5rem;
		padding: 0.1rem 0.3rem;
		border: 1px solid rgb(255 255 255 / 0.7);
		border-radius: 3px;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		line-height: 1.2;
		vertical-align: 0.1em;
	}
	.nav {
		position: absolute;
		top: 50%;
		translate: 0 -50%;
	}
	.prev {
		left: max(8px, env(safe-area-inset-left));
	}
	.next {
		right: max(8px, env(safe-area-inset-right));
	}
</style>
