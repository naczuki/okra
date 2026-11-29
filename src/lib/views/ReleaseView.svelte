<script lang="ts">
	// アプリのリリース（NIP-51 Release artifact sets、kind:30063）。本文のリリースノートを Markdown で表示する。
	// 見出しはアプリ（kind:32267）の名前＋バージョン（「Pinosu 1.0.0」）
	import Avatar from '../components/Avatar.svelte';
	import MarkdownBody from '../components/MarkdownBody.svelte';
	import UserName from '../components/UserName.svelte';
	import { naddrOf, parseAddress } from '../nostr/article';
	import { addressCache, missingAddresses, requestAddress } from '../nostr/cache.svelte';
	import { seenRelays } from '../nostr/client';
	import { isDeleted } from '../nostr/deletions.svelte';
	import { appMeta, isEncryptedContent, releaseInfo, releaseTitle } from '../nostr/release';
	import { showEventInfo } from '../stores/eventInfo.svelte';
	import { settings } from '../stores/settings.svelte';
	import { fullTime, toast } from '../stores/ui.svelte';
	import ViewFrame from './ViewFrame.svelte';

	let { address, relays = [] }: { address: string; relays?: string[] } = $props();

	const parsed = $derived(parseAddress(address));
	$effect(() => {
		if (parsed) requestAddress(parsed.kind, parsed.pubkey, parsed.identifier, relays);
	});
	const event = $derived(addressCache.get(address));
	const info = $derived(event ? releaseInfo(event) : undefined);

	// アプリの名前・アイコンは kind:32267 にある。リリースと同じリレー（Zapstore のリレーなど）にあるはずなので、そこにも聞く
	const appParsed = $derived(info?.appAddress ? parseAddress(info.appAddress) : undefined);
	$effect(() => {
		if (!event || !appParsed) return;
		const hints = [...new Set([...relays, ...seenRelays(event.id)])];
		requestAddress(appParsed.kind, appParsed.pubkey, appParsed.identifier, hints);
	});
	const app = $derived(info?.appAddress ? addressCache.get(info.appAddress) : undefined);
	const title = $derived(event ? releaseTitle(event, app) : undefined);
	const icon = $derived(settings.dataSaver ? undefined : appMeta(app).icon);

	async function copyLink() {
		if (!event) return;
		try {
			await navigator.clipboard.writeText(`nostr:${naddrOf(event)}`);
			toast('naddr をコピーしました');
		} catch {
			toast('コピーできませんでした', true);
		}
	}
</script>

<ViewFrame title={title ?? 'リリース'}>
	<div class="release">
		{#if event && isDeleted(event)}
			<p class="msg">このリリースは削除されました</p>
		{:else if event && title}
			<p class="label">アプリのリリース</p>
			<div class="heading">
				{#if icon}
					<img class="icon" src={icon} alt="" loading="lazy" referrerpolicy="no-referrer" />
				{/if}
				<h1>{title}</h1>
			</div>
			<div class="byline">
				<Avatar pubkey={event.pubkey} seenIn={event.id} size={32} link />
				<div class="who">
					<UserName pubkey={event.pubkey} seenIn={event.id} full />
					<span class="date">{fullTime(event.created_at)}</span>
				</div>
			</div>
			<!-- 本文が空か暗号文（NIP-51 の非公開の項目）なら、リリースノートは無いものとする -->
			{#if event.content.trim() && !isEncryptedContent(event.content)}
				<MarkdownBody content={event.content} />
			{:else}
				<p class="msg">リリースノートはありません</p>
			{/if}

			<footer>
				<button type="button" onclick={copyLink}>naddr をコピー</button>
				<button type="button" onclick={() => showEventInfo(event)}>JSON</button>
				<a href="https://njump.me/{naddrOf(event)}" target="_blank" rel="noopener noreferrer">njump で開く</a>
			</footer>
		{:else if missingAddresses.has(address) || !parsed}
			<p class="msg">リリースが見つかりませんでした</p>
		{:else}
			<p class="msg">リリースを読み込み中…</p>
		{/if}
	</div>
</ViewFrame>

<style>
	.release {
		padding: 1rem 1.1rem 5rem;
	}
	.label {
		margin: 0.2rem 0 0.3rem;
		color: var(--accent);
		font-size: 0.8rem;
		font-weight: 600;
	}
	.heading {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin-bottom: 0.8rem;
	}
	.icon {
		width: 44px;
		height: 44px;
		flex: none;
		border-radius: 10px;
		object-fit: cover;
		background: var(--surface-2);
	}
	h1 {
		margin: 0;
		font-size: 1.5rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.byline {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.who {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.date {
		color: var(--muted);
		font-size: 0.8rem;
	}
	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-top: 1.5rem;
		padding-top: 0.8rem;
		border-top: 1px solid var(--border);
	}
	footer > button,
	footer > a {
		font: inherit;
		font-size: 0.9rem;
		padding: 0.3rem 0.8rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		text-decoration: none;
	}
	.msg {
		padding: 1rem 0;
		color: var(--muted);
		font-size: 0.85rem;
	}
</style>
