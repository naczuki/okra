<script lang="ts">
	// プロフィール画面の「もっと見る」の中身。並びは 呼び名 → 誕生日 → 公開鍵 → ライトニング → アカウント → バッジ
	// （2026-11-30 にユーザーと決めた）。見出しとコピーはアイコンにし、読み上げ用の名前と title を付ける。
	// 無い項目は出さない（公開鍵はいつもある）
	import type { ShownBadge } from '../nostr/badges.svelte';
	import { birthdayText, type ExternalIdentity } from '../nostr/profileExtras';
	import type { Profile } from '../nostr/types';
	import { toast } from '../stores/ui.svelte';
	import BadgeImage from './BadgeImage.svelte';
	import Icon, { type IconName } from './Icon.svelte';
	import Sheet from './Sheet.svelte';
	import UserName from './UserName.svelte';
	import Avatar from './Avatar.svelte';
	import { t } from '../i18n';

	let {
		profile,
		npub,
		petname,
		identities,
		badges,
		onmanage
	}: {
		profile: Profile | undefined;
		npub: string;
		/** 自分がこの人に付けた呼び名（NIP-02 の petname） */
		petname?: string;
		/** ほかのサービスのアカウント（NIP-39） */
		identities: ExternalIdentity[];
		/** プロフィールに出しているバッジ（NIP-58） */
		badges: ShownBadge[];
		/** 「バッジを管理」（自分のプロフィールだけ） */
		onmanage?: () => void;
	} = $props();

	const lightning = $derived(profile?.lud16?.trim());

	async function copy(text: string, what: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast(t.common.toastThingCopied(what));
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}

	// バッジを押したら、大きい画像と説明・贈った人を出す
	let detail = $state<ShownBadge | undefined>();
	let detailOpen = $state(false);
	function openBadge(b: ShownBadge) {
		detail = b;
		detailOpen = true;
	}
</script>

{#snippet head(icon: IconName, label: string)}
	<span class="head" title={label}><Icon name={icon} size="1.1em" /><span class="visually-hidden">{label}</span></span>
{/snippet}

{#snippet copyButton(text: string, what: string)}
	<button type="button" class="copy" aria-label={t.common.copyThing(what)} title={t.common.copyThing(what)} onclick={() => copy(text, what)}
		><Icon name="copy" size="1em" /></button
	>
{/snippet}

<dl class="details">
	{#if petname}
		<div class="row">
			<dt>{@render head('name-tag', t.profile.petname)}</dt>
			<dd>{petname}</dd>
		</div>
	{/if}
	{#if profile?.birthday}
		<div class="row">
			<dt>{@render head('cake', t.profile.birthday)}</dt>
			<dd>{birthdayText(profile.birthday)}</dd>
		</div>
	{/if}
	<div class="row">
		<dt>{@render head('key', t.profile.pubkey)}</dt>
		<dd><span class="mono">{npub.slice(0, 12)}…{npub.slice(-4)}</span>{@render copyButton(npub, 'npub ')}</dd>
	</div>
	{#if lightning}
		<div class="row">
			<dt>{@render head('zap', t.profile.lightning)}</dt>
			<dd><span class="mono">{lightning}</span>{@render copyButton(lightning, t.profile.lightning)}</dd>
		</div>
	{/if}
	{#if identities.length > 0}
		<div class="row">
			<dt>{@render head('link', t.profile.identities)}</dt>
			<dd class="accounts">
				{#each identities as id (id.label)}
					{#if id.url}
						<a class="mono" href={id.url} target="_blank" rel="noopener noreferrer"
							>{id.label}<Icon name="external" size="0.9em" /></a
						>
					{:else}
						<span class="mono">{id.label}</span>
					{/if}
				{/each}
			</dd>
		</div>
	{/if}
	{#if badges.length > 0 || onmanage}
		<div class="row">
			<dt>{@render head('medal', t.profile.badges)}</dt>
			<dd>
				<span class="count">{badges.length}</span>
				{#if onmanage}
					<button type="button" class="manage" onclick={onmanage}>{t.profile.manageBadges}</button>
				{/if}
			</dd>
		</div>
		{#if badges.length > 0}
			<ul class="badges">
				{#each badges as b (b.ref.e)}
					<li>
						<button
							type="button"
							class="badge"
							title={b.info?.description ?? b.info?.name}
							disabled={!b.info}
							onclick={() => openBadge(b)}
						>
							<BadgeImage src={b.info?.thumb} size={44} />
							<span class="name">{b.info?.name ?? t.common.loading}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</dl>

<Sheet bind:open={detailOpen} title={detail?.info?.name ?? t.profile.badges}>
	{#if detail?.info}
		<div class="detail">
			<BadgeImage src={detail.info.image ?? detail.info.thumb} size={160} alt={detail.info.name} />
			{#if detail.info.description}<p class="desc">{detail.info.description}</p>{/if}
			<p class="issuer"><Avatar pubkey={detail.issuer} size={22} link /><UserName pubkey={detail.issuer} /></p>
		</div>
	{/if}
</Sheet>

<style>
	.details {
		margin: 0;
		padding: 0.2rem 1rem 0.4rem;
		display: grid;
		gap: 0.35rem;
		font-size: 0.88rem;
	}
	.row {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		min-width: 0;
	}
	dt {
		flex: none;
		width: 1.4rem;
		display: flex;
		justify-content: center;
		color: var(--muted);
		line-height: 1.6;
	}
	.head {
		display: inline-flex;
		align-items: center;
		min-height: 1.6em;
	}
	dd {
		margin: 0;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.3rem;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}
	.mono {
		font-family: ui-monospace, monospace;
		font-size: 0.82rem;
	}
	.copy {
		display: inline-grid;
		place-items: center;
		font: inherit;
		min-width: 32px;
		min-height: 32px;
		margin-block: -0.3rem;
		border: none;
		border-radius: 999px;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.copy:hover {
		background: var(--surface-2);
	}
	.accounts {
		flex-direction: column;
		align-items: flex-start;
		gap: 0.1rem;
	}
	.accounts a {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		color: var(--link);
		text-decoration: none;
	}
	.accounts a:hover {
		text-decoration: underline;
	}
	.count {
		color: var(--muted);
	}
	.manage {
		margin-left: auto;
		font: inherit;
		font-size: 0.78rem;
		padding: 0.15rem 0.75rem;
		min-height: 30px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.badges {
		list-style: none;
		margin: 0;
		padding: 0.1rem 0 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(4.6rem, 1fr));
		gap: 0.4rem;
	}
	.badge {
		width: 100%;
		display: grid;
		justify-items: center;
		gap: 0.25rem;
		font: inherit;
		padding: 0.3rem 0.1rem;
		border: none;
		border-radius: var(--r-s);
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	.badge:hover:not(:disabled) {
		background: var(--surface-2);
	}
	.badge:disabled {
		cursor: default;
	}
	.name {
		font-size: 0.72rem;
		line-height: 1.3;
		text-align: center;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.detail {
		display: grid;
		justify-items: center;
		gap: 0.6rem;
		padding: 0.4rem 0;
	}
	.desc {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		text-align: center;
	}
	.issuer {
		margin: 0;
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.85rem;
		color: var(--muted);
	}
</style>
