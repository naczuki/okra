<script lang="ts">
	import { groupImages, hashtagColor, tokenize, type ContentPart } from '../nostr/content';
	import { inThreadView } from '../stores/threadView';
	import type { NostrEvent } from '../nostr/types';
	import { openOkraLink, openView } from '../stores/nav.svelte';
	import EmbeddedNote from './EmbeddedNote.svelte';
	import NaddrEmbed from './NaddrEmbed.svelte';
	import LinkPreview from './LinkPreview.svelte';
	import MusicCard from './MusicCard.svelte';
	import Media from './Media.svelte';
	import AudioPlayer from './AudioPlayer.svelte';
	import YouTube from './YouTube.svelte';
	import Tweet from './Tweet.svelte';
	import { tweetPost } from '../nostr/twitter';
	import { youtubeVideo } from '../nostr/youtube';
	import { musicEmbed } from '../nostr/music';
	import UserName from './UserName.svelte';
	import EmojiImage from './EmojiImage.svelte';
	import HiddenText from './HiddenText.svelte';
	import { showCustomEmoji } from '../stores/settings.svelte';
	import { contentWarning } from '../nostr/tags';
	import { t } from '../i18n';
	import { specAriaLabel } from '../nostr/specLinks';

	let { event, depth = 0 }: { event: NostrEvent; depth?: number } = $props();

	// content-warning（NIP-36）の付いた投稿は、理由だけ出して本文・画像・リンクのカードを隠す。タップで開く（開いたら閉じられる）
	const warning = $derived(contentWarning(event));
	let revealed = $state(false);

	const tokens = $derived(tokenize(event));
	// タイムラインでは画像を小さいサムネイル（切らずに全体）にして縦に1枚ずつ並べる。スレッド画面では今までどおり大きく
	const thumbs = !inThreadView();
	const parts = $derived<ContentPart[]>(thumbs ? groupImages(tokens) : tokens);
	/** 押したときに大きく出す画面で前後に送る画像（この投稿の画像全部） */
	const images = $derived(tokens.flatMap((t) => (t.type === 'image' ? [t.url] : [])));
	/** 画像・動画の説明（imeta の alt、NIP-92）。読み上げ名と大きく出す画面で使う */
	const alts = $derived(
		Object.fromEntries(tokens.flatMap((t) => ((t.type === 'image' || t.type === 'video') && t.alt ? [[t.url, t.alt]] : [])))
	);
	/** 画像の大きさ（imeta の dim）。読み込む前から枠を取るのに使う */
	const dims = $derived(Object.fromEntries(tokens.flatMap((t) => (t.type === 'image' && t.dim ? [[t.url, t.dim]] : []))));
	const emojiImages = $derived(showCustomEmoji());
	// 本文の後ろに出すカード（リンク全部。同じ URL は1つ）。YouTube の動画はプレーヤー、X のポストは埋め込み、Spotify などの音楽は ▶ つきのカード、ほかはリンクプレビュー
	const links = $derived(
		[...new Set(tokens.filter((t) => t.type === 'link').map((t) => t.url))].map((url) => ({ url, video: youtubeVideo(url), tweet: tweetPost(url), music: musicEmbed(url) }))
	);

	function shortUrl(url: string) {
		try {
			const u = new URL(url);
			const s = u.host + u.pathname + u.search;
			return s.length > 48 ? s.slice(0, 47) + '…' : s;
		} catch {
			return url;
		}
	}
</script>

{#if warning !== undefined}
	<button
		type="button"
		class="cw"
		aria-expanded={revealed}
		onclick={(e) => {
			e.stopPropagation();
			revealed = !revealed;
		}}
		onkeydown={(e) => e.stopPropagation()}
	>
		<span class="cw-reason">{warning || '⚠CW'}</span>
		<span class="cw-toggle">{revealed ? t.note.cwHide : t.note.cwShow}</span>
	</button>
{/if}
{#if warning === undefined || revealed}
<div class="content">
	{#each parts as t, i (i)}{#if t.type === 'text'}{t.text}{:else if t.type === 'hidden'}<HiddenText
					visible={t.visible}
					text={t.text}
				/>{:else if t.type === 'emoji'}{#if emojiImages}<EmojiImage
					shortcode={t.shortcode}
					url={t.url}
					address={t.address}
					tappable
				/>{:else}:{t.shortcode}:{/if}{:else if t.type === 'link'}<a
				href={t.url}
				target="_blank"
				rel="noopener noreferrer"
				onclick={(e) => {
					e.stopPropagation();
					if (!e.ctrlKey && !e.metaKey && !e.shiftKey && openOkraLink(t.url)) e.preventDefault();
				}}>{shortUrl(t.url)}</a
			>{:else if t.type === 'spec'}<a
				class="spec-link"
				href={t.url}
				target="_blank"
				rel="noopener noreferrer"
				title={t.label}
				aria-label={specAriaLabel(t)}
				onclick={(e) => e.stopPropagation()}>{t.text}</a
			>{:else if t.type === 'gallery'}<div class="gallery">
				{#each t.urls as url, j (j)}<Media {url} type="image" gallery={images} {alts} dim={dims[url]} thumb />{/each}
			</div>{:else if t.type === 'image' || t.type === 'video'}<Media
				url={t.url}
				type={t.type}
				gallery={images}
				{alts}
				dim={t.type === 'image' ? t.dim : undefined}
				poster={t.type === 'video' ? t.poster : undefined}
			/>{:else if t.type === 'audio'}<AudioPlayer url={t.url} alt={t.alt} />{:else if t.type === 'hashtag'}<button
				type="button"
				class="hashtag"
				onclick={(e) => {
					e.stopPropagation();
					openView({ type: 'search', query: `#${t.tag}` });
				}}>#{t.tag}</button
			>{#if hashtagColor(t.tag)}<span
					class="color-swatch"
					style:background-color={hashtagColor(t.tag)}
					aria-hidden="true"
				></span>{/if}{:else if t.type === 'nostr'}{#if t.pointer.type === 'profile'}<UserName
					pubkey={t.pointer.pubkey}
					at
				/>{:else if t.pointer.type === 'event' && depth < 2}<EmbeddedNote
					id={t.pointer.id}
					relays={t.pointer.relays}
					author={t.pointer.author}
					depth={depth + 1}
					actions={depth === 0}
				/>{:else if t.pointer.type === 'address' && depth < 2}<NaddrEmbed
					pointer={t.pointer}
				/>{:else}<a
					href="https://njump.me/{t.raw.replace(/^nostr:/, '')}"
					target="_blank"
					rel="noopener noreferrer">{t.raw.slice(0, 24)}…</a
				>{/if}{/if}{/each}
</div>
{#each links as { url, video, tweet, music } (url)}
	{#if video}<YouTube {video} />{:else if tweet}<Tweet post={tweet} />{:else if music}<MusicCard {url} {music} />{:else}<LinkPreview {url} />{/if}
{/each}
{/if}

<style>
	/* CW の帯。理由（長ければ2行まで）と「タップで表示／隠す」 */
	.cw {
		all: unset;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		margin: 0.2rem 0;
		padding: 0.45rem 0.65rem;
		border: 1px dashed var(--border-strong);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		cursor: pointer;
		white-space: normal;
		-webkit-tap-highlight-color: transparent;
	}
	.cw:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.cw-reason {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.cw-toggle {
		flex: none;
		color: var(--link);
		font-size: 0.85em;
	}
	.content {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		line-height: 1.7;
		/* 行末に1文字だけ残らないよう、ブラウザに折り返しを整えさせる */
		text-wrap: pretty;
	}
	/* カスタム絵文字で行間が開かないよう、高さを行の高さ（line-height）と同じにして上にそろえる（まとめたーと同じ） */
	.content :global(.custom-emoji) {
		height: 1.7em;
		vertical-align: top;
	}
	.content a {
		color: var(--link);
	}
	/* タイムラインの画像のサムネイルを縦に1枚ずつ並べる（横に並べると、投稿欄の「並べ替え」で決めた順が分かりにくくなるため。
	   長くなったら、ほかの投稿と同じく Collapsible の「続きを見る」で畳む） */
	.gallery {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		margin-top: 0.4rem;
		white-space: normal;
	}
	.hashtag {
		all: unset;
		color: var(--link);
		cursor: pointer;
	}
	.hashtag:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* カラーコードのハッシュタグ（#RRGGBB）の後ろに出す色見本（nostter と同じ） */
	.color-swatch {
		display: inline-block;
		width: 1em;
		height: 1em;
		margin-left: 0.2em;
		border: 1px solid var(--border-strong);
		border-radius: 50%;
		vertical-align: -0.15em;
	}
	.content :global(.name) {
		color: var(--link);
		font-weight: 500;
	}
</style>
