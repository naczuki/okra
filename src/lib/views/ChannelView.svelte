<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import ChannelActions from '../components/ChannelActions.svelte';
	import ChannelTimeline from '../components/ChannelTimeline.svelte';
	import { channels } from '../nostr/channels.svelte';
	import { auth } from '../stores/auth.svelte';
	import { composer, openNewPost } from '../stores/composer.svelte';
	import ViewFrame from './ViewFrame.svelte';

	// チャンネル一覧・タイムラインのチャンネル名から開くチャンネルの画面
	let { id, relays = [] }: { id: string; relays?: string[] } = $props();

	const info = $derived(channels.get(id));
</script>

<ViewFrame title={info ? `#${info.name}` : 'チャンネル'}>
	<div>
		<ChannelTimeline {id} {relays} active>
			{#snippet actions()}
				{#if auth.pubkey}<ChannelActions {id} {relays} />{/if}
			{/snippet}
		</ChannelTimeline>
	</div>
</ViewFrame>

{#if auth.pubkey && info}
	<button
		type="button"
		class="fab"
		class:hidden={composer.open}
		aria-label="#{info.name} に投稿"
		onclick={() => openNewPost(info)}><Icon name="pencil" size={24} /></button
	>
{/if}

<style>
	/* 投稿ボタン：ホーム（Main.svelte）と同じく下の真ん中（左下は↑） */
	.fab {
		position: fixed;
		left: 50%;
		translate: -50% 0;
		/* 下に固定したタブの見出し（下端の余白を含む）の上に出す */
		bottom: calc(1.25rem + max(var(--bottom-bar, 0px), env(safe-area-inset-bottom)));
		width: 56px;
		height: 56px;
		border-radius: 50%;
		border: none;
		display: grid;
		place-items: center;
		background: var(--accent);
		color: var(--on-accent);
		font-size: 1.5rem;
		box-shadow: 0 6px 18px rgb(0 0 0 / 0.25);
		cursor: pointer;
		/* 重ねて開いた画面（z-index: 20）の上、投稿画面（40）の下 */
		z-index: 21;
	}
	.fab.hidden {
		visibility: hidden;
	}
</style>
