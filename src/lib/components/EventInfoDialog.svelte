<script lang="ts">
	// イベントの JSON と、受け取ったリレー（どのリレーから届いたか）。リレーを押すとそのリレーのタイムラインを開く。
	// 「ブロードキャスト」で、署名はそのままで自分の書き込みリレーへ送り直せる（broadcast.ts）。
	// 引用しているイベントも、下の一覧から1つずつ送れる（QuotedBroadcast.svelte）
	import {
		applyOk,
		blockedByProtection,
		finishResults,
		okCount,
		startResults,
		type BroadcastResult,
		type BroadcastStatus
	} from '../nostr/broadcast';
	import { resendEvent, writeRelays } from '../nostr/client';
	import { relayKey } from '../nostr/relays';
	import { session } from '../nostr/session.svelte';
	import { eventInfo, eventJson, refreshEventInfoRelays } from '../stores/eventInfo.svelte';
	import type { IconName } from './Icon.svelte';
	import { openView } from '../stores/nav.svelte';
	import { toast } from '../stores/ui.svelte';
	import Icon from './Icon.svelte';
	import QuotedBroadcast from './QuotedBroadcast.svelte';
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

	// ブロードキャスト。別のイベントを開いたら結果を消す
	let results = $state<BroadcastResult[]>([]);
	let sending = $state(false);
	let doneFor = $state('');
	let sentId = '';
	/** ブロードキャストの前から受け取っていたリレー（「いま送った」を付けない） */
	let before = $state<Set<string>>(new Set());
	$effect(() => {
		const id = event?.id ?? '';
		if (id === sentId) return;
		sentId = id;
		results = [];
		sending = false;
		doneFor = '';
		before = new Set();
	});
	// ⋯ の「ブロードキャスト」から開いたときは、開いてすぐ送る（上の、結果を消す処理のあと）
	$effect(() => {
		const id = eventInfo.broadcastId;
		if (!id || !event || event.id !== id) return;
		eventInfo.broadcastId = '';
		void broadcast();
	});
	const blocked = $derived(event ? blockedByProtection(event, session.pubkey) : false);
	const justSent = $derived(new Set(results.filter((r) => r.status === 'ok').map((r) => relayKey(r.url))));

	async function broadcast() {
		if (!event || sending || blocked) return;
		const target = event;
		const relays = writeRelays();
		before = new Set(eventInfo.relays.map(relayKey));
		results = startResults(relays);
		doneFor = '';
		if (results.length === 0) {
			toast(t.note.broadcastNoRelays, true);
			return;
		}
		sending = true;
		await resendEvent(target, relays, (packet) => {
			if (eventInfo.event?.id === target.id) results = applyOk(results, packet);
		});
		if (eventInfo.event?.id !== target.id) return;
		results = finishResults(results);
		sending = false;
		doneFor = target.id;
		refreshEventInfoRelays();
	}

	const STATUS: Record<BroadcastStatus, { icon: IconName; text: () => string }> = {
		wait: { icon: 'refresh', text: () => t.note.broadcastSending },
		ok: { icon: 'check', text: () => t.note.broadcastOk },
		failed: { icon: 'close', text: () => t.note.broadcastFailed },
		none: { icon: 'minus', text: () => t.note.broadcastNoReply }
	};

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
								{#if justSent.has(relayKey(url)) && !before.has(relayKey(url))}
									<span class="chip">{t.note.broadcastJustSent}</span>
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			<div class="broadcast">
				<button
					type="button"
					class="bc"
					disabled={blocked || sending}
					aria-describedby={blocked ? 'broadcast-protected' : undefined}
					onclick={broadcast}><Icon name="broadcast" size="1.1em" />{t.note.broadcast}</button
				>
				{#if blocked}
					<p class="lock" id="broadcast-protected"><Icon name="lock" size="1em" />{t.note.broadcastProtected}</p>
				{/if}
				<p class="summary" role="status">
					{doneFor === event.id ? t.note.broadcastSummary(results.length, okCount(results)) : ''}
				</p>
				{#if results.length > 0}
					<ul class="results" aria-label={t.note.broadcastResultsLabel}>
						{#each results as r (r.url)}
							<li>
								<div class="row">
									<Icon name="relay" size="1.05em" /><span class="url">{r.url}</span>
									<span class="st {r.status}"
										><Icon name={STATUS[r.status].icon} size="1em" />{STATUS[r.status].text()}</span
									>
								</div>
								{#if r.reason}<p class="reason">{r.reason}</p>{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</section>
		<!-- 引用しているイベント（記事・プロフィールなど）も1つずつ送れる -->
		{#key event.id}<QuotedBroadcast {event} />{/key}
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
		border-radius: var(--r-s);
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
	.chip {
		flex: none;
		margin-left: auto;
		font-size: 0.7rem;
		padding: 0 0.45rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		color: var(--muted);
	}
	.broadcast {
		display: grid;
		justify-items: start;
		gap: 0.4rem;
		margin-top: 0.6rem;
	}
	.bc {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font: inherit;
		font-size: 0.88rem;
		font-weight: 600;
		min-height: 40px;
		padding: 0.3rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.bc:hover:not(:disabled) {
		background: var(--surface-2);
	}
	/* 押せないときは薄い地と点線の枠（色だけに頼らない） */
	.bc:disabled {
		cursor: default;
		background: var(--surface-2);
		border-style: dashed;
		border-color: var(--border);
		color: var(--muted);
	}
	.lock {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin: 0;
		color: var(--muted);
		font-size: 0.78rem;
	}
	.summary {
		margin: 0;
		font-size: 0.88rem;
		font-weight: 600;
	}
	.summary:empty {
		display: none;
	}
	.results {
		list-style: none;
		margin: 0;
		padding: 0;
		width: 100%;
		display: grid;
		gap: 0.15rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 32px;
		padding: 0 0.6rem;
		font-size: 0.85rem;
	}
	.row .url {
		flex: 1;
	}
	.st {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		font-size: 0.78rem;
		font-weight: 600;
	}
	.st.ok {
		color: var(--accent);
	}
	.st.failed {
		color: var(--danger);
	}
	.st.wait,
	.st.none {
		color: var(--muted);
		font-weight: 400;
	}
	.reason {
		margin: 0;
		padding: 0 0.6rem 0 2rem;
		color: var(--muted);
		font-size: 0.72rem;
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
		border-radius: var(--r-s);
		background: var(--surface-2);
		font-family: ui-monospace, monospace;
		font-size: 0.75rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
