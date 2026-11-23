<script lang="ts">
	import { customEmojis } from '../nostr/session.svelte';
	import { auth } from '../stores/auth.svelte';
	import {
		closeComposer,
		composer,
		EHAGAKI_BASE,
		EHAGAKI_MODULE,
		emojiCatalog,
		resetDraft,
		setComposerElement,
		submitComposerPost,
		uploadComposerMedia,
		type EHagakiComposerElement
	} from '../stores/composer.svelte';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import ComposerForm from './ComposerForm.svelte';

	let host = $state<HTMLElement>();
	let element: EHagakiComposerElement | null = null;
	let mountedFor: string | null = null;

	// ログインしている間だけ eHagaki を1つ置く（1ドキュメント1インスタンスの制約）
	$effect(() => {
		const pk = auth.pubkey;
		if (!host) return;
		if (!pk) {
			teardown();
			return;
		}
		// okra の投稿画面にしているときは eHagaki を読み込まない
		if (settings.newComposer) return;
		if (!composer.wanted || mountedFor === pk) return;
		// 別のアカウントのものが残っていれば外してから置き直す。開いている状態（open）は変えない
		// （前は open も閉じていたので、読み込む前に投稿ボタンを押すとシートがすぐ閉じていた）
		removeElement();
		void mount(pk, host);
	});

	async function mount(pk: string, target: HTMLElement) {
		mountedFor = pk;
		composer.error = '';
		try {
			await import(/* @vite-ignore */ EHAGAKI_MODULE);
			if (mountedFor !== pk) return;
			const el = document.createElement('ehagaki-composer') as EHagakiComposerElement;
			el.assetBase = EHAGAKI_BASE;
			// Host-owned Composer Lite：投稿の組み立て・署名・送信とアップロードは okra がする。
			// つなぐ前に一度だけ設定する（あとから変えられない）
			el.configureHostOwned({
				submit: submitComposerPost,
				uploadMedia: uploadComposerMedia,
				contentWarningEnabled: true,
				hashtagPinEnabled: true
			});
			el.addEventListener('ehagaki-post-success', () => {
				toast('投稿しました');
				closeComposer();
				el.setContext({ reply: null, quotes: null }).catch(() => {});
			});
			// 投稿の失敗は submitComposerPost が理由つきで知らせる（ここでは重ねて出さない）
			el.addEventListener('ehagaki-initialization-error', (e) => {
				composer.error = (e as CustomEvent<{ message: string }>).detail?.message ?? '初期化に失敗しました';
			});
			// 圧縮の強さは okra の設定から渡す（Lite には eHagaki の設定画面が無い。渡した値は eHagaki が保存し、圧縮のたびに読む）
			const settingsReady = el.setSettings({
				locale: 'ja',
				themeMode: 'system',
				imageQualityLevel: settings.imageQuality,
				videoQualityLevel: settings.videoQuality
			});
			const emojisReady = el.setCustomEmojis(emojiCatalog(customEmojis()));
			target.append(el);
			element = el;
			setComposerElement(el);
			await el.whenReady();
			await settingsReady;
			await emojisReady.catch(() => {});
			if (element === el) composer.ready = true;
		} catch (e) {
			composer.error = `投稿画面（eHagaki）を読み込めませんでした：${errorText(e)}`;
		}
	}

	// 設定で圧縮の強さを変えたら、読み込み済みの eHagaki にも伝える
	$effect(() => {
		const quality = { imageQualityLevel: settings.imageQuality, videoQualityLevel: settings.videoQuality };
		if (!composer.ready || !element) return;
		element.setSettings(quality).catch(() => {});
	});

	// 自分のカスタム絵文字（絵文字リストと、そこから参照している絵文字セット）が変わったら eHagaki にも渡し直す。
	// Lite は自分ではリレーから読まない
	$effect(() => {
		const catalog = emojiCatalog(customEmojis());
		if (!composer.ready || !element) return;
		element.setCustomEmojis(catalog).catch(() => {});
	});

	// スマホのキーボード対策。Android の Chrome（既定）も iPhone の Safari も、キーボードが出ると
	// 見えている範囲（visualViewport）だけが縮み、fixed の基準（レイアウトビューポート）は縮まない。
	// 下に固定したシートがそのままだと、キーボードに隠れるか、上側（「閉じる」と eHagaki の上部）が画面外に出る。
	// そこで、開いている間はシートの下端を見えている範囲の下端に、高さを見えている高さ以下に合わせる。
	// eHagaki（Web Component）は自分の枠の中でしかキーボードに合わせないので、枠をこちらで合わせる必要がある
	let keyboardInset = $state(0);
	let visibleHeight = $state<number | null>(null);

	$effect(() => {
		if (!composer.open) return;
		const vv = window.visualViewport;
		if (!vv) return;
		let frame = 0;
		const measure = () => {
			frame = 0;
			// ピンチで拡大しているときは合わせない（シートが縮んで見づらくなるため）
			if (vv.scale > 1.01) {
				keyboardInset = 0;
				visibleHeight = null;
				return;
			}
			const layoutHeight = document.documentElement.clientHeight;
			keyboardInset = Math.max(0, Math.round(layoutHeight - (vv.offsetTop + vv.height)));
			visibleHeight = Math.floor(vv.height);
		};
		const update = () => {
			if (!frame) frame = requestAnimationFrame(measure);
		};
		measure();
		vv.addEventListener('resize', update);
		vv.addEventListener('scroll', update);
		return () => {
			if (frame) cancelAnimationFrame(frame);
			vv.removeEventListener('resize', update);
			vv.removeEventListener('scroll', update);
			keyboardInset = 0;
			visibleHeight = null;
		};
	});

	function removeElement() {
		element?.remove();
		element = null;
		mountedFor = null;
		setComposerElement(null);
	}

	/** ログアウトしたとき：eHagaki を外して閉じる */
	function teardown() {
		removeElement();
		resetDraft();
		composer.open = false;
		composer.wanted = false;
	}

	function onKeydown(e: KeyboardEvent) {
		// 変換中の Esc は変換の取り消しなので閉じない
		if (e.key === 'Escape' && composer.open && !e.isComposing) closeComposer();
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if composer.open}
	<button type="button" class="backdrop" aria-label="投稿画面を閉じる" onclick={closeComposer}></button>
{/if}

<div
	class="sheet"
	class:open={composer.open}
	class:keyboard={keyboardInset > 0}
	style:--keyboard-inset="{keyboardInset}px"
	style:--visible-height={visibleHeight === null ? null : `${visibleHeight}px`}
	role="dialog"
	aria-modal="true"
	aria-label="投稿"
	inert={!composer.open ? true : undefined}
>
	<div class="head">
		<span class="label">{composer.label || '投稿'}</span>
		<button type="button" onclick={closeComposer}>閉じる</button>
	</div>
	{#if settings.newComposer}
		<div class="form-host"><ComposerForm /></div>
	{:else if composer.error}
		<p class="error">{composer.error}</p>
	{:else if !composer.ready}
		<p class="loading">投稿画面を準備しています…</p>
	{/if}
	<div class="host" bind:this={host} hidden={settings.newComposer}></div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.35);
		border: none;
		z-index: 40;
	}
	.sheet {
		position: fixed;
		/* 下端ではなく、画面の上寄り（上から約8%）に浮かせて出す。
		   キーボードは下から出るので、この位置ならキーボードとぶつからない */
		top: 8dvh;
		left: 0.5rem;
		right: 0.5rem;
		margin: 0 auto;
		max-width: 640px;
		/* 高さは画面の約1/3に固定する（キーボードの表示で高さを変えない。
		   見えている高さがそれより小さいときだけ、はみ出さないよう縮める） */
		height: min(33dvh, var(--visible-height, 100dvh));
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border-radius: 16px;
		box-shadow: 0 8px 30px rgb(0 0 0 / 0.25);
		z-index: 41;
		transform: translateY(-8px);
		opacity: 0;
		visibility: hidden;
		transition:
			transform 0.22s ease,
			opacity 0.22s ease,
			visibility 0s linear 0.22s;
	}
	.sheet.keyboard {
		/* 下端はキーボードの上なので、ホームバーの分の余白はいらない */
		padding-bottom: 0;
	}
	.sheet.open {
		transform: none;
		opacity: 1;
		visibility: visible;
		transition:
			transform 0.22s ease,
			opacity 0.22s ease;
	}
	@media (prefers-reduced-motion: reduce) {
		.sheet,
		.sheet.open {
			transition: none;
		}
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem 0.5rem 1rem;
		border-bottom: 1px solid var(--border);
		flex: none;
	}
	.label {
		flex: 1;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.head button {
		font: inherit;
		background: none;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 0.25rem 0.8rem;
		color: var(--text);
		cursor: pointer;
	}
	.host,
	.form-host {
		flex: 1;
		min-height: 0;
	}
	.host[hidden] {
		display: none;
	}
	.host :global(ehagaki-composer) {
		display: block;
		height: 100%;
	}
	.error,
	.loading {
		margin: 0;
		padding: 0.75rem 1rem;
		font-size: 0.9rem;
	}
	.error {
		color: var(--danger);
	}
	.loading {
		color: var(--muted);
	}
</style>
