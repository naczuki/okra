<script lang="ts">
	import { confirmNsec } from '../stores/nsecGuard';
	// ザップ（NIP-57）の画面：金額とコメントを選ぶ → 請求書をもらう → WebLN かウォレットアプリで払う → 受領書を待つ
	import { untrack } from 'svelte';
	import { profiles } from '../nostr/cache.svelte';
	import { articleMeta } from '../nostr/article';
	import {
		hasWebLN,
		payWithWebLN,
		prepareZap,
		requestInvoice,
		watchZapReceipt,
		type ZapPlan
	} from '../nostr/zaps.svelte';
	import { closeZap, zapDialog } from '../stores/zap.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import QrCode from './QrCode.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	const PRESETS = [21, 100, 500, 1000, 5000];

	let dialog = $state<HTMLDialogElement>();
	type Step = 'preparing' | 'error' | 'form' | 'invoicing' | 'invoice' | 'done';
	let step = $state<Step>('preparing');
	let errorMessage = $state('');
	let plan = $state<ZapPlan | undefined>();
	let amount = $state<number | undefined>(21);
	let custom = $state('');
	let comment = $state('');
	let invoice = $state('');
	let paying = $state(false);
	let paidByWebLN = $state(false);
	let stopWatch: (() => void) | undefined;
	/** 開くたびに増やして、閉じたあとに届いた古い結果を捨てる */
	let session = 0;

	const recipient = $derived(zapDialog.recipient);
	const profile = $derived(profiles.get(recipient));
	const minSats = $derived(plan ? Math.ceil(plan.pay.minSendable / 1000) : 1);
	const maxSats = $derived(plan ? Math.floor(plan.pay.maxSendable / 1000) : Infinity);
	const sats = $derived(custom.trim() ? Number(custom.trim().replace(/[,，]/g, '')) : amount);
	const amountError = $derived.by(() => {
		if (sats === undefined || !Number.isInteger(sats) || sats <= 0) return t.zap.errorAmountInteger;
		if (plan && (sats < minSats || sats > maxSats)) {
			return t.zap.errorAmountRange(minSats.toLocaleString(), maxSats.toLocaleString());
		}
		return '';
	});
	const commentMax = $derived(plan ? (plan.pay.allowsNostr ? 280 : plan.pay.commentAllowed) : 0);
	const targetLabel = $derived.by(() => {
		const target = zapDialog.target;
		if (!target) return '';
		if (target.kind === 30023) return t.zap.targetArticle(articleMeta(target).title);
		const text = target.content.replace(/\s+/g, ' ').trim();
		return text ? t.zap.targetNote(`${[...text].slice(0, 40).join('')}${[...text].length > 40 ? '…' : ''}`) : t.zap.targetNoteEmpty;
	});

	$effect(() => {
		if (!dialog) return;
		if (zapDialog.open && !dialog.open) {
			untrack(start);
			dialog.showModal();
		} else if (!zapDialog.open && dialog.open) {
			dialog.close();
		}
	});

	function reset() {
		stopWatch?.();
		stopWatch = undefined;
		plan = undefined;
		invoice = '';
		comment = '';
		custom = '';
		paying = false;
		paidByWebLN = false;
		errorMessage = '';
	}

	async function start() {
		reset();
		const my = ++session;
		if (zapDialog.split) {
			step = 'error';
			errorMessage = t.zap.splitUnsupported;
			return;
		}
		step = 'preparing';
		try {
			const p = await prepareZap(zapDialog.recipient, zapDialog.target ?? undefined, zapDialog.relay);
			if (my !== session) return;
			plan = p;
			const min = Math.ceil(p.pay.minSendable / 1000);
			const max = Math.floor(p.pay.maxSendable / 1000);
			amount = PRESETS.find((n) => n >= min && n <= max);
			if (amount === undefined) custom = String(min);
			step = 'form';
		} catch (e) {
			if (my !== session) return;
			step = 'error';
			errorMessage = errorText(e);
		}
	}

	function onClose() {
		session++;
		stopWatch?.();
		stopWatch = undefined;
		closeZap();
	}

	async function getInvoice(e: SubmitEvent) {
		e.preventDefault();
		if (!plan || amountError || sats === undefined) return;
		if (!(await confirmNsec('publish', comment))) return;
		const my = session;
		step = 'invoicing';
		try {
			const res = await requestInvoice(plan, sats * 1000, comment.trim());
			if (my !== session) return;
			invoice = res.invoice;
			step = 'invoice';
			if (plan.pay.allowsNostr) {
				stopWatch = watchZapReceipt(plan, invoice, () => {
					if (my !== session) return;
					received();
				});
			}
		} catch (err) {
			if (my !== session) return;
			step = 'form';
			toast(errorText(err), true);
		}
	}

	function received() {
		stopWatch?.();
		stopWatch = undefined;
		step = 'done';
		toast(t.zap.sent(sats?.toLocaleString() ?? ''));
		const my = session;
		setTimeout(() => {
			if (my === session && zapDialog.open) closeZap();
		}, 1500);
	}

	async function payByWebLN() {
		if (paying) return;
		paying = true;
		try {
			await payWithWebLN(invoice);
			paidByWebLN = true;
			if (!plan?.pay.allowsNostr) {
				step = 'done';
				toast(t.zap.toastPaid);
			}
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			paying = false;
		}
	}

	async function copyInvoice() {
		try {
			await navigator.clipboard.writeText(invoice);
			toast(t.zap.toastCodeCopied);
		} catch {
			toast(t.common.toastCopyFailed, true);
		}
	}

	// closedby="any" 未対応のブラウザ（Safari）向け：枠の外をタップしたら閉じる
	function lightDismissFallback(e: MouseEvent) {
		if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
		if (e.target !== dialog) return;
		const r = dialog.getBoundingClientRect();
		const inside = r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right;
		if (!inside) dialog.close();
	}

	function pick(n: number) {
		amount = n;
		custom = '';
	}

	const lightningAddress = $derived(profile?.lud16 ?? (profile?.lud06 ? 'LNURL' : ''));
</script>

<dialog
	bind:this={dialog}
	class="zap"
	aria-labelledby="zap-title"
	{...{ closedby: 'any' }}
	onclose={onClose}
	onclick={lightDismissFallback}
>
	{#if zapDialog.open}
		<div class="inner">
			<div class="head">
				<h2 id="zap-title"><Icon name="zap" size="1.3em" /><span class="visually-hidden">zap</span></h2>
				<button type="button" class="ghost" onclick={() => dialog?.close()}>{t.common.close}</button>
			</div>

			<div class="who">
				<Avatar pubkey={recipient} size={36} />
				<div class="who-text">
					<UserName pubkey={recipient} />
					{#if lightningAddress}<small>{lightningAddress}</small>{/if}
				</div>
			</div>
			{#if targetLabel}
				<p class="target">{t.zap.targetTo(targetLabel)}</p>
			{/if}

			{#if step === 'preparing'}
				<p class="muted">{t.zap.asking}</p>
			{:else if step === 'error'}
				<p class="error">{errorMessage}</p>
				{#if !zapDialog.split}
					<button type="button" onclick={start}>{t.common.retry}</button>
				{/if}
			{:else if step === 'form' || step === 'invoicing'}
				{#if plan && !plan.pay.allowsNostr}
					<p class="warn">
						{t.zap.notZapWallet}
					</p>
				{/if}
				<form onsubmit={getInvoice}>
					<div class="presets" role="group" aria-label={t.zap.amountLabel}>
						{#each PRESETS as n (n)}
							<button
								type="button"
								aria-pressed={!custom.trim() && amount === n}
								disabled={n < minSats || n > maxSats}
								onclick={() => pick(n)}>{n.toLocaleString()}</button
							>
						{/each}
					</div>
					<label class="field">
						<span>{t.zap.customAmount}</span>
						<input type="text" inputmode="numeric" pattern="[0-9]*" bind:value={custom} placeholder={t.zap.customAmountPlaceholder} />
					</label>
					{#if commentMax > 0}
						<label class="field">
							<span>{t.zap.comment}</span>
							<input type="text" bind:value={comment} maxlength={commentMax} placeholder={t.zap.commentPlaceholder} />
						</label>
					{/if}
					{#if amountError && (custom.trim() || amount !== undefined)}
						<small class="error">{amountError}</small>
					{/if}
					<button type="submit" class="ok" disabled={!!amountError || step === 'invoicing'}>
						{step === 'invoicing' ? t.zap.creatingCode : t.zap.send}
					</button>
				</form>
			{:else if step === 'invoice'}
				<p class="amount">{t.zap.codeTitle(sats?.toLocaleString() ?? '')}</p>
				<!-- BOLT 11：QR コードには大文字を使う（SHOULD）。大文字だと英数字モードになり、QR も小さくなる -->
				<!-- QR をタップしてもウォレットアプリが開く。下の「ウォレットアプリで開く」と同じなので、読み上げとキーボードでは飛ばす -->
				<div class="qr-box">
					<a class="qr-link" href="lightning:{invoice}" tabindex="-1" aria-hidden="true">
						<QrCode text={invoice.toUpperCase()} size={240} label={t.zap.codeQrLabel(sats?.toLocaleString() ?? '')} />
					</a>
				</div>
				<!-- WoS などのアプリで開く・コピーする人が多いので、WebLN は強調せず一番下に置く -->
				<div class="pay">
					<a class="button" href="lightning:{invoice}"><Icon name="external" />{t.zap.openWallet}</a>
					<button type="button" onclick={copyInvoice}><Icon name="copy" />{t.zap.copyCode}</button>
					{#if hasWebLN()}
						<button type="button" disabled={paying || paidByWebLN} onclick={payByWebLN}>
							{#if paidByWebLN}<Icon name="check" />{:else}<Icon name="zap" />{/if}
							{paying ? t.zap.paying : paidByWebLN ? t.zap.paid : t.zap.payWebLN}
						</button>
					{/if}
				</div>
				<code class="invoice" title={invoice}>{invoice}</code>
				{#if plan?.pay.allowsNostr}
					<p class="muted">
						{paidByWebLN ? t.zap.waitingReceipt : t.zap.autoClose}
					</p>
				{:else}
					<p class="muted">{t.zap.noReceipt}</p>
				{/if}
			{:else if step === 'done'}
				<p class="done"><Icon name="check" />{t.zap.sent(sats?.toLocaleString() ?? '')}</p>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.zap {
		width: min(420px, calc(100vw - 24px));
		max-height: 90dvh;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		overscroll-behavior: contain;
	}
	.zap::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	.inner {
		display: grid;
		gap: 0.7rem;
		padding: 0.9rem 1rem 1rem;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	h2 :global(.icon) {
		color: var(--warn);
	}
	.qr-box {
		display: grid;
		justify-items: center;
		gap: 0.3rem;
	}
	.qr-link {
		display: block;
		line-height: 0;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
	}
	.who-text {
		display: grid;
		min-width: 0;
	}
	.who-text small {
		color: var(--muted);
		font-size: 0.8rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.target {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	form {
		display: grid;
		gap: 0.6rem;
	}
	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.presets button {
		flex: 1 0 auto;
		font-variant-numeric: tabular-nums;
	}
	.presets button[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.field {
		display: grid;
		gap: 0.25rem;
		font-size: 0.88rem;
	}
	input {
		font: inherit;
		padding: 0.45rem 0.6rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		min-width: 0;
	}
	button,
	a.button {
		font: inherit;
		padding: 0.45rem 0.9rem;
		border-radius: 999px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		min-height: 40px;
		text-decoration: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
	}
	button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.ghost {
		border-color: transparent;
		min-height: 36px;
	}
	.ok {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}
	.pay {
		display: grid;
		gap: 0.45rem;
	}
	.invoice {
		display: block;
		font-size: 0.72rem;
		padding: 0.4rem 0.5rem;
		border-radius: 8px;
		background: var(--surface-2);
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		user-select: all;
	}
	.amount,
	.done {
		margin: 0;
		font-weight: 600;
	}
	.done {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.muted {
		margin: 0;
		color: var(--muted);
		font-size: 0.85rem;
		line-height: 1.6;
	}
	.warn {
		margin: 0;
		padding: 0.5rem 0.6rem;
		border-radius: 8px;
		background: var(--warn-soft);
		color: var(--warn-text);
		font-size: 0.85rem;
		line-height: 1.6;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 0.85rem;
		line-height: 1.6;
	}
</style>
