<script lang="ts">
	import { confirmNsec } from '../stores/nsecGuard';
	import Icon from '../components/Icon.svelte';
	import { tick, untrack } from 'svelte';
	import { channels, loadChannel } from '../nostr/channels.svelte';
	import { restartStartedFeeds } from '../nostr/feeds.svelte';
	import { decodePointer, npubOf } from '../nostr/nip19';
	import { normalizeRelayUrl, relayKey } from '../nostr/relays';
	import {
		session,
		updatePinnedChannels,
		updateRelayList,
		type PinnedChannel
	} from '../nostr/session.svelte';
	import type { RelayConfig } from '../nostr/types';
	import { auth, login, logout } from '../stores/auth.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { allTabs, setTabVisible } from '../stores/tabs.svelte';
	import {
		DEFAULT_FALLBACK_RELAYS,
		DEFAULT_INDEX_RELAYS,
		DEFAULT_SEARCH_RELAYS,
		settings,
		type QualityLevel
	} from '../stores/settings.svelte';
	import { errorText, openDefaultReactionPicker, toast } from '../stores/ui.svelte';
	import ReactionContent from '../components/ReactionContent.svelte';
	import ViewFrame from './ViewFrame.svelte';
	import Avatar from '../components/Avatar.svelte';
	import UserName from '../components/UserName.svelte';
	import { eventCache, requestEvent } from '../nostr/cache.svelte';
	import { isPrivateMute, mutedHashtags, mutedPubkeys, mutedThreads, mutedWords, muteState } from '../nostr/mutes.svelte';
	import { openView } from '../stores/nav.svelte';
	import { muteHashtag, muteWord, unmuteHashtag, unmuteThread, unmuteUser, unmuteWord } from '../stores/mute';
	import { normalizeMuteValue } from '../nostr/mutelist';
	import { NIP96_PRESETS, type UploadProtocol } from '../nostr/uploadServers';
	import FontSettings from '../components/FontSettings.svelte';
	import type { Theme } from '../theme';

	let { section }: { section?: 'relays' } = $props();
	let relaysSection = $state<HTMLDetailsElement>();
	// 項目を指定して開かれたら（自分のリレー一覧の「リレーを設定」）、その項目を開いてそこまで送る
	$effect(() => {
		if (section !== 'relays' || !relaysSection) return;
		const el = relaysSection;
		untrack(() => setSectionOpen('relays', true));
		// 開いて中身が出てから送る（閉じたままだと下に余白が足りず、そこまで送れない）
		void tick().then(() => el.scrollIntoView({ block: 'start' }));
	});

	// ---- 画像・動画の圧縮（前に使っていた eHagaki の画面と同じ4段階・同じ名前） ----
	const qualityOptions: { value: QualityLevel; label: string }[] = [
		{ value: 'none', label: 'オリジナル' },
		{ value: 'high', label: '高' },
		{ value: 'medium', label: '中' },
		{ value: 'low', label: '低' }
	];

	// ---- テーマ ----
	const themeOptions: { value: Theme; label: string; icon: 'monitor' | 'sun' | 'moon' }[] = [
		{ value: 'system', label: '端末の設定', icon: 'monitor' },
		{ value: 'light', label: 'ライト', icon: 'sun' },
		{ value: 'dark', label: 'ダーク', icon: 'moon' }
	];

	// ---- 画像・動画のアップロード先 ----
	let uploadProtocol = $state<UploadProtocol>(untrack(() => settings.uploadServer.protocol));
	let uploadUrl = $state(untrack(() => settings.uploadServer.url));
	let uploadInvalid = $state(false);
	let uploadInput = $state<HTMLInputElement>();

	function saveUploadServer(e: SubmitEvent) {
		e.preventDefault();
		const url = uploadUrl.trim();
		let ok = false;
		try {
			ok = new URL(url).protocol === 'https:';
		} catch {
			ok = false;
		}
		if (!ok) {
			uploadInvalid = true;
			uploadInput?.focus();
			return;
		}
		uploadInvalid = false;
		uploadUrl = url;
		settings.uploadServer = { protocol: uploadProtocol, url };
		toast('アップロード先を保存しました');
	}

	// ---- 項目の折りたたみ（開いている項目をこの端末に覚えておく） ----
	const openSections = $derived(new Set(settings.openSettingsSections));
	function setSectionOpen(key: string, open: boolean) {
		if (openSections.has(key) === open) return;
		settings.openSettingsSections = open
			? [...settings.openSettingsSections, key]
			: settings.openSettingsSections.filter((k) => k !== key);
	}

	// ---- リレー設定 ----
	function relaysToText(list: string[]) {
		return list.join('\n');
	}
	function textToRelays(text: string): string[] {
		return [
			...new Set(
				text
					.split(/\s+/)
					.map((s) => s.trim())
					.filter((s) => /^wss?:\/\/[^\s]+$/.test(s))
			)
		];
	}
	let searchText = $state(relaysToText(settings.searchRelays));
	let fallbackText = $state(relaysToText(settings.fallbackRelays));
	let indexText = $state(relaysToText(settings.indexRelays));

	function saveRelays(e: SubmitEvent) {
		e.preventDefault();
		const search = textToRelays(searchText);
		settings.searchRelays = search.length ? search : DEFAULT_SEARCH_RELAYS;
		settings.fallbackRelays = textToRelays(fallbackText);
		settings.indexRelays = textToRelays(indexText);
		searchText = relaysToText(settings.searchRelays);
		fallbackText = relaysToText(settings.fallbackRelays);
		indexText = relaysToText(settings.indexRelays);
		toast('リレー設定を保存しました');
	}

	function resetRelays() {
		searchText = relaysToText(DEFAULT_SEARCH_RELAYS);
		fallbackText = relaysToText(DEFAULT_FALLBACK_RELAYS);
		indexText = relaysToText(DEFAULT_INDEX_RELAYS);
	}

	// ---- チャンネルのピン留め（NIP-78 kind:30078 に保存して端末間で同期） ----
	let busy = $state(false);
	let channelInput = $state('');

	$effect(() => {
		for (const p of session.pinnedChannels) void loadChannel(p.id, p.relays);
		for (const id of session.publicChats) void loadChannel(id);
	});

	const pinnedIds = $derived(new Set(session.pinnedChannels.map((p) => p.id)));
	const candidates = $derived(session.publicChats.filter((id) => !pinnedIds.has(id)));

	async function change(fn: (cur: PinnedChannel[]) => PinnedChannel[], done: string) {
		busy = true;
		try {
			await updatePinnedChannels(fn);
			toast(done);
		} catch (e) {
			toast(errorText(e), true);
		} finally {
			busy = false;
		}
	}

	function pin(id: string, relays: string[] = []) {
		return change(
			(cur) => (cur.some((c) => c.id === id) ? cur : [...cur, { id, relays }]),
			'ピン留めしました'
		);
	}

	function unpin(id: string) {
		return change((cur) => cur.filter((c) => c.id !== id), 'ピン留めを解除しました');
	}

	function move(id: string, delta: number) {
		return change((cur) => {
			const i = cur.findIndex((c) => c.id === id);
			const j = i + delta;
			if (i < 0 || j < 0 || j >= cur.length) return cur;
			const next = [...cur];
			[next[i], next[j]] = [next[j], next[i]];
			return next;
		}, '並べ替えました');
	}

	async function addFromInput(e: SubmitEvent) {
		e.preventDefault();
		const raw = channelInput.trim();
		let id: string | undefined;
		let relays: string[] = [];
		if (/^[0-9a-f]{64}$/.test(raw)) id = raw;
		else {
			const p = decodePointer(raw);
			if (p?.type === 'event') {
				id = p.id;
				relays = p.relays;
			}
		}
		if (!id) {
			toast('nevent / note / 16進数64桁の ID を入力してください', true);
			return;
		}
		const info = await loadChannel(id, relays);
		if (!info) {
			toast('チャンネル（kind:40）が見つかりませんでした', true);
			return;
		}
		await pin(id, relays.filter((r) => r.startsWith('wss://')));
		channelInput = '';
	}

	// ---- ミュート（NIP-51 kind:10000） ----
	const mutedUserList = $derived([...mutedPubkeys]);
	const mutedThreadList = $derived([...mutedThreads]);
	const mutedHashtagList = $derived([...mutedHashtags]);
	const mutedWordList = $derived([...mutedWords]);
	let hashtagInput = $state('');
	let wordInput = $state('');

	async function addMutedHashtag(e: SubmitEvent) {
		e.preventDefault();
		const tag = normalizeMuteValue('t', hashtagInput);
		if (!tag) return;
		if (/\s/.test(tag)) {
			toast('ハッシュタグには空白を入れられません', true);
			return;
		}
		if (await muteHashtag(tag)) hashtagInput = '';
	}

	async function addMutedWord(e: SubmitEvent) {
		e.preventDefault();
		const word = normalizeMuteValue('word', wordInput);
		if (!word) return;
		if (await muteWord(word)) wordInput = '';
	}
	$effect(() => {
		for (const id of mutedThreadList) requestEvent(id);
	});
	function threadPreview(id: string): string {
		const e = eventCache.get(id);
		if (!e) return `${id.slice(0, 12)}…`;
		const text = e.content.replace(/\s+/g, ' ').trim();
		return text.length > 60 ? `${text.slice(0, 60)}…` : text || '（本文なし）';
	}

	// ---- タブの表示・非表示（この端末だけ） ----
	const tabList = $derived(allTabs());
	const hiddenTabs = $derived(new Set(settings.hiddenTabs));
	const shownCount = $derived(tabList.filter((t) => !hiddenTabs.has(t.key)).length);

	// ---- リレーリスト（NIP-65 kind:10002）の編集 ----
	const cloneRelays = (rs: RelayConfig[]) => rs.map((r) => ({ url: r.url, read: r.read, write: r.write }));
	let relayDraft = $state<RelayConfig[]>(cloneRelays(session.relays));
	let relaysEdited = $state(false);
	let relayInput = $state('');
	let savingRelays = $state(false);

	// 保存済みのリストが変わった（裏で最新になった）ときは、編集していなければ合わせる
	$effect(() => {
		const base = cloneRelays(session.relays);
		if (!untrack(() => relaysEdited)) relayDraft = base;
	});

	const draftRead = $derived(relayDraft.filter((r) => r.read).length);
	const draftWrite = $derived(relayDraft.filter((r) => r.write).length);

	async function addRelay(e: SubmitEvent) {
		e.preventDefault();
		const url = normalizeRelayUrl(relayInput);
		if (!url) {
			toast('wss:// で始まる URL を入力してください', true);
			return;
		}
		if (relayDraft.some((r) => relayKey(r.url) === relayKey(url))) {
			toast('既にリストにあるリレーです', true);
			return;
		}
		if (!(await confirmNsec('publish', url))) return;
		relayDraft.push({ url, read: true, write: true });
		relaysEdited = true;
		relayInput = '';
	}

	function removeRelay(i: number) {
		relayDraft.splice(i, 1);
		relaysEdited = true;
	}

	function revertRelays() {
		relayDraft = cloneRelays(session.relays);
		relaysEdited = false;
	}

	async function saveRelayList() {
		const next = relayDraft.filter((r) => r.read || r.write);
		const ok = await confirmAction({
			title: 'リレーリストを保存しますか？',
			message: `リレーリスト（kind:10002）を送信します（読み込み ${next.filter((r) => r.read).length} 件・書き込み ${next.filter((r) => r.write).length} 件）。${
				session.relaysFromList ? '' : 'リレーリスト（kind:10002）が見つからないため、新規作成します。'
			}`,
			okLabel: '保存する'
		});
		if (!ok) return;
		savingRelays = true;
		const before = JSON.stringify(session.relays);
		try {
			await updateRelayList(next);
			relayDraft = cloneRelays(session.relays);
			relaysEdited = false;
			restartStartedFeeds();
			toast('リレーリストを保存しました');
		} catch (err) {
			// ほかの端末で変わっていて読み込み直したときは、編集中の内容をそれに合わせる
			if (JSON.stringify(session.relays) !== before) {
				relayDraft = cloneRelays(session.relays);
				relaysEdited = false;
			}
			toast(errorText(err), true);
		} finally {
			savingRelays = false;
		}
	}

	/**
	 * 引っ張って更新：設定の画面には読み直すものが無いので、ページごと読み直す（ホームでブラウザの
	 * 「引っ張って更新」をしたのと同じ。PWA でアプリの新しい版を取り込むのに使う）。ホームに戻って開き直す
	 */
	function reloadApp(): Promise<never> {
		location.reload();
		// 読み直しが始まるまで丸を回しておく
		return new Promise(() => {});
	}
</script>

<ViewFrame title="設定" onrefresh={reloadApp}>
	<div class="settings">
		<details
			class="disclosure section"
			open={openSections.has('display')}
			ontoggle={(e) => setSectionOpen('display', e.currentTarget.open)}
		>
			<summary>表示</summary>
			<fieldset class="protocol">
				<legend>テーマ</legend>
				{#each themeOptions as o (o.value)}
					<label class="radio"
						><input type="radio" name="theme" value={o.value} bind:group={settings.theme} />
						<Icon name={o.icon} size="1.1em" />{o.label}</label
					>
				{/each}
			</fieldset>
			<label class="check">
				<input type="checkbox" bind:checked={settings.dataSaver} />
				<span>
					モバイル用（通信量を抑える）
					<small>画像・動画は押したときだけ読み込み、アイコンとリンクプレビューは読み込みません。カスタム絵文字とステータスは、下の2つの設定で決まります。ヘッダーのボタンでも切り替えられます。</small>
				</span>
			</label>
			<label class="check sub">
				<input type="checkbox" bind:checked={settings.customEmojiInDataSaver} />
				<span>
					モバイル用でもカスタム絵文字を表示する
					<small>オフにすると、モバイル用モード中はカスタム絵文字を「:name:」のショートコードで表示します。絵文字を選択する画面も同じです。</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.showStatus} />
				<span>
					タイムラインにステータスを表示する
					<small>名前の下に、その人のステータス（NIP-38。<Icon name="status" size="1em" /> はひとこと、<Icon name="music" size="1em" /> は聴いている曲）を表示します。オフにすると取得もしません。プロフィール画面には、この設定にかかわらず表示します。</small>
				</span>
			</label>
			<label class="check sub">
				<input type="checkbox" bind:checked={settings.showStatusInDataSaver} disabled={!settings.showStatus} />
				<span>
					モバイル用でもステータスを表示する
					<small>オフにすると、モバイル用モード中はステータスの取得と表示を停止します。</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.showBirthday} />
				<span>
					タイムラインに誕生日のケーキを表示する
					<small>誕生日（NIP-24）が今日のユーザーのアイコンの右下に、<Icon name="cake" size="1em" /> を重ねて表示します。プロフィール画面には、この設定にかかわらず表示します。</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.mixNotificationsInHome} />
				<span>
					ホームTLに通知を流す
					<small>自分宛てのリアクション・リプライ・メンション・リポスト・引用・zap を、ホームTLの投稿に混ぜて表示します。</small>
				</span>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={settings.keepSearch} />
				<span>
					直近の検索結果を保持
					<small>検索画面を閉じても、検索ワード・絞り込み・結果を残し、次に開いたときにそのまま表示します。ページを再読み込みすると消えます。</small>
				</span>
			</label>
		</details>

		<details
			class="disclosure section"
			open={openSections.has('text')}
			ontoggle={(e) => setSectionOpen('text', e.currentTarget.open)}
		>
			<summary>文字</summary>
			{#if openSections.has('text')}<FontSettings />{/if}
		</details>

		<details
			class="disclosure section"
			open={openSections.has('tabs')}
			ontoggle={(e) => setSectionOpen('tabs', e.currentTarget.open)}
		>
			<summary>タブ</summary>
			<p class="muted small">表示するタブを選択します。1つ以上表示する必要があります。この端末のみの設定です。</p>
			<ul class="list tabs">
				{#each tabList as t (t.key)}
					{@const shown = !hiddenTabs.has(t.key)}
					<li>
						<label class="check">
							<input
								type="checkbox"
								checked={shown}
								disabled={shown && shownCount <= 1}
								onchange={(e) => setTabVisible(t.key, e.currentTarget.checked)}
							/>
							<span>{t.label}</span>
						</label>
					</li>
				{/each}
			</ul>
		</details>

		<details
			class="disclosure section"
			open={openSections.has('reaction')}
			ontoggle={(e) => setSectionOpen('reaction', e.currentTarget.open)}
		>
			<summary>リアクション</summary>
			{#if !auth.pubkey}
				<p class="muted">ログインすると使えます。</p>
			{:else}
				<div class="row default-reaction">
					<span>デフォルトのリアクション</span>
					<span class="current"
						><ReactionContent
							content={session.appSettings.defaultReaction.content}
							emojiUrl={session.appSettings.defaultReaction.emoji?.url}
						/></span
					>
					<button type="button" onclick={openDefaultReactionPicker}>変更</button>
				</div>
				<p class="muted small">
					リアクションボタンを押すと、ここで選択した絵文字を送信します（もう一度押すと取り消します）。横の <Icon name="plus" size="1em" /> でほかの絵文字を選択でき、<Icon name="chevron-down" size="1em" /> でリアクション・リポスト・引用・zap の一覧を開けます。この設定はアプリ専用データ（NIP-78 kind:30078）として保存され、端末間で同期されます。
				</p>
			{/if}
		</details>

		<details
			class="disclosure section"
			open={openSections.has('post')}
			ontoggle={(e) => setSectionOpen('post', e.currentTarget.open)}
		>
			<summary>投稿</summary>
			<p class="muted small">投稿画面では、「:」に続けて文字を打つとカスタム絵文字、「@」に続けて打つとメンションの候補が出ます。Ctrl＋Enter（Mac は ⌘＋Enter）でも投稿できます。</p>

			<label class="check">
				<input type="checkbox" bind:checked={settings.clientTag} />
				<span>
					投稿にクライアント名を付ける
					<small>投稿・リプライ・引用・リポスト・リアクションに、クライアント名「okra」（NIP-89 の client タグ）を付けます。対応しているクライアントでは「via okra」と表示されます。この端末のみの設定です。</small>
				</span>
			</label>

			<h3>画像・動画の圧縮</h3>
			<p class="muted small">アップロードの前に、画像・動画を縮小するサイズを選択します。「オリジナル」は縮小せずにそのまま送信します。この端末のみの設定です。</p>
			{#each [{ key: 'imageQuality', legend: '画像', hint: '「高」は短い辺 2048px、「中」は 1024px、「低」は 800px の WebP に変換します。20KB 以下のファイルと GIF は、縮小せずにそのまま送信します。' }, { key: 'videoQuality', legend: '動画', hint: '「高」は長い辺 1280px、「中」は 640px、「低」は 320px の MP4（H.264・AAC）に変換します。200KB 以下のファイルは、縮小せずにそのまま送信します。' }] as group (group.key)}
				<fieldset class="protocol" aria-describedby={group.hint ? `${group.key}-hint` : undefined}>
					<legend>{group.legend}</legend>
					{#each qualityOptions as o (o.value)}
						<label class="radio"
							><input
								type="radio"
								name={group.key}
								value={o.value}
								checked={settings[group.key as 'imageQuality' | 'videoQuality'] === o.value}
								onchange={() => (settings[group.key as 'imageQuality' | 'videoQuality'] = o.value)}
							/>
							{o.label}</label
						>
					{/each}
				</fieldset>
				{#if group.hint}<p id="{group.key}-hint" class="muted small">{group.hint}</p>{/if}
			{/each}

			<form class="upload" aria-labelledby="upload-heading" onsubmit={saveUploadServer} novalidate>
				<h3 id="upload-heading">画像・動画のアップロード先</h3>
				<p class="muted small">投稿に添付する画像・動画（圧縮後）と、絵文字メーカーで作った絵文字をアップロードするサーバーです。この端末のみの設定です。</p>
				<fieldset class="protocol">
					<legend>方式</legend>
					<label class="radio"
						><input type="radio" name="upload-protocol" value="nip96" bind:group={uploadProtocol} /> NIP-96</label
					>
					<label class="radio"
						><input type="radio" name="upload-protocol" value="blossom" bind:group={uploadProtocol} /> Blossom</label
					>
				</fieldset>
				<label for="upload-url" class="field-label"
					>{uploadProtocol === 'nip96' ? 'アップロードの API の URL' : 'Blossom サーバーの URL'}</label
				>
				<input
					bind:this={uploadInput}
					id="upload-url"
					name="upload-url"
					type="url"
					inputmode="url"
					autocomplete="off"
					autocorrect="off"
					autocapitalize="none"
					spellcheck="false"
					enterkeyhint="done"
					list={uploadProtocol === 'nip96' ? 'nip96-presets' : undefined}
					placeholder={uploadProtocol === 'nip96' ? NIP96_PRESETS[0].url : 'https://blossom.example.com'}
					aria-invalid={uploadInvalid ? 'true' : undefined}
					aria-describedby="upload-url-help"
					bind:value={uploadUrl}
					oninput={() => (uploadInvalid = false)}
				/>
				<datalist id="nip96-presets">
					{#each NIP96_PRESETS as p (p.url)}<option value={p.url}>{p.label}</option>{/each}
				</datalist>
				<p id="upload-url-help" class="small" class:error={uploadInvalid} class:muted={!uploadInvalid} aria-live="polite">
					{#if uploadInvalid}https:// で始まる URL を入力してください。{:else if uploadProtocol === 'nip96'}URL を入力するか、入力欄の候補から選択できます（{NIP96_PRESETS.map((p) => p.label).join('・')}）。{:else}Blossom（BUD-02）サーバーの URL を入力してください（例：https://blossom.primal.net）。{/if}
				</p>
				<div class="row">
					<button type="submit">保存</button>
				</div>
				<p class="muted small">現在の設定：{settings.uploadServer.protocol === 'nip96' ? 'NIP-96' : 'Blossom'}　{settings.uploadServer.url}</p>
			</form>
		</details>

		<details
			class="disclosure section"
			open={openSections.has('mute')}
			ontoggle={(e) => setSectionOpen('mute', e.currentTarget.open)}
		>
			<summary>ミュート</summary>
			{#if !auth.pubkey}
				<p class="muted">ログインすると使えます。</p>
			{:else}
				<p class="muted small">
					ミュートの一覧です（NIP-51 kind:10000）。このアプリで追加したものは、暗号化（NIP-44）して非公開で保存します。
				</p>
				{#if muteState.privateError}
					<p class="error small">
						非公開の項目を読み込めませんでした：{muteState.privateError}。読み込めるまでは、ミュートの変更を保存しません。
					</p>
				{/if}
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-users')}
					ontoggle={(e) => setSectionOpen('mute-users', e.currentTarget.open)}
				>
					<summary>ユーザー<span class="count">（{mutedUserList.length}）</span></summary>
					<ul class="list">
						{#each mutedUserList as pk (pk)}
							<li>
								<Avatar pubkey={pk} size={24} link />
								<span class="name"><UserName pubkey={pk} full /></span>
								<span class="badge">{isPrivateMute('p', pk) ? '非公開' : '公開'}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteUser(pk)}>解除</button>
							</li>
						{:else}
							<li class="muted">ミュートしているユーザーはいません</li>
						{/each}
					</ul>
				</details>
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-threads')}
					ontoggle={(e) => setSectionOpen('mute-threads', e.currentTarget.open)}
				>
					<summary>スレッド<span class="count">（{mutedThreadList.length}）</span></summary>
					<ul class="list">
						{#each mutedThreadList as id (id)}
							<li>
								<button type="button" class="link name" onclick={() => openView({ type: 'thread', id })}
									>{threadPreview(id)}</button
								>
								<span class="badge">{isPrivateMute('e', id) ? '非公開' : '公開'}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteThread(id)}>解除</button>
							</li>
						{:else}
							<li class="muted">ミュートしているスレッドはありません</li>
						{/each}
					</ul>
				</details>
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-hashtags')}
					ontoggle={(e) => setSectionOpen('mute-hashtags', e.currentTarget.open)}
				>
					<summary>ハッシュタグ<span class="count">（{mutedHashtagList.length}）</span></summary>
					<ul class="list">
						{#each mutedHashtagList as tag (tag)}
							<li>
								<span class="name">#{tag}</span>
								<span class="badge">{isPrivateMute('t', tag) ? '非公開' : '公開'}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteHashtag(tag)}>解除</button>
							</li>
						{:else}
							<li class="muted">ミュートしているハッシュタグはありません</li>
						{/each}
					</ul>
					<form class="row" onsubmit={addMutedHashtag}>
						<input type="text" bind:value={hashtagInput} placeholder="#なしで入力" aria-label="ミュートするハッシュタグ" autocapitalize="off" />
						<button type="submit" disabled={muteState.busy || !hashtagInput.trim()}>追加</button>
					</form>
				</details>
				<details
					class="disclosure mute-cat"
					open={openSections.has('mute-words')}
					ontoggle={(e) => setSectionOpen('mute-words', e.currentTarget.open)}
				>
					<summary>単語<span class="count">（{mutedWordList.length}）</span></summary>
					<ul class="list">
						{#each mutedWordList as word (word)}
							<li>
								<span class="name">{word}</span>
								<span class="badge">{isPrivateMute('word', word) ? '非公開' : '公開'}</span>
								<button type="button" disabled={muteState.busy} onclick={() => unmuteWord(word)}>解除</button>
							</li>
						{:else}
							<li class="muted">ミュートしている単語はありません</li>
						{/each}
					</ul>
					<form class="row" onsubmit={addMutedWord}>
						<input type="text" bind:value={wordInput} placeholder="単語を入力" aria-label="ミュートする単語" autocapitalize="off" />
						<button type="submit" disabled={muteState.busy || !wordInput.trim()}>追加</button>
					</form>
					<p class="muted small">本文とカスタム絵文字（ショートコード・画像の URL）に含まれていれば隠します。リアクションにも効きます。</p>
				</details>
				{#if muteState.otherCount > 0}
					<p class="muted small">
						ほかのクライアントで登録した項目のうち {muteState.otherCount} 件は、このアプリでは使いません。保存しても消えずに残ります。
					</p>
				{/if}
			{/if}
		</details>

		<details
			class="disclosure section"
			open={openSections.has('channels')}
			ontoggle={(e) => setSectionOpen('channels', e.currentTarget.open)}
		>
			<summary>ピン留めチャンネル</summary>
			{#if !auth.pubkey}
				<p class="muted">ログインすると使えます。</p>
			{:else}
				<p class="muted">ピン留めしたチャンネルは、1つにつき1つのタブとして表示します。この設定はアプリ専用データ（NIP-78 kind:30078）として保存され、端末間で同期されます。</p>
				<ul class="list">
					{#each session.pinnedChannels as p, i (p.id)}
						<li>
							<span class="name">{channels.get(p.id)?.name ?? p.id.slice(0, 12) + '…'}</span>
							<button type="button" disabled={busy || i === 0} aria-label="上へ" onclick={() => move(p.id, -1)}><Icon name="arrow-up" size={16} /></button>
							<button
								type="button"
								disabled={busy || i === session.pinnedChannels.length - 1}
								aria-label="下へ"
								onclick={() => move(p.id, 1)}><Icon name="arrow-down" size={16} /></button
							>
							<button type="button" disabled={busy} onclick={() => unpin(p.id)}>解除</button>
						</li>
					{:else}
						<li class="muted">ピン留めしたチャンネルはまだありません</li>
					{/each}
				</ul>

				{#if candidates.length > 0}
					<h3>参加中のチャンネル（kind:10005）から追加</h3>
					<ul class="list">
							{#each candidates as id (id)}
								<li>
									<span class="name">{channels.get(id)?.name ?? id.slice(0, 12) + '…'}</span>
									<button type="button" disabled={busy} onclick={() => pin(id, channels.get(id)?.relays ?? [])}>ピン留め</button>
								</li>
							{/each}
						</ul>
					{/if}

					<form class="row" onsubmit={addFromInput}>
						<input
							type="text"
							bind:value={channelInput}
							placeholder="チャンネルの nevent / note / ID"
							aria-label="チャンネルの nevent / note / ID"
						/>
						<button type="submit" disabled={busy}>追加</button>
					</form>
					<p class="muted small">このアプリが扱うのは NIP-28 のチャンネルです。NIP-28 の仕様には「NIP-29 を推奨」という注記があります。</p>
				{/if}
			</details>

			<details
				class="disclosure section"
				bind:this={relaysSection}
				open={openSections.has('relays')}
				ontoggle={(e) => setSectionOpen('relays', e.currentTarget.open)}
			>
				<summary>リレー</summary>
				{#if auth.pubkey && session.ready}
					<h3>リレーリスト（NIP-65 kind:10002）</h3>
					<p class="muted small">
						{session.relaysFromList
							? '保存済みのリレーリストを使用しています。'
							: 'リレーリスト（kind:10002）が見つからないため、代替リレーを使用しています。保存すると新しく作成されます。'}
					</p>
					<ul class="list relay-list">
						{#each relayDraft as r, i (r.url)}
							<li>
								<span class="url">{r.url}</span>
								<span class="modes">
									<label><input type="checkbox" bind:checked={r.read} onchange={() => (relaysEdited = true)} /> 読み込み</label>
									<label><input type="checkbox" bind:checked={r.write} onchange={() => (relaysEdited = true)} /> 書き込み</label>
									<button type="button" disabled={savingRelays} onclick={() => removeRelay(i)}>削除</button>
								</span>
							</li>
						{:else}
							<li class="muted">リレーがありません</li>
						{/each}
					</ul>
					<form class="row" onsubmit={addRelay}>
						<input type="text" bind:value={relayInput} placeholder="wss://…" aria-label="追加するリレーの URL" inputmode="url" autocapitalize="off" />
						<button type="submit" disabled={savingRelays || !relayInput.trim()}>追加</button>
					</form>
					<div class="row">
						<button
							type="button"
							class="primary"
							disabled={savingRelays || !relaysEdited || draftRead === 0 || draftWrite === 0}
							onclick={saveRelayList}>{savingRelays ? '保存中…' : 'リレーリストを保存'}</button
						>
						<button type="button" class="ghost" disabled={savingRelays || !relaysEdited} onclick={revertRelays}>元に戻す</button>
					</div>
					<p class="muted small">
						読み込み {draftRead} 件・書き込み {draftWrite} 件。{#if draftRead === 0 || draftWrite === 0}読み込み・書き込みのリレーがそれぞれ1つ以上必要です。{/if}{#if draftRead > 4 || draftWrite > 4}NIP-65 では、それぞれ2〜4個に抑えるよう勧めています。{/if}保存の前に最新のリレーリストを取り直して、リレーの部分だけを書き換えます。保存すると、プロフィール・フォロー・リレーリストを新しい書き込みリレーにも送信します。
					</p>
					<h3>その他のリレー（この端末のみ）</h3>
				{/if}
				<form class="relays" onsubmit={saveRelays}>
					<label>
						検索に使うリレー（NIP-50。1行に1つ）
						<textarea rows="3" bind:value={searchText}></textarea>
					</label>
					<label>
						リレーリスト（kind:10002）が見つからないときに使うリレー
						<textarea rows="3" bind:value={fallbackText}></textarea>
					</label>
					<label>
						プロフィール・フォロー・リレーリストを検索するリレー
						<textarea rows="2" bind:value={indexText}></textarea>
					</label>
					<div class="row">
						<button type="submit">保存</button>
						<button type="button" class="ghost" onclick={resetRelays}>初期値に戻す</button>
					</div>
					<p class="muted small">「リレーリスト（kind:10002）が見つからないときに使うリレー」の変更は次回ログイン時から反映されます。</p>
				</form>
			</details>

			<details
				class="disclosure section"
				open={openSections.has('account')}
				ontoggle={(e) => setSectionOpen('account', e.currentTarget.open)}
			>
				<summary>アカウント</summary>
				{#if auth.pubkey}
					<p class="npub">{npubOf(auth.pubkey)}</p>
					<p class="muted small">ログイン方法：{auth.method || '不明'}（nostr-login）</p>
					<button type="button" onclick={logout}>ログアウト</button>
				{:else}
					<button type="button" onclick={login}>ログイン</button>
				{/if}
			</details>

			<p class="version">
				v.{__APP_VERSION__}{#if __APP_COMMIT__}（<a
						href="https://github.com/naczuki/okra/commit/{__APP_COMMIT__}"
						target="_blank"
						rel="noopener noreferrer"
						aria-label="コミット {__APP_COMMIT__} を GitHub で見る">{__APP_COMMIT__}</a
					>）{/if}
			</p>
		</div>
	</ViewFrame>

	<style>
		.settings {
			padding: 0 1rem 4rem;
			max-width: 100%;
			overflow-wrap: anywhere;
		}
		.settings :global(*) {
			min-width: 0;
			max-width: 100%;
		}
		.section {
			border-bottom: 1px solid var(--border);
		}
		.section[open] {
			padding-bottom: 1rem;
		}
		.section > summary {
			padding: 0.9rem 0;
			min-height: 44px;
			font-weight: 700;
		}
		.section[open] > summary {
			padding-bottom: 0.5rem;
		}
		/* ミュートのカテゴリ（ユーザー・スレッドなど）。開いた状態はほかの項目と同じくこの端末に覚えておく */
		.mute-cat > summary {
			min-height: 40px;
			font-size: 0.9rem;
			font-weight: 700;
		}
		.mute-cat > summary .count {
			color: var(--muted);
			font-weight: 400;
		}
		.mute-cat > .list {
			margin: 0.1rem 0 0.6rem 1.3rem;
		}
		h3 {
			margin: 0.8rem 0 0.4rem;
			font-size: 0.9rem;
		}
		.check {
			display: flex;
			gap: 0.6rem;
			align-items: flex-start;
			margin: 0.5rem 0;
		}
		.upload {
			margin-top: 0.8rem;
		}
		.protocol {
			border: none;
			margin: 0.4rem 0;
			padding: 0;
			display: flex;
			flex-wrap: wrap;
			gap: 0.25rem 1.2rem;
		}
		.protocol legend {
			padding: 0;
			margin-bottom: 0.2rem;
			font-size: 0.85rem;
		}
		.radio {
			display: inline-flex;
			align-items: center;
			gap: 0.35rem;
			min-height: 44px;
		}
		.radio input {
			width: 1.1rem;
			height: 1.1rem;
			accent-color: var(--accent);
		}
		.field-label {
			display: block;
			font-size: 0.85rem;
			margin: 0.3rem 0 0.25rem;
		}
		.upload input[aria-invalid='true'] {
			border-color: var(--danger);
		}
		.check input {
			/* 説明が長い項目でもチェックボックスが縮まないように */
			flex: none;
			margin-top: 0.3rem;
			width: 1.1rem;
			height: 1.1rem;
			accent-color: var(--accent);
		}
		.check small {
			display: block;
			color: var(--muted);
			font-size: 0.8rem;
		}
		.muted {
			color: var(--muted);
		}
		.small {
			font-size: 0.8rem;
			overflow-wrap: anywhere;
		}
		.list {
			list-style: none;
			margin: 0.5rem 0;
			padding: 0;
			display: grid;
			gap: 0.35rem;
		}
		.list li {
			display: flex;
			align-items: center;
			gap: 0.35rem;
		}
		.name {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.row {
			display: flex;
			flex-wrap: wrap;
			gap: 0.5rem;
			margin-top: 0.5rem;
		}
		.row input {
			flex: 1;
			min-width: 0;
		}
		input[type='text'],
		input[type='url'],
		textarea {
			font: inherit;
			font-size: 0.9rem;
			padding: 0.4rem 0.6rem;
			border-radius: 8px;
			border: 1px solid var(--border-strong);
			background: var(--surface);
			color: var(--text);
			width: 100%;
			box-sizing: border-box;
		}
		textarea {
			font-family: ui-monospace, monospace;
			resize: vertical;
		}
		.relays {
			display: grid;
			gap: 0.6rem;
		}
		.relays label {
			display: grid;
			gap: 0.2rem;
			font-size: 0.85rem;
		}
		button {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 0.25rem;
			font: inherit;
			padding: 0.35rem 0.8rem;
			border-radius: 8px;
			border: 1px solid var(--border-strong);
			background: var(--surface);
			color: var(--text);
			cursor: pointer;
			min-height: 36px;
		}
		button:disabled {
			opacity: 0.45;
			cursor: default;
		}
		.ghost {
			border-color: transparent;
		}
		.primary {
			background: var(--accent);
			border-color: var(--accent);
			color: var(--on-accent);
			font-weight: 600;
		}
		.check.sub {
			margin-left: 1.7rem;
		}
		.tabs .check {
			margin: 0;
			align-items: center;
		}
		.tabs .check input {
			margin-top: 0;
		}
		.relay-list li {
			display: grid;
			gap: 0.2rem;
			padding: 0.4rem 0;
			border-bottom: 1px solid var(--border);
		}
		.relay-list .url {
			font-family: ui-monospace, monospace;
			font-size: 0.85rem;
			overflow-wrap: anywhere;
		}
		.relay-list .modes {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.75rem;
			font-size: 0.85rem;
		}
		.relay-list .modes label {
			display: inline-flex;
			align-items: center;
			gap: 0.25rem;
		}
		.relay-list .modes button {
			margin-left: auto;
			min-height: 32px;
			padding: 0.2rem 0.7rem;
		}
		.default-reaction {
			align-items: center;
		}
		.default-reaction .current {
			font-size: 1.4rem;
			margin-left: auto;
		}
		.default-reaction .current :global(.custom-emoji) {
			height: 1.6rem;
		}
		.error {
			color: var(--danger);
		}
		.badge {
			flex: none;
			font-size: 0.75rem;
			padding: 0.05rem 0.5rem;
			border-radius: 999px;
			border: 1px solid var(--border);
			color: var(--muted);
		}
		.link {
			all: unset;
			cursor: pointer;
			font-size: 0.9rem;
		}
		.link:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.link:hover {
			text-decoration: underline;
		}
		/* 一番下のバージョン。目立たないよう説明文と同じ薄い色・小さめ */
		.version {
			margin: 1.5rem 0 0;
			color: var(--muted);
			font-size: var(--fs-xs);
			font-variant-numeric: tabular-nums;
		}
		.version a {
			color: inherit;
			font-family: ui-monospace, monospace;
			text-underline-offset: 2px;
		}
		.version a:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.npub {
			font-family: ui-monospace, monospace;
			font-size: 0.8rem;
			overflow-wrap: anywhere;
		}
	</style>
