<script lang="ts">
	// 見えない文字に埋め込まれた文（nokakoi の「セクシー餃子」）。見える文字を押すと、その後ろに文を出す。
	// 開いたら、囲みのどこを押しても閉じる（見える文字を押しても閉じる。文字を選んでいるときは閉じない）。
	// 付けてある文字が見えないとき（［］を出す）は、開いたら［］を消して文だけにする。
	// 文の中にさらに埋め込みがあれば、同じように押して開ける（MAX_HIDDEN_DEPTH 段まで）
	import { EMPTY_MARK, MAX_HIDDEN_DEPTH, splitHidden } from '../nostr/hiddenText';
	import HiddenText from './HiddenText.svelte';
	import { t } from '../i18n';

	let { visible, text, depth = 0 }: { visible: string; text: string; depth?: number } = $props();
	let open = $state(false);
	const inner = $derived(open ? splitHidden(text) : []);
</script>

<!-- 囲みを押したときに閉じる。キーボードでは、見える文字のボタン（無ければ文）で閉じる -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<span
	class="hidden-text"
	class:open
	title={open ? t.note.hiddenClose : undefined}
	onclick={(e) => {
		if (!open) return;
		e.stopPropagation();
		if (!window.getSelection()?.toString()) open = false;
	}}
	>{#if !open || visible}<button
			type="button"
			class="base"
			aria-expanded={open}
			title={open ? t.note.hiddenClose : t.note.hiddenShow}
			onclick={(e) => {
				e.stopPropagation();
				open = !open;
			}}
			onkeydown={(e) => e.stopPropagation()}
			>{#if visible}{visible}{:else}<span class="mark">{EMPTY_MARK}</span>{/if}</button
		>{/if}{#if open && visible}<span class="revealed">{@render body()}</span
		>{:else if open}<span
			class="revealed no-base"
			role="button"
			tabindex="0"
			aria-expanded="true"
			onkeydown={(e) => {
				e.stopPropagation();
				if (e.target !== e.currentTarget) return;
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					open = false;
				}
			}}>{@render body()}</span
		>{/if}</span
>

{#snippet body()}{#each inner as p, i (i)}{#if p.type === 'text'}{p.text}{:else if depth + 1 < MAX_HIDDEN_DEPTH}<HiddenText
				visible={p.visible}
				text={p.text}
				depth={depth + 1}
			/>{:else}{p.visible || EMPTY_MARK}{/if}{/each}{/snippet}

<style>
	.hidden-text {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	/* 開いたら、見える文字と文をまとめて点線で囲む */
	.hidden-text.open {
		display: inline-block;
		max-width: 100%;
		box-sizing: border-box;
		vertical-align: top;
		padding: 0 0.35em;
		border: 1.5px dashed var(--accent);
		border-radius: 6px;
		background: var(--surface-2);
		text-align: start;
	}
	/* 埋め込みのある文字は点線で囲んで、押せることがわかるようにする */
	.base {
		all: unset;
		cursor: pointer;
		padding: 0 1px;
		border-radius: 3px;
		outline: 1.5px dashed var(--accent);
		outline-offset: -1px;
		-webkit-tap-highlight-color: transparent;
	}
	.open > .base {
		outline: none;
	}
	.base:focus-visible {
		outline: 2px solid var(--accent);
	}
	/* 付けてある文字が見えないときの印（［］）は薄く出す */
	.mark {
		color: var(--muted);
		opacity: 0.6;
	}
	.revealed {
		margin-left: 0.2em;
		user-select: text;
	}
	/* 開いている間は囲みのどこを押しても閉じる */
	.hidden-text.open {
		cursor: pointer;
	}
	.no-base {
		margin-left: 0;
	}
	.no-base:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
		border-radius: 3px;
	}
</style>
