<script lang="ts">
	import { showCustomEmoji } from '../stores/settings.svelte';
	import Icon from './Icon.svelte';
	import EmojiImage from './EmojiImage.svelte';
	import AnimatedImage from './AnimatedImage.svelte';
	import HiddenText from './HiddenText.svelte';
	import { EMPTY_MARK, hasHiddenText, hiddenSummary, splitHidden } from '../nostr/hiddenText';
	import { t } from '../i18n';

	let {
		content,
		emojiUrl,
		emojiSet,
		tappable = false
	}: {
		content: string;
		emojiUrl?: string;
		/** カスタム絵文字の絵文字セット（kind:30030）のアドレス（NIP-30 の4つ目の値） */
		emojiSet?: string;
		/** カスタム絵文字を押せるようにする（ボタンの中では使わない） */
		tappable?: boolean;
	} = $props();
	const shortcode = $derived(/^:([a-zA-Z0-9_-]+):$/.exec(content)?.[1]);
	// NIP-25：「+」と空は「いいね」、「-」はよくない。まとめたー（lumilumi 準拠）と同じく星で表示し、
	// どちらも絵文字ではなく SVG のアイコンで出す
	const like = $derived(content === '+' || content === '');
	const dislike = $derived(content === '-');
	// 見えない文字に埋め込まれた文（nokakoi の「セクシー餃子」）。押せる所では押すと開く。
	// ボタンの中（押すとリアクションを送るなど）では開けないので、見える文字だけ出して、文は title に出す
	const hidden = $derived(hasHiddenText(content) ? splitHidden(content) : undefined);
</script>

{#if emojiUrl && showCustomEmoji() && shortcode}<EmojiImage
		{shortcode}
		url={emojiUrl}
		address={emojiSet}
		{tappable}
	/>{:else if emojiUrl && showCustomEmoji()}<AnimatedImage
		class="custom-emoji"
		src={emojiUrl}
		alt={content}
		title={content}
		loading="lazy"
		referrerpolicy="no-referrer"
	/>{:else if like}<span class="reaction-icon star" title={t.reaction.likeTip} role="img" aria-label={t.reaction.like}
		><Icon name="star" fill size="1.15em" /></span
	>{:else if dislike}<span class="reaction-icon" title={t.reaction.dislikeTip} role="img" aria-label={t.reaction.dislike}
		><Icon name="thumbs-down" size="1.15em" /></span
	>{:else if hidden && tappable}<span class="reaction-hidden"
		>{#each hidden as p, i (i)}{#if p.type === 'text'}{p.text}{:else}<HiddenText
					visible={p.visible}
					text={p.text}
				/>{/if}{/each}</span
	>{:else if hidden}<span class="reaction-text has-hidden" title={hiddenSummary(hidden)}
		>{#each hidden as p, i (i)}{#if p.type === 'text'}{p.text}{:else if p.visible}{p.visible}{:else}<span class="mark"
					>{EMPTY_MARK}</span
				>{/if}{/each}</span
	>{:else}<span class="reaction-text" title={content}>{content}</span>{/if}

<style>
	.reaction-icon {
		display: inline-flex;
		align-items: center;
		vertical-align: -0.15em;
	}
	.star {
		color: #e8a91c;
	}
	.reaction-text {
		display: inline-block;
		max-width: 8em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		vertical-align: bottom;
	}
	/* 埋め込みのあるリアクション（押せる所）。開いた文は切らずに折り返す */
	.reaction-hidden {
		display: inline-block;
		max-width: 100%;
		white-space: normal;
		vertical-align: bottom;
	}
	/* 付けてある文字が見えないときの印（［］）は薄く出す（HiddenText と同じ） */
	.mark {
		color: var(--muted);
		opacity: 0.6;
	}
	/* ボタンの中では開けないので、点線の下線だけ付けて埋め込みがあることを示す */
	.has-hidden {
		text-decoration: underline dashed var(--accent);
		text-underline-offset: 0.2em;
	}
</style>
