<script lang="ts">
	// 自分のプロフィール（kind:0）の編集。入口は自分のプロフィール画面のヘッダー右「プロフィールを編集」。
	// 開いたときに最新の kind:0 を読み、「保存」で変えた項目だけを、保存の直前に読み直した最新版に書いて送る
	import ViewFrame from './ViewFrame.svelte';
	import Avatar from '../components/Avatar.svelte';
	import { auth } from '../stores/auth.svelte';
	import { closeView } from '../stores/nav.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { confirmNsec } from '../stores/nsecGuard';
	import { settings } from '../stores/settings.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import { fetchMyProfileEvent, saveMyProfile } from '../nostr/myProfile';
	import { birthdayError, changedFields, formOf, profileJson, type ProfileForm } from '../nostr/profileEdit';
	import { isSafeUrl } from '../nostr/tags';
	import { uploadFile } from '../nostr/upload';

	const pubkey = $derived(auth.pubkey);

	let loading = $state(true);
	let initial = $state.raw<ProfileForm>(formOf({}));
	let form = $state<ProfileForm>(formOf({}));
	let busy = $state(false);
	let uploading = $state<'picture' | 'banner' | undefined>();

	const dirty = $derived(changedFields(initial, form).length > 0);
	const bdayError = $derived(birthdayError(form));

	$effect(() => {
		const pk = pubkey;
		if (!pk) return;
		loading = true;
		let cancelled = false;
		void fetchMyProfileEvent(pk)
			.then((event) => {
				if (cancelled) return;
				const f = formOf(profileJson(event?.content));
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
		if (
			dirty &&
			!(await confirmAction({
				title: '変更を破棄しますか？',
				message: '保存していない変更は消えます。',
				okLabel: '破棄する',
				danger: true
			}))
		)
			return;
		closeView();
	}

	async function save() {
		if (!pubkey || busy || !dirty) return;
		if (bdayError) {
			toast(bdayError, true);
			return;
		}
		if (!(await confirmNsec('publish', ...Object.values(form)))) return;
		busy = true;
		try {
			await saveMyProfile(pubkey, initial, $state.snapshot(form));
			toast('プロフィールを保存しました');
			initial = { ...form };
			closeView();
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}

	async function pick(field: 'picture' | 'banner', e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		uploading = field;
		try {
			form[field] = (await uploadFile(file, settings.uploadServer)).url;
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			uploading = undefined;
		}
	}

	const bannerPreview = $derived(isSafeUrl(form.banner.trim()) ? form.banner.trim() : undefined);
	const picturePreview = $derived(isSafeUrl(form.picture.trim()) ? form.picture.trim() : undefined);
</script>

{#snippet imageField(field: 'picture' | 'banner', label: string)}
	<div class="img-row">
		<input type="url" bind:value={form[field]} placeholder="https://…" aria-label="{label}の URL" inputmode="url" autocapitalize="off" />
		<label class="btn" class:disabled={!!uploading}>
			<input type="file" accept="image/*" disabled={!!uploading} onchange={(e) => pick(field, e)} />
			{uploading === field ? 'アップロード中…' : '画像を選ぶ'}
		</label>
	</div>
{/snippet}

<ViewFrame title="プロフィールを編集" onback={back}>
	{#snippet actions()}
		<button type="button" class="save" disabled={loading || busy || !dirty || !!uploading} onclick={save}
			>{busy ? '保存中…' : '保存'}</button
		>
	{/snippet}
	{#if !pubkey}
		<p class="note">ログインすると編集できます。</p>
	{:else if loading}
		<p class="note">読み込み中…</p>
	{:else}
		<form
			class="form"
			onsubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<div class="field">
				<span class="label">バナー</span>
				{#if bannerPreview}
					<img class="banner" src={bannerPreview} alt="" referrerpolicy="no-referrer" />
				{:else}
					<div class="banner empty"></div>
				{/if}
				{@render imageField('banner', 'バナー')}
			</div>
			<div class="field">
				<span class="label">アイコン</span>
				<div class="icon-row">
					{#if picturePreview}
						<img class="avatar" src={picturePreview} alt="" referrerpolicy="no-referrer" />
					{:else}
						<Avatar {pubkey} size={48} />
					{/if}
					{@render imageField('picture', 'アイコン')}
				</div>
			</div>
			<label class="field"><span class="label">表示名</span><input type="text" bind:value={form.display_name} /></label>
			<label class="field"
				><span class="label">ユーザー名（@ の後ろ）</span><input type="text" bind:value={form.name} autocapitalize="off" /></label
			>
			<label class="field"><span class="label">自己紹介</span><textarea rows="4" bind:value={form.about}></textarea></label>
			<label class="field"
				><span class="label">ウェブサイト</span><input type="url" bind:value={form.website} inputmode="url" autocapitalize="off" /></label
			>
			<label class="field"
				><span class="label">NIP-05</span><input
					type="text"
					bind:value={form.nip05}
					inputmode="email"
					autocapitalize="off"
					placeholder="name@example.com"
				/></label
			>
			<label class="field"
				><span class="label">ライトニングアドレス（zap の受け取り先）</span><input
					type="text"
					bind:value={form.lud16}
					inputmode="email"
					autocapitalize="off"
					placeholder="name@example.com"
				/></label
			>
			<fieldset class="field">
				<legend class="label">誕生日（年は任意です）</legend>
				<div class="bday">
					<input class="y" type="text" inputmode="numeric" bind:value={form.birthYear} aria-label="年" />年
					<input type="text" inputmode="numeric" bind:value={form.birthMonth} aria-label="月" />月
					<input type="text" inputmode="numeric" bind:value={form.birthDay} aria-label="日" />日
				</div>
				{#if bdayError}<p class="error">{bdayError}</p>{/if}
			</fieldset>
			<p class="note">ここに無い項目（ほかのクライアントで入れたもの）は、そのまま保存します。</p>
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
		margin: 0;
		padding: 0;
		border: 0;
	}
	.label {
		font-size: 0.78rem;
		color: var(--muted);
		padding: 0;
	}
	input[type='text'],
	input[type='url'],
	textarea {
		font: inherit;
		font-size: 0.92rem;
		padding: 0.45rem 0.6rem;
		border-radius: 8px;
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
	.banner {
		display: block;
		width: 100%;
		height: 88px;
		object-fit: cover;
		border-radius: 8px;
		background: var(--surface-2);
	}
	.icon-row {
		display: flex;
		gap: 0.7rem;
		align-items: center;
	}
	.icon-row > :global(*:first-child) {
		flex: none;
	}
	.avatar {
		width: 48px;
		height: 48px;
		object-fit: cover;
		border-radius: var(--avatar-radius);
		background: var(--surface-2);
	}
	.img-row {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex: 1;
		min-width: 0;
	}
	.img-row input[type='url'] {
		flex: 1;
		font-size: 0.82rem;
	}
	.btn {
		flex: none;
		font-size: 0.82rem;
		padding: 0.4rem 0.7rem;
		border-radius: 8px;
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
	.bday {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	.bday input {
		width: 3.2em;
		text-align: center;
	}
	.bday input.y {
		width: 4.6em;
	}
	.error {
		margin: 0;
		font-size: 0.78rem;
		color: var(--danger);
	}
	.note {
		margin: 0;
		font-size: 0.78rem;
		color: var(--muted);
		padding: 0 1rem;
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
