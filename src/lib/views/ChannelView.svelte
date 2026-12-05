<script lang="ts">
	import ChannelActions from '../components/ChannelActions.svelte';
	import ChannelTimeline from '../components/ChannelTimeline.svelte';
	import PostButton from '../components/PostButton.svelte';
	import { channels } from '../nostr/channels.svelte';
	import { auth } from '../stores/auth.svelte';
	import { composer, openNewPost } from '../stores/composer.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import { t } from '../i18n';

	// チャンネル一覧・タイムラインのチャンネル名から開くチャンネルの画面
	let { id, relays = [] }: { id: string; relays?: string[] } = $props();

	const info = $derived(channels.get(id));
	let timeline = $state<ChannelTimeline>();
</script>

{#snippet actions()}
	<ChannelActions {id} {relays} />
{/snippet}
{#snippet menu()}
	<ChannelActions {id} {relays} menuOnly />
{/snippet}

<ViewFrame title={info ? `#${info.name}` : t.views.channel} onrefresh={async () => timeline?.refresh()}>
	<div>
		<!-- ログイン中は参加・ピン留め・⋯ の列、していないときは ⋯ だけを説明の右下に -->
		<ChannelTimeline
			bind:this={timeline}
			{id}
			{relays}
			active
			actions={auth.pubkey ? actions : undefined}
			menu={auth.pubkey ? undefined : menu}
		/>
	</div>
</ViewFrame>

{#if auth.pubkey && info}
	<PostButton
		hidden={composer.open}
		label={t.views.postToChannel(info.name)}
		layer={21}
		onclick={() => openNewPost(info)}
	/>
{/if}
