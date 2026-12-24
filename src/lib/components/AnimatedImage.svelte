<script lang="ts">
	// 動くかもしれない画像（投稿の画像・カスタム絵文字・アイコン・バナー）。
	// 設定の「アニメーション画像の再生」に合わせて、決めた秒数（画面に入ってから数える）を過ぎたら止める。
	// img の GIF は止められないので、止めるときは読み込んだ絵を canvas に写して、そちらを出す
	// （drawImage は動く画像なら1コマ目を描く。よそのサーバーの画像でも、描いて見せるだけならできる）。
	// 動かない画像を写しても見た目は同じなので、動くかどうかは中身までは確かめない（札を出す Media だけが確かめる）。
	// 拡張子で動かないと分かるもの（.jpg など）と SVG の data: URL は、はじめから写さない
	import type { HTMLImgAttributes } from 'svelte/elements';
	import { untrack } from 'svelte';
	import { animatedByName, animationSeconds, onceVisible } from '../stores/animation.svelte';

	let {
		src,
		alt = '',
		class: cls = '',
		style,
		title,
		'aria-label': ariaLabel,
		playing,
		still = $bindable(false),
		cover = false,
		...rest
	}: HTMLImgAttributes & {
		src: string;
		/** 札で切り替えたとき。true＝ずっと動かす、false＝止める、undefined＝設定どおり */
		playing?: boolean;
		/** 今止めているか（札の形を決めるのに使う） */
		still?: boolean;
		/** object-fit: cover の画像（アイコン・バナー）。canvas には object-fit が効かないので、見えている形に切り抜いて写す */
		cover?: boolean;
	} = $props();

	let img = $state<HTMLImageElement>();
	let canvas = $state<HTMLCanvasElement>();
	let loaded = $state(false);
	let drawn = $state(false);
	let expired = $state(false);
	let failed = $state(false);
	const maybeAnimated = $derived(!src.startsWith('data:image/svg') && animatedByName(src) !== false);
	const seconds = $derived(maybeAnimated ? animationSeconds() : Infinity);

	// 画像や設定が変わったら、また最初から数える
	$effect(() => {
		void src;
		void seconds;
		untrack(() => {
			expired = false;
			drawn = false;
			failed = false;
		});
	});
	$effect(() => {
		void src;
		untrack(() => (loaded = !!img?.complete && (img?.naturalWidth ?? 0) > 0));
	});

	$effect(() => {
		still = playing === undefined ? seconds === 0 || expired : !playing;
	});
	// 動かしたら canvas は外れるので、次に止めたときは新しい canvas に描き直す
	$effect(() => {
		if (!still) untrack(() => (drawn = false));
	});

	// 決めた秒数を、画面に入ってから数える
	$effect(() => {
		if (playing !== undefined || !img || expired || !(seconds > 0 && seconds < Infinity)) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const s = seconds;
		const stop = onceVisible(img, () => {
			timer = setTimeout(() => (expired = true), s * 1000);
		});
		return () => {
			stop();
			clearTimeout(timer);
		};
	});

	/** 大きい画像は canvas を小さめにする（見た目の大きさは CSS の max-width などで決まる） */
	const MAX_EDGE = 2048;

	$effect(() => {
		if (!still || !loaded || !img || !canvas || drawn) return;
		const w = img.naturalWidth;
		const h = img.naturalHeight;
		if (!w || !h) return;
		// 写す元の範囲（cover は見えている枠の形に真ん中を切り抜く）と、canvas の大きさ
		let sx = 0,
			sy = 0,
			sw = w,
			sh = h,
			cw = w,
			ch = h;
		if (cover && img.clientWidth > 0 && img.clientHeight > 0) {
			const box = img.clientWidth / img.clientHeight;
			if (w / h > box) {
				sw = h * box;
				sx = (w - sw) / 2;
			} else {
				sh = w / box;
				sy = (h - sh) / 2;
			}
			const dpr = window.devicePixelRatio || 1;
			cw = Math.min(sw, img.clientWidth * dpr);
			ch = Math.min(sh, img.clientHeight * dpr);
		}
		const scale = Math.min(1, MAX_EDGE / Math.max(cw, ch));
		canvas.width = Math.max(1, Math.round(cw * scale));
		canvas.height = Math.max(1, Math.round(ch * scale));
		try {
			canvas.getContext('2d')?.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
			drawn = true;
		} catch {
			// 描けないときは画像のまま（止まらないが、見えなくなるよりよい）
			failed = true;
		}
	});

	const label = $derived(ariaLabel ?? alt);
	const hideImg = $derived(still && drawn);
</script>

<img
	bind:this={img}
	{...rest}
	{src}
	{alt}
	{title}
	aria-label={ariaLabel}
	class={[cls, loaded && 'loaded']}
	style={style}
	style:visibility={still && !drawn && !failed ? 'hidden' : undefined}
	style:display={hideImg ? 'none' : undefined}
	onload={() => (loaded = true)}
/>{#if still}<canvas
		bind:this={canvas}
		class={[cls, loaded && 'loaded']}
		{style}
		{title}
		role={label ? 'img' : undefined}
		aria-label={label || undefined}
		aria-hidden={label ? undefined : 'true'}
		style:display={hideImg ? undefined : 'none'}
	></canvas>{/if}
