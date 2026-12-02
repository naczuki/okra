<script lang="ts">
	// イベントの JSON と、受け取ったリレー（どのリレーから届いたか）。リレーを押すとそのリレーのタイムラインを開く
	import { eventInfo, eventJson, refreshEventInfoRelays } from '../stores/eventInfo.svelte';
	import { openView } from '../stores/nav.svelte';
	import { toast } from '../stores/ui.svelte';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';
	import { t } from '../i18n';

	const event = $derived(eventInfo.event);
	const json = $derived(event ? eventJson(event) : '');
	const title = $derived(eventInfo.title || t.note.eventInfoTitle(event?.kind));

	// 開いている間に、ほかのリレーからも届いたら足す
	$effect(() => {
		if (!eventInfo.open) return;
		const timer = setInterval(refreshEventInfoRelays, 1000);
		return () => clearInterval(timer);
	});

	async function copyJson() {
		try {
			await navigator.clipboard.writeText(json);
			toast(t.note.toastJsonCopied);
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}

	function openRelay(url: string) {
		eventInfo.open = false;
		openView({ type: 'relay', url });
	}
</script>

<Sheet bind:open={eventInfo.open} {title} wide>
	{#if event}
		<section>
			<h3>{t.note.eventInfoRelays(eventInfo.relays.length)}</h3>
			{#if eventInfo.relays.length === 0}
				<p class="note">{t.note.eventInfoNoRecord}</p>
			{:else}
				<ul class="relays">
					{#each eventInfo.relays as url (url)}
						<li>
							<button type="button" class="relay" onclick={() => openRelay(url)} title={t.note.eventInfoOpenRelay}>
								<Icon name="relay" size="1.05em" /><span class="url">{url}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			<p class="note">
				{t.note.eventInfoRelaysNote}
			</p>
		</section>
		<section>
			<div class="json-head">
				<h3>JSON</h3>
				<button type="button" class="copy" onclick={copyJson}><Icon name="copy" size="1em" />{t.common.copy}</button>
			</div>
			<pre class="json">{json}</pre>
		</section>
	{/if}
</Sheet>

<style>
	section + section {
		margin-top: 1rem;
	}
	h3 {
		margin: 0 0 0.4rem;
		font-size: 0.9rem;
	}
	.note {
		margin: 0.4rem 0 0;
		color: var(--muted);
		font-size: 0.78rem;
		line-height: 1.6;
	}
	.relays {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.25rem;
	}
	.relay {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		width: 100%;
		font: inherit;
		font-size: 0.85rem;
		text-align: left;
		padding: 0.35rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 36px;
	}
	.relay:hover {
		background: var(--surface-2);
	}
	.url {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.json-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.json-head h3 {
		margin: 0;
	}
	.copy {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font: inherit;
		font-size: 0.8rem;
		padding: 0.25rem 0.8rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 32px;
	}
	.json {
		margin: 0.4rem 0 0;
		padding: 0.6rem 0.7rem;
		border-radius: 8px;
		background: var(--surface-2);
		font-family: ui-monospace, monospace;
		font-size: 0.75rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
