<script lang="ts">
	import CloseButton from './CloseButton.svelte';
	/**
	 * 投稿シート（画面の上寄りに浮かぶ枠）。中身は okra の投稿画面（ComposerForm.svelte）。
	 * 前は eHagaki（Host-owned Composer Lite）を埋め込んでいたが、2026-11-23 に外した
	 */
	import { auth } from '../stores/auth.svelte';
	import { closeComposer, composer, composerLabel, resetDraft } from '../stores/composer.svelte';
	import { canPopout, closeComposerWindow, composerWindow, popOut } from '../stores/composerWindow.svelte';
	import ComposerForm from './ComposerForm.svelte';
	import Icon from './Icon.svelte';
	import { t } from '../i18n';

	// ログアウトしたら閉じて、書きかけを消す（ほかのアカウントでログインし直したときに残らないように）
	$effect(() => {
		if (auth.pubkey) return;
		closeComposerWindow();
		resetDraft();
		composer.open = false;
	});

	// PC では投稿欄を別ウィンドウに出せる（src/lib/stores/composerWindow.svelte.ts）
	const popoutable = canPopout();

	// スマホのキーボード対策。Android の Chrome（既定）も iPhone の Safari も、キーボードが出ると
	// 見えている範囲（visualViewport）だけが縮み、fixed の基準（レイアウトビューポート）は縮まない。
	// 見えている範囲はページの上をずれて動けるので、fixed のシートもそのままだと一緒に画面の上でずれる。
	// そこで、開いている間はシートを見えている範囲の上端からの位置に置き直し（offsetTop の分ずらす）、
	// 高さを見えている高さ以下に合わせる。
	// ただしずれを後から追うと、キーボードを出したまま TL をスクロールしたときにシートが揺れて見える（2026-11-23 に実機で）。
	// そこで、VirtualKeyboard API（Chromium 94〜、Safari は未対応）で開いている間だけ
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
		const vk = (navigator as Navigator & { virtualKeyboard?: VirtualKeyboardLike }).virtualKeyboard;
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

	/** ダイアログ（絵文字のピッカーなど）か、浮かせたメニュー（並べた画像の印のメニュー）の中か */
	const inDialog = (target: EventTarget | null) =>
		target instanceof Element &&
		(!!target.closest('dialog, [popover]') || !!sheet?.querySelector(':popover-open'));

	function onKeydown(e: KeyboardEvent) {
		// 変換中の Esc は変換の取り消しなので閉じない
		// 投稿画面の中で使った Esc（絵文字の候補を閉じるなど）と、上に開いたダイアログ（絵文字のピッカー）の Esc でも閉じない
		if (e.key === 'Escape' && composer.open && !e.isComposing && !e.defaultPrevented && !inDialog(e.target)) {
			closeComposer();
		}
		if (e.key === 'Tab' && composer.open && !e.defaultPrevented && !inDialog(e.target)) keepFocusInside(e);
	}

	// キーボードのフォーカスはシートの中だけを回す（Tab で外のタイムラインやヘッダーへ出ないように）。
	// <dialog> や背景の inert にすると、シートの外のスワイプで下の画面をスクロールできなくなるので、Tab キーだけを扱う
	const FOCUSABLE =
		'a[href], button, input, textarea, select, summary, iframe, audio[controls], video[controls], [contenteditable], [tabindex]';
	function focusables(): HTMLElement[] {
		if (!sheet) return [];
		return [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
			(el) =>
				el.tabIndex >= 0 &&
				!(el as HTMLButtonElement).disabled &&
				!el.closest('[inert], dialog') &&
				el.getClientRects().length > 0 &&
				getComputedStyle(el).visibility !== 'hidden'
		);
	}
	function keepFocusInside(e: KeyboardEvent) {
		const list = focusables();
		if (list.length === 0) return;
		const first = list[0];
		const last = list[list.length - 1];
		const active = document.activeElement;
		const inside = active instanceof Node && !!sheet?.contains(active);
		if (!inside || (e.shiftKey ? active === first : active === last)) {
			e.preventDefault();
			(e.shiftKey ? last : first).focus();
		}
	}

	// 閉じたら、開くときに押したボタン（投稿・リプライなど）へフォーカスを戻す（キーボードで閉じたときだけ）。
	// タップ・クリックで閉じたときは、これまでどおりフォーカスを外すだけ（スマホでボタンに枠が出ないように）
	let opener: HTMLElement | null = null;
	let lastInputKey = false;
	$effect(() => {
		const onKey = () => (lastInputKey = true);
		const onPointer = () => (lastInputKey = false);
		window.addEventListener('keydown', onKey, true);
		window.addEventListener('pointerdown', onPointer, true);
		return () => {
			window.removeEventListener('keydown', onKey, true);
			window.removeEventListener('pointerdown', onPointer, true);
		};
	});
	$effect(() => {
		if (!composer.open) return;
		const active = document.activeElement;
		opener = active instanceof HTMLElement && active !== document.body && !sheet?.contains(active) ? active : null;
	});

	// 開いていても、シートの外のスワイプは下の画面（タイムライン・重ねた画面の中身）がそのままスクロールする。
	// 暗い背景はタッチを素通しにして（pointer-events: none）、外を「タップ」したときだけ閉じる。
	// そのタップは下の投稿などに届かないように止める（届くとスレッドが開いたり、リンク先へ移ったりする）。
	// 下の画面の埋め込み（X の投稿・YouTube の iframe）の中のタップは、okra のページには届かず止められないので、
	// 開いている間は iframe へのタッチを素通しにして（app.css の html.composer-open iframe）、外のタップと同じに扱う。
	// マウスの中ボタンのクリック（auxclick。リンクを新しいタブで開く）も止める（2026-12-02）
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
		const onAuxClick = (e: MouseEvent) => {
			if (!outside(e.target)) return;
			e.preventDefault();
			e.stopPropagation();
		};
		window.addEventListener('pointerdown', onPointerDown, true);
		window.addEventListener('click', onClick, true);
		window.addEventListener('auxclick', onAuxClick, true);
		return () => {
			window.removeEventListener('pointerdown', onPointerDown, true);
			window.removeEventListener('click', onClick, true);
			window.removeEventListener('auxclick', onAuxClick, true);
		};
	});

	// 閉じたら入力欄からフォーカスを外す（キーボードを確実に閉じる）。キーボードで閉じたときは開いたボタンへ戻す
	$effect(() => {
		if (composer.open || !sheet) return;
		const active = document.activeElement;
		const back = opener;
		opener = null;
		const lost = active === document.body || (active instanceof HTMLElement && sheet.contains(active));
		if (!lost) return;
		if (lastInputKey && back?.isConnected) back.focus({ preventScroll: true });
		if (document.activeElement instanceof HTMLElement && sheet.contains(document.activeElement)) document.activeElement.blur();
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if composer.open}
	<div class="backdrop" aria-hidden="true"></div>
{/if}

<div
	bind:this={sheet}
	class="sheet composer-sheet"
	class:open={composer.open}
	class:keyboard={keyboardInset > 0}
	style:--keyboard-inset="{keyboardInset}px"
	style:--visible-height={visibleHeight === null ? null : `${visibleHeight}px`}
	style:--viewport-top="{viewportTop}px"
	role="dialog"
	aria-modal="true"
	aria-label={t.composer.label}
	inert={!composer.open ? true : undefined}
>
	<div class="card">
		<div class="head">
			<span class="label">{composerLabel() || t.composer.label}</span>
			{#if popoutable}
				<button type="button" class="icon" aria-label={t.composer.popOut} title={t.composer.popOut} onclick={popOut}
					><Icon name="popout" size="1.2em" /></button
				>
			{/if}
			<CloseButton onclick={closeComposer} />
		</div>
		<!-- 別ウィンドウに出している間は、その窓の投稿画面だけを動かす -->
		<div class="form-host">{#if !composerWindow.open}<ComposerForm />{/if}</div>
	</div>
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
		/* .sheet は、シート（.card）が伸びてよい範囲を表す透明な枠。シートはこの枠の上端から、中身の高さだけ下に伸びる
		  （URL のプレビューなどが入ると下に広がる。2026-11-27）。枠の高さは画面の 3/4 まで、
		   キーボードが出ているときは見えている範囲（キーボードの上）に収まるまで。
		   枠の高さはキーボードの表示でしか変えない（URL バーの出入りでは変わらない） */
		--sheet-height: min(75svh, calc(var(--visible-height, 100svh) - 9svh));
		/* 画面の上寄り（上から約8%）に浮かせて出す。キーボードは下から出るので、この位置ならキーボードとぶつからない。
		   位置は下端からの距離で決め、単位は svh（URL バーが出ているときの高さ。URL バーの出入りで変わらない）にする。
		   Android の Chrome は、スクロールで URL バーが出入りするたびに fixed の基準の大きさを変える
		   （上端は URL バーと一緒に動き、下端は画面の下のまま）。前の top: 8dvh・height: 33dvh だと、
		   そのたびに位置と高さが計算し直されて、TL をスクロールするとシートが少し動いて見えた（2026-11-23） */
		bottom: calc(100svh - 8svh - var(--sheet-height));
		/* 幅は画面の約9割（88%）にして、左右に外の画面が見えるようにする（前は左右 0.5rem まで広がっていて見にくかった。2026-11-27）。
		   640px で止める。PC（マウス）では 540px で止める（2026-12-02 にユーザーと決めた） */
		left: 0;
		right: 0;
		margin: 0 auto;
		--sheet-max: 640px;
		width: min(88%, var(--sheet-max));
		height: var(--sheet-height);
		display: flex;
		flex-direction: column;
		z-index: 41;
		/* 枠のうちシートのない部分（シートの下）は、タッチを素通しにする（外のタップと同じ扱いで閉じる） */
		pointer-events: none;
		transform: translateY(-8px);
		opacity: 0;
		visibility: hidden;
		transition:
			transform 0.22s ease,
			opacity 0.22s ease,
			visibility 0s linear 0.22s;
	}
	@media (hover: hover) and (pointer: fine) {
		.sheet {
			--sheet-max: 540px;
		}
	}
	/* 広い画面：真ん中の列の上に出す（横のメニューに重ねない） */
	:global(html.wide) .sheet {
		--sheet-w: min(calc(var(--col-w) - 2rem), var(--sheet-max));
		left: calc(var(--col-left) + (var(--col-w) - var(--sheet-w)) / 2);
		right: auto;
		margin: 0;
		width: var(--sheet-w);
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
	.card {
		display: flex;
		flex-direction: column;
		max-height: 100%;
		min-height: 0;
		pointer-events: auto;
		background: var(--surface);
		border-radius: var(--r-l);
		box-shadow: 0 8px 30px rgb(0 0 0 / 0.25);
		/* シートの上のスワイプは下の画面に伝えない。中身が溢れていなくても効くように、シート自体をスクロールの入れ物にする
		  （overflow: hidden＋overscroll-behavior。溢れていない入れ物で効くのは Chrome 144 から。Safari では効かず、下の画面が動くことがある） */
		overflow: hidden;
		overscroll-behavior: contain;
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
	.head button.icon {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
		border: none;
		border-radius: 50%;
	}
	.head button.icon:hover {
		background: var(--surface-2);
	}
	.form-host {
		flex: 0 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
</style>
