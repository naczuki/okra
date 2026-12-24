<script lang="ts">
	import Icon from './Icon.svelte';
	import { settings } from '../stores/settings.svelte';
	import { openImageViewer } from '../stores/imageViewer.svelte';
	import { mediaName } from '../nostr/content';
	import { t } from '../i18n';
	import { imageSrc, isBroken, markBroken, unmarkBroken, watchStall } from './brokenImages.svelte';
	import { inThreadView } from '../stores/threadView';
	import { untrack } from 'svelte';
	import AnimatedImage from './AnimatedImage.svelte';
	import { animatedByName } from '../stores/animation.svelte';
	import { sniffAnimated } from '../media/sniff';
	import { inPeekBlur } from '../stores/peekBlur';

	let {
		url,
		type,
		gallery = [url],
		alts = {},
		thumb = false,
		dim,
		poster,
		altMark = true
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
		/** 動画のサムネイル（imeta の image）。1コマ目が来る前に出す */
		poster?: string;
		/** 説明（alt）が付いた画像の左下に「ALT」の印を出す。記事の見出し画像など、alts を読み上げ名のためだけに渡すときは false */
		altMark?: boolean;
	} = $props();

	// 動画は画面に近づいてから読み込み始める（preload を none → metadata）。
	// TL に動画がいくつも並ぶと、ブラウザが同時に読む数を絞るので、順番待ちの動画が1コマ目の来ないまま
	// 背景の無い白い枠になっていた（2026-12-03）。近いものだけ読めば待ちが減る
	let near = $state(false);
	const posterSrc = $derived(poster);
	// サムネイルが無い動画は、URL の後ろに #t=0.2（時間の指定。サーバーには送られない）を付けて、その位置の絵を描かせる
	// （付けないと、ブラウザによっては再生するまで何も描かない）。
	// 前は 0.001 だったが、映像が少し遅れて（0.07〜0.11 秒から）始まる動画では、その位置にまだ絵が無く黒いままになり得る（2026-12-23）
	const PREVIEW_AT = 0.2;
	const previewed = $derived(!posterSrc && !url.includes('#'));
	const videoSrc = $derived(previewed ? `${url}#t=${PREVIEW_AT}` : url);
	// 絵のために進めた分は、最初に再生したときに頭へ戻す（冒頭の音が欠けないように）
	let rewoundFor = '';
	function rewind(e: Event) {
		if (!previewed || rewoundFor === url) return;
		rewoundFor = url;
		const v = e.currentTarget as HTMLVideoElement;
		if (v.currentTime <= PREVIEW_AT + 0.01) v.currentTime = 0;
	}
	function watchNear(el: HTMLVideoElement) {
		if (typeof IntersectionObserver === 'undefined') {
			near = true;
			return;
		}
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					near = true;
					io.disconnect();
				}
			},
			{ rootMargin: '600px 0px' }
		);
		io.observe(el);
		return () => io.disconnect();
	}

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

	// 覗く TL の中では、ぼかして「画像を表示」を押すまで見せない（stores/peekBlur.ts）
	const blurred = inPeekBlur();
	let unblurred = $state(false);
	const veiled = $derived(blurred && !unblurred);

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

	// 動く画像（GIF など）には、右下に再生・停止の札を出す。動くかどうかは拡張子で見て、分からなければ先頭を読んで確かめる
	let animated = $state(false);
	$effect(() => {
		const u = url;
		animated = false;
		if (type !== 'image' || !show) return;
		const byName = animatedByName(u);
		if (byName !== undefined) {
			animated = byName;
			return;
		}
		let alive = true;
		sniffAnimated(u).then((a) => {
			if (alive && a) animated = true;
		});
		return () => {
			alive = false;
		};
	});
	/** 札で切り替えたとき（undefined＝設定どおり）。押したら、もう一度押すまでそのまま */
	let playing = $state<boolean | undefined>(undefined);
	let still = $state(false);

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
	{:else if veiled && type === 'image'}
		<span class="veil-wrap" class:thumb
			><span class="veil" aria-hidden="true"
				><img src={imageSrc(url)} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></span
			><button
				type="button"
				class="unveil"
				aria-label={alts[url]?.trim() ? `${t.peek.showImage}（${t.peek.altLine(alts[url]!.trim())}）` : t.peek.showImage}
				onclick={(e) => {
					e.stopPropagation();
					unblurred = true;
				}}>{t.peek.showImage}</button
			></span
		>{#if alts[url]?.trim()}<span class="veil-alt" aria-hidden="true">{t.peek.altLine(alts[url]!.trim())}</span>{/if}
	{:else if veiled}
		<button
			class="placeholder"
			class:thumb
			type="button"
			onclick={(e) => {
				e.stopPropagation();
				unblurred = true;
			}}><Icon name="video" size="1.15em" />{t.peek.showVideo}<small>{host}</small></button
		>
	{:else if type === 'image'}
		<span class="media-wrap" class:thumb
			><a class="media" class:thumb href={url} target="_blank" rel="noopener noreferrer" onclick={view}>
				<AnimatedImage
					src={imageSrc(url)}
					alt={name}
					loading="lazy"
					decoding="async"
					referrerpolicy="no-referrer"
					class={dim ? 'sized' : ''}
					style={dim ? `--w:${dim[0]};--h:${dim[1]}` : undefined}
					onerror={() => markBroken(url)}
					{@attach watchStall(url)}
					{playing}
					bind:still
				/>
			</a>{#if altMark && alts[url]?.trim()}<span class="alt-mark" aria-hidden="true">{t.note.altBadge}</span>{/if}{#if animated}<button
					class="anim-toggle"
					type="button"
					aria-label={still ? t.note.animationPlay : t.note.animationStop}
					onclick={(e) => {
						e.stopPropagation();
						playing = still;
					}}><Icon name={still ? 'play' : 'pause'} size="0.95em" fill={still} />{t.note.animationBadge}</button
				>{/if}</span
		>
	{:else}
		<span class="video-wrap">
			<!-- svelte-ignore a11y_media_has_caption -->
			<video
				class="media"
				src={videoSrc}
				poster={posterSrc}
				controls
				playsinline
				preload={near ? 'metadata' : 'none'}
				onplay={rewind}
				aria-label={name}
				width="640"
				height="360"
				{@attach watchNear}
			></video>
		</span>
	{/if}
{:else}
	<button class="placeholder" class:thumb type="button" onclick={() => (revealed = true)}>
		<Icon name={type === 'image' ? 'image' : 'video'} size="1.15em" />{type === 'image' ? t.note.loadImage : t.note.loadVideo}<small
			>{host}</small
		>
	</button>
{/if}

<style>
	/* 覗く TL：ぼかした画像と、真ん中の「画像を表示」 */
	.veil-wrap {
		position: relative;
		display: inline-grid;
		place-items: center;
		margin-top: 0.4rem;
		max-width: 100%;
		overflow: hidden;
		border-radius: var(--media-radius);
		border: 1px solid var(--border);
		background: var(--surface-2);
		vertical-align: top;
	}
	.veil-wrap.thumb {
		margin-top: 0;
		border-radius: var(--media-radius);
	}
	.veil {
		grid-area: 1 / 1;
		display: block;
		min-width: 160px;
		min-height: 110px;
	}
	.veil img {
		display: block;
		max-width: 100%;
		max-height: 180px;
		min-width: 160px;
		min-height: 110px;
		object-fit: cover;
		filter: blur(18px);
		transform: scale(1.15);
	}
	.unveil {
		grid-area: 1 / 1;
		position: relative;
		font: inherit;
		font-size: var(--fs-s);
		font-weight: 700;
		padding: 0.4rem 1rem;
		min-height: 40px;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--surface);
		color: var(--accent);
		cursor: pointer;
	}
	.veil-alt {
		display: block;
		margin-top: 0.2rem;
		font-size: var(--fs-s);
		color: var(--muted);
		overflow-wrap: anywhere;
	}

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
	.video-wrap {
		position: relative;
		display: block;
		margin-top: 0.4rem;
		max-width: 100%;
	}
	.video-wrap video.media {
		margin-top: 0;
		/* 1コマ目が来るまで白っぽい枠にならないよう、ふつうの動画プレーヤーと同じ暗い色にする（テーマによらない） */
		background-color: #141a17;
	}
	.media :global(img),
	.media :global(canvas),
	video.media {
		display: block;
		max-width: 100%;
		max-height: 360px;
		border-radius: var(--media-radius);
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	/* タイムラインでは小さいサムネイル。切り抜かずに全体を出す（並べるのは NoteContent の .gallery） */
	.media.thumb {
		margin-top: 0;
	}
	.media.thumb :global(img),
	.media.thumb :global(canvas) {
		width: auto;
		height: auto;
		/* 読み込む前も押せる大きさを取っておく（小さい画像は引き伸ばさずに真ん中に出す） */
		min-width: 48px;
		min-height: 48px;
		max-height: 180px;
		object-fit: scale-down;
		border-radius: var(--media-radius);
	}
	/* 大きさが分かっている画像は、読み込む前から同じ形の枠を取る（大きい画像は縮める。小さい画像は引き伸ばさない） */
	.media :global(img.sized),
	.media :global(canvas.sized) {
		width: min(calc(var(--w) * 1px), calc(360px * var(--w) / var(--h)));
		height: auto;
		aspect-ratio: var(--w) / var(--h);
		object-fit: contain;
	}
	.media.thumb :global(img.sized),
	.media.thumb :global(canvas.sized) {
		/* 並べるまとまり（.gallery、flex）の中では % が効かないので、幅は 180px の高さから決める（狭い画面では max-width で縮む） */
		width: min(calc(var(--w) * 1px), calc(180px * var(--w) / var(--h)));
		min-width: 48px;
		min-height: 48px;
		object-fit: scale-down;
	}
	/* 動く画像の右下に重ねる再生・停止の札。どんな画像の上でも読めるよう、テーマによらず濃い下地に白い字 */
	.media-wrap {
		position: relative;
		display: block;
		width: fit-content;
		max-width: 100%;
	}
	.anim-toggle {
		position: absolute;
		right: 6px;
		bottom: 6px;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		/* 押せる大きさ（24px 以上）を取る */
		min-height: 32px;
		padding: 0 0.6rem 0 0.45rem;
		border: 1px solid rgb(255 255 255 / 0.55);
		border-radius: 999px;
		background: rgb(16 22 19 / 0.78);
		color: #fff;
		font: inherit;
		font-size: var(--fs-xs);
		font-weight: 700;
		letter-spacing: 0.04em;
		line-height: 1;
		cursor: pointer;
	}
	/* 説明（alt）がある画像の左下の印。見て分かればよいので押せない飾り（説明は画像の読み上げ名で既に読まれる）。
	   右下の GIF の札（押せる）と分けるため、枠も丸みも無い半透明の小さな札にする。
	   下地の濃さ 0.54 は、真っ白な画像の上でも白い字とのコントラストが 4.5:1（WCAG AA）をぎりぎり超える値（4.59:1） */
	.alt-mark {
		position: absolute;
		left: 6px;
		bottom: 6px;
		padding: 0.2rem 0.3rem;
		border-radius: 3px;
		background: rgb(0 0 0 / 0.54);
		color: #fff;
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		line-height: 1;
		pointer-events: none;
	}
	.anim-toggle:focus-visible {
		outline: 3px solid #fff;
		outline-offset: 1px;
		box-shadow: 0 0 0 5px #10161a;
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
		border-radius: var(--media-radius);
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
