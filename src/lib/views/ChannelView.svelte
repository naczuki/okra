<script lang="ts">
	import ChannelActions from '../components/ChannelActions.svelte';
	import ChannelTimeline from '../components/ChannelTimeline.svelte';
	import PostButton from '../components/PostButton.svelte';
	import { channels } from '../nostr/channels.svelte';
	import { auth } from '../stores/auth.svelte';
	import { composer, openNewPost } from '../stores/composer.svelte';
	import ViewFrame from './ViewFrame.svelte';

	// チャンネル一覧・タイムラインのチャンネル名から開くチャンネルの画面
	let { id, relays = [] }: { id: string; relays?: string[] } = $props();

	const info = $derived(channels.get(id));
	let timeline = $state<ChannelTimeline>();
</script>

<ViewFrame title={info ? `#${info.name}` : 'チャンネル'} onrefresh={async () => timeline?.refresh()}>
	<div>
		<ChannelTimeline bind:this={timeline} {id} {relays} active>
			{#snippet actions()}
				{#if auth.pubkey}<ChannelActions {id} {relays} />{/if}
			{/snippet}
		</ChannelTimeline>
	</div>
</ViewFrame>

{#if auth.pubkey && info}
	<PostButton
		hidden={composer.open}
		label="#{info.name} に投稿"
		layer={21}
		onclick={() => openNewPost(info)}
	/>
{/if}
