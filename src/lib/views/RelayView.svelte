<script lang="ts">
	// 1つのリレーのタイムライン（そのリレーに流れてくる全部。グローバルタブと同じ種類）。
	// プロフィールのリレー一覧・「受け取ったリレー」から開く
	import FeedList from '../components/FeedList.svelte';
	import Note from '../components/Note.svelte';
	import { Feed } from '../nostr/feed.svelte';
	import { globalFilters } from '../nostr/feeds.svelte';
	import { relayInfoDetail, relayInfoUrl } from '../nostr/relayInfo';
	import { canConnectRelay } from '../nostr/client';
	import { markOf } from '../nostr/relayStatus.svelte';
	import { displayName, requestProfile } from '../nostr/cache.svelte';
	import { pauseWhenCovered } from '../stores/covered.svelte';
	import { openView } from '../stores/nav.svelte';
	import { settings } from '../stores/settings.svelte';
	import { toast } from '../stores/ui.svelte';
	import RelayMark from '../components/RelayMark.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { provideTimelineSource } from '../stores/timelineSource';
	import ViewFrame from './ViewFrame.svelte';
	import { t } from '../i18n';

	let { url }: { url: string } = $props();

	const short = $derived(url.replace(/^wss:\/\//, '').replace(/\/+$/, ''));

	// 既定の読み込みリレーは使わず、このリレーだけに問い合わせる。
	// ほかの人が書いた ws:// や手元・内部のアドレスのリレーにはつながない（client.ts の canConnectRelay。タイムラインは空になる）
	const blocked = $derived(!canConnectRelay(url));
	const feed = new Feed(globalFilters, { relays: () => [url] });
	// 「前後のタイムライン」も、このリレーだけで出す
	provideTimelineSource(() => ({ type: 'global', relays: [url] }));

	$effect(() => {
		void feed.start();
		return () => feed.stop();
	});
	pauseWhenCovered(feed);

	// リレーの名前と説明（NIP-11）。取れなければ出さない。わかる人用モードでは、ほかの項目も折りたたみで出す
	let info = $state<{ name?: string; description?: string } | undefined>();
	let rawInfo = $state<unknown>();
	let infoFailed = $state(false);
	const detail = $derived(rawInfo ? relayInfoDetail(rawInfo) : undefined);
	$effect(() => {
		const target = blocked ? undefined : relayInfoUrl(url);
		if (!target) {
			infoFailed = true;
			return;
		}
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), 5000);
		fetch(target, { headers: { Accept: 'application/nostr+json' }, signal: ctrl.signal })
			.then((res) => (res.ok ? res.json() : undefined))
			.then((doc: { name?: unknown; description?: unknown } | undefined) => {
				const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
				if (doc && typeof doc === 'object') {
					info = { name: str(doc.name), description: str(doc.description) };
					rawInfo = doc;
				} else infoFailed = true;
			})
			.catch(() => (infoFailed = true))
			.finally(() => clearTimeout(timer));
		return () => ctrl.abort();
	});

	// 管理者の名前を出すために、プロフィールを取りに行く
	$effect(() => {
		if (settings.expertMode && detail?.pubkey) requestProfile(detail.pubkey);
	});

	const mark = $derived(markOf(url));

	function sizeText(bytes: number): string {
		return bytes >= 1024 ? `${Math.round(bytes / 1024)}KB` : `${bytes}B`;
	}

	async function copyInfo() {
		try {
			await navigator.clipboard.writeText(JSON.stringify(rawInfo, null, 2));
			toast(t.note.toastJsonCopied);
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}
</script>

<ViewFrame title={short} onrefresh={() => feed.restart()}>
	<div>
		<div class="head">
			<p class="url">{url}</p>
			{#if info?.name && info.name !== short}<p class="name">{info.name}</p>{/if}
			{#if info?.description}<p class="desc">{info.description}</p>{/if}
			<p class="note">{blocked ? t.views.relayBlocked : t.views.relayOnly}</p>
		</div>
		{#if settings.expertMode}
			<details class="info">
				<summary>{t.views.relayInfo}</summary>
				<dl>
					{#if mark}
						<dt>{t.views.relayInfoState}</dt>
						<dd class="state"><RelayMark {url} />{t.settings.relayMark[mark]}</dd>
					{/if}
					{#if detail}
						{#if detail.software}
							<dt>{t.views.relayInfoSoftware}</dt>
							<dd>{detail.version ? `${detail.software} ${detail.version}` : detail.software}</dd>
						{/if}
						{#if detail.nips.length}
							<dt>{t.views.relayInfoNips}</dt>
							<dd><ul class="nips">{#each detail.nips as n (n)}<li>{n}</li>{/each}</ul></dd>
						{/if}
						{@const limits = [
							detail.authRequired !== undefined ? t.views.relayInfoAuth(detail.authRequired) : '',
							detail.paymentRequired !== undefined ? t.views.relayInfoPayment(detail.paymentRequired) : '',
							detail.maxMessageLength !== undefined ? t.views.relayInfoMaxMessage(sizeText(detail.maxMessageLength)) : '',
							detail.maxContentLength !== undefined ? t.views.relayInfoMaxContent(detail.maxContentLength) : '',
							detail.maxFilters !== undefined ? t.views.relayInfoMaxFilters(detail.maxFilters) : '',
							detail.maxSubscriptions !== undefined ? t.views.relayInfoMaxSubs(detail.maxSubscriptions) : ''
						].filter(Boolean)}
						{#if limits.length}
							<dt>{t.views.relayInfoLimits}</dt>
							<dd><ul class="limits">{#each limits as l (l)}<li>{l}</li>{/each}</ul></dd>
						{/if}
						{#if detail.pubkey}
							{@const admin = detail.pubkey}
							<dt>{t.views.relayInfoAdmin}</dt>
							<dd><button type="button" class="link" onclick={() => openView({ type: 'profile', pubkey: admin })}>{displayName(admin)}</button></dd>
						{/if}
						{#if detail.contact}
							<dt>{t.views.relayInfoContact}</dt>
							<dd>{detail.contact}</dd>
						{/if}
					{/if}
				</dl>
				{#if rawInfo}
					<button type="button" class="copy" onclick={copyInfo}>{t.views.relayInfoCopy}</button>
				{:else if infoFailed}
					<p class="note">{t.views.relayInfoNone}</p>
				{/if}
			</details>
		{/if}
		<FeedList
			{feed}
			items={feed.items}
			loading={feed.loading || !feed.started}
			exhausted={feed.exhausted}
			onmore={() => feed.loadMore()}
		>
			{#snippet item(event: NostrEvent)}
				<Note {event} />
			{/snippet}
		</FeedList>
	</div>
</ViewFrame>

<style>
	.head {
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.head p {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.head p + p {
		margin-top: 0.2rem;
	}
	.url {
		font-family: ui-monospace, monospace;
		font-size: 0.85rem;
	}
	.name {
		font-weight: 600;
	}
	.desc {
		font-size: 0.85rem;
		white-space: pre-wrap;
		line-height: 1.6;
	}
	.note {
		color: var(--muted);
		font-size: 0.78rem;
	}
	.info {
		margin: 0.6rem 1rem;
		padding: 0.3rem 0.8rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		font-size: 0.85rem;
	}
	.info summary {
		cursor: pointer;
		font-weight: 600;
		min-height: 36px;
		display: flex;
		align-items: center;
	}
	.info dl {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.3rem 0.8rem;
		margin: 0.3rem 0 0.5rem;
	}
	.info dt {
		color: var(--muted);
	}
	.info dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.info .state {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.nips {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}
	.nips li {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 0 0.45rem;
		font-size: 0.78rem;
	}
	.limits {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.link {
		font: inherit;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		text-decoration: underline;
		cursor: pointer;
		min-height: 24px;
	}
	.copy {
		font: inherit;
		font-size: 0.82rem;
		min-height: 36px;
		padding: 0.2rem 0.8rem;
		margin-bottom: 0.5rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
</style>
