<script lang="ts">
	// 自分が作ったチャンネル（NIP-28）の名前・説明・画像の編集。入口はチャンネルの画面の「その他」（⋯）（2026-12-02 にユーザーと決めた）。
	// 開いたときに kind:40 と最新の kind:41 を読み、「保存」で変えた項目だけを、保存の直前に読み直した最新版に書いて kind:41 で送る
	import ViewFrame from './ViewFrame.svelte';
	import { auth } from '../stores/auth.svelte';
	import { closeView } from '../stores/nav.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { confirmNsec } from '../stores/nsecGuard';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import { fetchChannelEvents, saveChannel } from '../nostr/channels.svelte';
	import { changedChannelFields, channelFormOf, currentChannelJson, type ChannelForm } from '../nostr/channelEdit';
	import { isSafeUrl } from '../nostr/tags';
	import { uploadFile } from '../nostr/upload';
	import { t } from '../i18n';

	let { id, relays = [] }: { id: string; relays?: string[] } = $props();

	const pubkey = $derived(auth.pubkey);
	const uid = $props.id();

	let loading = $state(true);
	/** 読み込めたチャンネルの作成者（見つからなければ undefined） */
	let creator = $state<string>();
	let initial = $state.raw<ChannelForm>(channelFormOf({}));
	let form = $state<ChannelForm>(channelFormOf({}));
	let busy = $state(false);
	let uploading = $state(false);

	const dirty = $derived(changedChannelFields(initial, form).length > 0);
	const nameMissing = $derived(!form.name.trim());
	const canEdit = $derived(!!pubkey && creator === pubkey);

	$effect(() => {
		const target = id;
		loading = true;
		let cancelled = false;
		void fetchChannelEvents(target, relays)
			.then(({ create, update }) => {
				if (cancelled) return;
				creator = create?.pubkey;
				if (!create) return;
				const f = channelFormOf(currentChannelJson(create, update));
				initial = f;
				form = { ...f };
			})
			.catch((err) => toast(errorText(err), true))
			.finally(() => {
				if (!cancelled) loading = false;
			});
		return () => {
			cancelled = true;
		};
	});

	async function back() {
		if (dirty && !(await confirmAction({ title: t.channel.discardTitle, okLabel: t.channel.discard, danger: true })))
			return;
		closeView();
	}

	async function save() {
		if (!canEdit || busy || !dirty || nameMissing || uploading) return;
		if (!(await confirmNsec('publish', ...Object.values(form)))) return;
		busy = true;
		try {
			await saveChannel(id, relays, initial, $state.snapshot(form));
			toast(t.channel.toastSaved);
			initial = { ...form };
			closeView();
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}

	async function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		uploading = true;
		try {
			form.picture = (await uploadFile(file, settings.uploadServer)).url;
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			uploading = false;
		}
	}

	const picturePreview = $derived(isSafeUrl(form.picture.trim()) ? form.picture.trim() : undefined);
</script>

<ViewFrame title={t.channel.edit} onback={back}>
	{#snippet actions()}
		{#if canEdit}
			<button
				type="button"
				class="save"
				disabled={loading || busy || !dirty || nameMissing || uploading}
				onclick={save}>{busy ? t.channel.saving : t.channel.save}</button
			>
		{/if}
	{/snippet}
	{#if !pubkey}
		<p class="note">{t.channel.loginToEdit}</p>
	{:else if loading}
		<p class="note">{t.common.loading}</p>
	{:else if !creator}
		<p class="note">{t.channel.notFound}</p>
	{:else if !canEdit}
		<p class="note">{t.channel.notCreator}</p>
	{:else}
		<form
			class="form"
			onsubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<div class="field">
				<span class="label" id="{uid}-pic">{t.channel.picture}</span>
				<div class="icon-row">
					{#if picturePreview}
						<img class="pic" src={picturePreview} alt="" referrerpolicy="no-referrer" />
					{:else}
						<div class="pic"></div>
					{/if}
					<div class="img-row">
						<input
							type="url"
							bind:value={form.picture}
							placeholder="https://…"
							aria-label={t.channel.pictureUrlLabel}
							inputmode="url"
							autocapitalize="off"
						/>
						<label class="btn" class:disabled={uploading}>
							<input type="file" accept="image/*" disabled={uploading} onchange={pick} />
							{uploading ? t.channel.uploading : t.channel.pickImage}
						</label>
					</div>
				</div>
			</div>
			<label class="field"
				><span class="label">{t.channel.name}</span><input
					type="text"
					bind:value={form.name}
					required
					aria-invalid={nameMissing}
					aria-describedby={nameMissing ? `${uid}-name-error` : undefined}
				/></label
			>
			{#if nameMissing}<p class="error" id="{uid}-name-error">{t.channel.nameRequired}</p>{/if}
			<label class="field"><span class="label">{t.channel.about}</span><textarea rows="4" bind:value={form.about}></textarea></label>
			<p class="note">{t.channel.note}</p>
		</form>
	{/if}
</ViewFrame>

<style>
	.form {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.9rem;
		padding: 0.9rem 1rem 6rem;
	}
	.field {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.3rem;
		min-width: 0;
	}
	.label {
		font-size: 0.78rem;
		color: var(--muted);
	}
	input[type='text'],
	input[type='url'],
	textarea {
		font: inherit;
		font-size: 0.92rem;
		padding: 0.45rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		width: 100%;
		min-width: 0;
		box-sizing: border-box;
	}
	textarea {
		resize: vertical;
	}
	.icon-row {
		display: flex;
		gap: 0.7rem;
		align-items: center;
	}
	.pic {
		flex: none;
		width: 48px;
		height: 48px;
		object-fit: cover;
		border-radius: var(--media-radius);
		background: var(--surface-2);
	}
	.img-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		flex: 1;
		min-width: 0;
	}
	.img-row input[type='url'] {
		flex: 1 1 8rem;
		font-size: 0.82rem;
	}
	.btn {
		flex: none;
		font-size: 0.82rem;
		padding: 0.4rem 0.7rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		white-space: nowrap;
	}
	.btn.disabled {
		opacity: 0.5;
		cursor: default;
	}
	.btn input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}
	.btn:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.error {
		margin: 0;
		font-size: 0.78rem;
		color: var(--danger);
	}
	.error::before {
		content: '⚠ ';
	}
	.note {
		margin: 0;
		font-size: 0.78rem;
		color: var(--muted);
		padding: 0.9rem 1rem 0;
	}
	.form .note {
		padding: 0;
	}
	.save {
		font: inherit;
		font-size: 0.82rem;
		padding: 0.2rem 0.95rem;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
		min-height: 32px;
	}
	.save:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
