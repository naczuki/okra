<script lang="ts">
	// 自分のバッジ（NIP-58）を管理するシート。「プロフィールに表示中」（並べ替え・外す）と
	// 「非表示」（贈られたけれど出していないもの。外したものもここに戻る。表示する）。
	// ミュートしている人が贈ったバッジは出さない
	import {
		awardInfo,
		ensureMyBadges,
		isBadgeShownByMe,
		moveMyBadge,
		myBadges,
		refOfAward,
		requestAwardDefinition,
		requestBadge,
		setBadgeShown,
		shownBadges
	} from '../nostr/badges.svelte';
	import { profileBadgeRefs } from '../nostr/badges';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import type { NostrEvent } from '../nostr/types';
	import { errorText, toast } from '../stores/ui.svelte';
	import BadgeImage from './BadgeImage.svelte';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	let { open = $bindable(false), me }: { open?: boolean; me: string } = $props();

	$effect(() => {
		if (open) void ensureMyBadges(me, true);
	});

	const shown = $derived(shownBadges(myBadges.list, me));
	const hidden = $derived(
		myBadges.awards.filter((a) => !isBadgeShownByMe(a.id) && !mutedPubkeys.has(a.pubkey) && awardInfo(a) !== null)
	);
	$effect(() => {
		if (!open) return;
		for (const r of profileBadgeRefs(myBadges.list)) requestBadge(r);
		for (const a of myBadges.awards) requestAwardDefinition(a);
	});

	async function run(task: () => Promise<void>) {
		try {
			await task();
		} catch (err) {
			toast(errorText(err), true);
		}
	}

	function show(award: NostrEvent) {
		const ref = refOfAward(award);
		if (ref) void run(() => setBadgeShown(ref, true));
	}
</script>

<Sheet bind:open title={t.profile.manageBadges}>
	{#if !myBadges.loaded}
		<p class="note">{t.common.loading}</p>
	{:else}
		<h3>{t.profile.badgesShown}</h3>
		{#if shown.length === 0}
			<p class="note">{t.profile.badgesShownNone}</p>
		{:else}
			<ul>
				{#each shown as b, i (b.ref.e)}
					<li class="item">
						<BadgeImage src={b.info?.thumb} size={36} />
						<span class="text">
							<b>{b.info?.name ?? t.common.loading}</b>
							<small><UserName pubkey={b.issuer} /></small>
						</span>
						<button
							type="button"
							class="icon"
							aria-label={t.profile.badgeUp}
							title={t.profile.badgeUp}
							disabled={myBadges.busy || i === 0}
							onclick={() => run(() => moveMyBadge(b.ref.e, -1))}><Icon name="arrow-up" size="1em" /></button
						>
						<button
							type="button"
							class="icon"
							aria-label={t.profile.badgeDown}
							title={t.profile.badgeDown}
							disabled={myBadges.busy || i === shown.length - 1}
							onclick={() => run(() => moveMyBadge(b.ref.e, 1))}><Icon name="arrow-down" size="1em" /></button
						>
						<button
							type="button"
							class="pill"
							disabled={myBadges.busy}
							onclick={() => run(() => setBadgeShown(b.ref, false))}>{t.profile.badgeHide}</button
						>
					</li>
				{/each}
			</ul>
		{/if}

		<h3>{t.profile.badgesHidden}</h3>
		{#if hidden.length === 0}
			<p class="note">{t.profile.badgesHiddenNone}</p>
		{:else}
			<ul>
				{#each hidden as a (a.id)}
					{@const info = awardInfo(a)}
					<li class="item">
						<BadgeImage src={info?.thumb} size={36} />
						<span class="text">
							<b>{info?.name ?? t.common.loading}</b>
							<small><UserName pubkey={a.pubkey} /></small>
						</span>
						<button type="button" class="pill on" disabled={myBadges.busy || !info} onclick={() => show(a)}
							>{t.profile.badgeShow}</button
						>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</Sheet>

<style>
	h3 {
		margin: 0.6rem 0 0.35rem;
		font-size: 0.82rem;
		color: var(--muted);
	}
	h3:first-child {
		margin-top: 0;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.35rem;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 0.55rem;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		background: var(--surface);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: grid;
	}
	.text b {
		font-size: 0.88rem;
		overflow-wrap: anywhere;
	}
	.text small {
		font-size: 0.75rem;
		color: var(--muted);
		min-width: 0;
		overflow: hidden;
	}
	.icon {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		font: inherit;
		border: 1px solid var(--border);
		border-radius: var(--r-s);
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	.pill {
		flex: none;
		font: inherit;
		font-size: 0.8rem;
		padding: 0.15rem 0.8rem;
		min-height: 32px;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.pill.on {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.note {
		margin: 0;
		color: var(--muted);
		font-size: 0.82rem;
	}
</style>
