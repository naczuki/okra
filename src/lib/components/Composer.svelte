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
	// 見えている範囲はページの上をずれて動けるので、fixed のシートもそのままだと一緒に画面の上でずれる。
	// そこで、開いている間はシートを見えている範囲の上端からの位置に置き直し（offsetTop の分ずらす）、
	// 高さを見えている高さ以下に合わせる。
	// eHagaki（Web Component）は自分の枠の中でしかキーボードに合わせないので、枠をこちらで合わせる必要がある。
	// ただしずれを後から追うと、キーボードを出したまま TL をスクロールしたときにシートが揺れて見える（2026-11-23 に実機で）。
	// そこで okra の投稿画面では、VirtualKeyboard API（Chromium 94〜、Safari は未対応）で開いている間だけ
	// キーボードをページに重ねる設定（overlaysContent）にして、見えている範囲を縮めない＝ずれないようにする。
	// キーボードの高さは geometrychange で受け取る。使えないブラウザでは、これまでどおりずれを追う
	let keyboardInset = $state(0);
	let visibleHeight = $state<number | null>(null);
	let viewportTop = $state(0);

	interface VirtualKeyboardLike extends EventTarget {
		overlaysContent: boolean;
		readonly boundingRect: DOMRect;
	}

	$effect(() => {
		if (!composer.open) return;
		const vv = window.visualViewport;
		if (!vv) return;
		const vk = settings.newComposer
			? (navigator as Navigator & { virtualKeyboard?: VirtualKeyboardLike }).virtualKeyboard
			: undefined;
		let overlay = false;
		if (vk) {
			try {
				vk.overlaysContent = true;
				overlay = vk.overlaysContent === true;
			} catch {
				overlay = false;
			}
		}
		let frame = 0;
		const measure = () => {
			frame = 0;
			if (overlay && vk) {
				// キーボードはページに重なっている（見えている範囲は縮まない）。高さはキーボードの大きさから
				const kb = Math.max(0, Math.round(vk.boundingRect.height));
				keyboardInset = kb;
				visibleHeight = kb > 0 ? Math.floor(window.innerHeight - kb) : null;
				viewportTop = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(vv.offsetTop));
				return;
			}
			// ピンチで拡大しているときは合わせない（シートが縮んで見づらくなるため）
			if (vv.scale > 1.01) {
				keyboardInset = 0;
				visibleHeight = null;
				viewportTop = 0;
				return;
			}
			const layoutHeight = document.documentElement.clientHeight;
			keyboardInset = Math.max(0, Math.round(layoutHeight - (vv.offsetTop + vv.height)));
			visibleHeight = Math.floor(vv.height);
			viewportTop = Math.max(0, Math.round(vv.offsetTop));
		};
		const update = () => {
			if (!frame) frame = requestAnimationFrame(measure);
		};
		// ずれ（scroll）はその場で追う（1フレーム遅れるとシートが揺れて見えるため）
		const follow = () => {
			if (vv.scale <= 1.01) viewportTop = Math.max(0, Math.round(vv.offsetTop));
		};
		measure();
		vv.addEventListener('resize', update);
		vv.addEventListener('scroll', follow);
		vv.addEventListener('scroll', update);
		if (overlay) vk?.addEventListener('geometrychange', update);
		return () => {
			if (frame) cancelAnimationFrame(frame);
			vv.removeEventListener('resize', update);
			vv.removeEventListener('scroll', follow);
			vv.removeEventListener('scroll', update);
			if (overlay && vk) {
				vk.removeEventListener('geometrychange', update);
				try {
					vk.overlaysContent = false;
				} catch {
					// 戻せなくても続ける
				}
			}
			keyboardInset = 0;
			visibleHeight = null;
			viewportTop = 0;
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

	/** ダイアログ（絵文字のピッカーなど）の中か */
	const inDialog = (target: EventTarget | null) => target instanceof Element && !!target.closest('dialog');

	function onKeydown(e: KeyboardEvent) {
		// 変換中の Esc は変換の取り消しなので閉じない
		// 投稿画面の中で使った Esc（絵文字の候補を閉じるなど）と、上に開いたダイアログ（絵文字のピッカー）の Esc でも閉じない
		if (e.key === 'Escape' && composer.open && !e.isComposing && !e.defaultPrevented && !inDialog(e.target)) {
			closeComposer();
		}
	}

	// 開いていても、シートの外のスワイプは下の画面（タイムライン・重ねた画面の中身）がそのままスクロールする。
	// 暗い背景はタッチを素通しにして（pointer-events: none）、外を「タップ」したときだけ閉じる。
	// そのタップは下の投稿などに届かないように止める（届くとスレッドが開いたりする）
	let sheet = $state<HTMLElement>();
	$effect(() => {
		if (!composer.open) return;
		let downOutside = false;
		// 上に開いたダイアログ（絵文字のピッカーなど）の中のタップは、シートの外でも閉じない
		const outside = (target: EventTarget | null) =>
			!(target instanceof Node && sheet?.contains(target)) && !inDialog(target);
		const onPointerDown = (e: PointerEvent) => {
			downOutside = outside(e.target);
		};
		const onClick = (e: MouseEvent) => {
			if (!downOutside || !outside(e.target)) return;
			downOutside = false;
			e.preventDefault();
			e.stopPropagation();
			closeComposer();
		};
		window.addEventListener('pointerdown', onPointerDown, true);
		window.addEventListener('click', onClick, true);
		return () => {
			window.removeEventListener('pointerdown', onPointerDown, true);
			window.removeEventListener('click', onClick, true);
		};
	});

	// 閉じたら入力欄からフォーカスを外す（キーボードを確実に閉じる）
	$effect(() => {
		if (composer.open || !sheet) return;
		const active = document.activeElement;
		if (active instanceof HTMLElement && sheet.contains(active)) active.blur();
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if composer.open}
	<div class="backdrop" aria-hidden="true"></div>
{/if}

<div
	bind:this={sheet}
	class="sheet"
	class:open={composer.open}
	class:keyboard={keyboardInset > 0}
	style:--keyboard-inset="{keyboardInset}px"
	style:--visible-height={visibleHeight === null ? null : `${visibleHeight}px`}
	style:--viewport-top="{viewportTop}px"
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
		z-index: 40;
		/* タッチは素通しにして、外のスワイプで下の画面がスクロールするようにする（外のタップで閉じるのはスクリプトで） */
		pointer-events: none;
	}
	.sheet {
		position: fixed;
		/* 高さは画面の約1/3に固定する（キーボードの表示で高さを変えない。
		   見えている高さがそれより小さいときだけ、はみ出さないよう縮める） */
		--sheet-height: min(33svh, calc(var(--visible-height, 100svh) - 9svh));
		/* 画面の上寄り（上から約8%）に浮かせて出す。キーボードは下から出るので、この位置ならキーボードとぶつからない。
		   位置は下端からの距離で決め、単位は svh（URL バーが出ているときの高さ。URL バーの出入りで変わらない）にする。
		   Android の Chrome は、スクロールで URL バーが出入りするたびに fixed の基準の大きさを変える
		   （上端は URL バーと一緒に動き、下端は画面の下のまま）。前の top: 8dvh・height: 33dvh だと、
		   そのたびに位置と高さが計算し直されて、TL をスクロールするとシートが少し動いて見えた（2026-11-23） */
		bottom: calc(100svh - 8svh - var(--sheet-height));
		left: 0.5rem;
		right: 0.5rem;
		margin: 0 auto;
		max-width: 640px;
		height: var(--sheet-height);
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border-radius: 16px;
		box-shadow: 0 8px 30px rgb(0 0 0 / 0.25);
		z-index: 41;
		/* シートの上のスワイプは下の画面に伝えない。中身が溢れていなくても効くように、シート自体をスクロールの入れ物にする
		  （overflow: hidden＋overscroll-behavior。溢れていない入れ物で効くのは Chrome 144 から。Safari では効かず、下の画面が動くことがある） */
		overflow: hidden;
		overscroll-behavior: contain;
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
		/* キーボード表示中に見えている範囲がずれても、シートは画面の同じ位置に留める */
		translate: 0 var(--viewport-top, 0px);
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
