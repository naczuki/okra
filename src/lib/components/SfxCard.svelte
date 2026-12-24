<script lang="ts">
	// nokakoi の曲（sfx-song）・効果音パック（sfx-pack）のカード（12-09 A案：1行のカード・nokakoi へのリンクは付けない）。
	// 曲は ▶ で再生・■ で停止。パックは音ごとの試聴ボタン。押すまで鳴らさない。鳴るのは同時に1つ。
	// 取り下げ（中身が空）・読めないものは生の JSON を出さず、押せないカードにする。
	// フォーク（JP-04）は原曲までたどって重ねて鳴らし、「〜『原曲』から」の行と「全部・原曲・追加トラック」の切り替えを出す（12-18 D案）。
	// 歌詞（JP-08）は再生しているあいだだけ、いまの行をカードの下に出す（12-18 案1）
	import { onMount } from 'svelte';
	import type { NostrEvent } from '../nostr/types';
	import { dTag } from '../nostr/tags';
	import { eventCache, missingEvents, requestEvent } from '../nostr/cache.svelte';
	import { isDeleted } from '../nostr/deletions.svelte';
	import {
		formatSfxDuration,
		lyricAt,
		mergeForkSongs,
		parsePack,
		parseSong,
		resolveSfxFork,
		sfxForkTags,
		sfxTypeOfEvent,
		type SfxSong,
		type SfxStep
	} from '../nostr/sfx';
	import { settings } from '../stores/settings.svelte';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	type Player = typeof import('../media/sfxPlayer');

	const type = $derived(sfxTypeOfEvent(event) ?? 'song');
	const song = $derived(type === 'song' ? parseSong(event) : undefined);
	const pack = $derived(type === 'pack' ? parsePack(event) : undefined);
	const parsed = $derived(song ?? pack);

	// ---- フォーク ----
	const isFork = $derived(type === 'song' && !!sfxForkTags(event));
	/** 上の段の曲。まだ取りに行っていなければ undefined、見つからない・削除されたなら null */
	function lookup(id: string): NostrEvent | null | undefined {
		const e = eventCache.get(id);
		if (e) return isDeleted(e) ? null : e;
		return missingEvents.has(id) ? null : undefined;
	}
	const fork = $derived(isFork && song?.ok ? resolveSfxFork(event, lookup) : undefined);
	$effect(() => {
		if (fork?.status === 'pending') requestEvent(fork.need.id, fork.need.relays, fork.need.author);
	});
	const chain = $derived(fork?.status === 'ok' ? fork.chain : undefined);
	/** 鳴らす曲。フォークは重ねたもの。検証できないフォークは自分のトラックだけ（JP-04） */
	const playable = $derived.by((): SfxSong | undefined => {
		if (!song?.ok) return undefined;
		const s = chain ? mergeForkSongs(chain) : song.value;
		return s.tracks.length > 0 ? s : undefined;
	});
	const forkPending = $derived(fork?.status === 'pending');
	const forkBroken = $derived(fork?.status === 'broken');

	type Range = 'all' | 'root' | 'added';
	let range = $state<Range>('all');
	/** 原曲の段・開いた曲の段のトラックが、重ねた曲の何本目から何本か（合計 8 本までに入った分だけ） */
	const layers = $derived.by(() => {
		if (!chain || !playable) return undefined;
		const n = playable.tracks.length;
		const lastStart = chain.slice(0, -1).reduce((sum, c) => sum + c.song.tracks.length, 0);
		return {
			root: [0, Math.min(chain[0].song.tracks.length, n)] as const,
			added: [Math.min(lastStart, n), Math.min(lastStart + chain[chain.length - 1].song.tracks.length, n)] as const
		};
	});
	const mask = $derived.by(() => {
		if (!layers || !playable || range === 'all') return undefined;
		const [from, to] = layers[range];
		return playable.tracks.map((_, i) => i >= from && i < to);
	});
	const ranges = $derived(
		layers
			? ([
					['all', t.embed.sfxRangeAll, true],
					['root', t.embed.sfxRangeRoot, layers.root[1] > layers.root[0]],
					['added', t.embed.sfxRangeAdded, layers.added[1] > layers.added[0]]
				] as const)
			: []
	);
	const slug = $derived(dTag(event).replace(/^sfx-(song|pack)\//, ''));
	const title = $derived(parsed?.ok ? parsed.value.title : slug);
	const kindLabel = $derived(
		(type === 'song' ? t.embed.kindSfxSong : t.embed.kindSfxPack) +
			(settings.expertMode ? t.embed.sfxExpert(type === 'song' ? 'sfx-song' : 'sfx-pack') : '')
	);

	// 鳴らす部分は別のファイル。カードが出たら読み始め、押したときにはそろっているようにする
	// （読み込みを待ってから鳴らすと、ブラウザによってはボタンを押した扱いにならず音が出ない）
	let player: Player | undefined;
	let control: ReturnType<Player['playSong']> | undefined;
	let loading: Promise<Player> | undefined;
	function loadPlayer() {
		loading ??= import('../media/sfxPlayer').then((m) => (player = m));
		return loading;
	}

	let playing = $state(false);
	/** 試聴中の音の名前 */
	let auditioning = $state<string | undefined>(undefined);
	let position = $state(0);
	let mine = false;

	onMount(() => {
		void loadPlayer();
		// カードが画面から消えたら止める
		return () => {
			if (mine) player?.stopSfx();
		};
	});

	async function toggleSong(e: MouseEvent) {
		e.stopPropagation();
		if (!playable) return;
		const p = player ?? (await loadPlayer());
		if (playing) {
			p.stopSfx();
			return;
		}
		mine = true;
		playing = true;
		position = 0;
		control = p.playSong(
			playable,
			(s) => (position = s),
			() => {
				playing = false;
				mine = false;
				control = undefined;
			},
			mask
		);
	}

	// 鳴っている途中で範囲を変えたら、その場で鳴らすトラックを切り替える（位置はそのまま）
	$effect(() => {
		const m = mask;
		control?.setMask(m ?? []);
	});

	/** いま出す歌詞の行（再生中だけ） */
	const lyric = $derived(playing && playable?.lyrics ? lyricAt(playable.lyrics, (position * playable.bpm) / 60) : undefined);

	async function audition(e: MouseEvent, name: string, steps: SfxStep[]) {
		e.stopPropagation();
		if (!pack?.ok) return;
		const p = player ?? (await loadPlayer());
		mine = true;
		auditioning = name;
		p.playPackSound(pack.value, steps, () => {
			if (auditioning === name) auditioning = undefined;
			mine = false;
		});
	}

	const soundName = (name: string) => t.embed.sfxSoundNames[name] ?? name;
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (カードの中を押しても投稿を開かない) -->
<div class="embed" class:off={!parsed?.ok} onclick={(e) => e.stopPropagation()}>
	<div class="row">
		{#if type === 'song'}
			{#if playable}
				<button
					type="button"
					class="play"
					aria-pressed={playing}
					aria-label={playing ? t.embed.sfxStopLabel(title) : t.embed.sfxPlayLabel(title)}
					title={playing ? t.embed.sfxStop : t.embed.sfxPlay}
					onclick={toggleSong}
				>
					<Icon name={playing ? 'stop' : 'play'} size={20} fill />
				</button>
			{:else}
				<button
					type="button"
					class="play"
					disabled
					aria-label={forkPending ? t.embed.sfxForkLoadingLabel(title) : t.embed.sfxUnplayableLabel(title)}
				>
					<Icon name="play" size={20} fill />
				</button>
			{/if}
		{/if}
		<span class="main">
			<span class="kind"
				><Icon name="music" size="1.1em" /> {kindLabel}{#if isFork}{t.embed.sfxForkMeta}{/if}{#if playable?.lyrics}{t.embed.sfxLyricsMeta}{/if}</span
			>
			<span class="title">{title}</span>
			<span class="by">
				<Avatar pubkey={event.pubkey} seenIn={event.id} size={18} link />
				<UserName pubkey={event.pubkey} seenIn={event.id} />
			</span>
		</span>
	</div>
	<p class="meta">
		{#if !parsed?.ok}
			{parsed?.reason === 'withdrawn' ? t.embed.sfxWithdrawn : t.embed.sfxInvalid}
		{:else if song?.ok}
			{#if forkPending}
				{t.common.loading}
			{:else if playable}
				{t.embed.sfxSongMeta(
					Math.round(playable.bpm),
					playing
						? `${formatSfxDuration(position)} / ${formatSfxDuration(playable.seconds)}`
						: formatSfxDuration(playable.seconds),
					playable.tracks.length,
					playable.loop
				)}
			{:else}
				{t.embed.sfxInvalid}
			{/if}
		{:else if pack?.ok}
			{t.embed.sfxPackMeta(pack.value.sounds.length)}
		{/if}
	</p>
	{#if playable?.lyricsBy && playable.lyricsBy !== event.pubkey}
		<span class="by">
			{t.embed.sfxLyricsBy}
			<Avatar pubkey={playable.lyricsBy} size={18} link />
			<UserName pubkey={playable.lyricsBy} />
		</span>
	{/if}
	{#if forkBroken && song?.ok}
		<p class="warn"><Icon name="info" size="1.1em" /><span>{playable ? t.embed.sfxForkBroken : t.embed.sfxForkBrokenSilent}</span></p>
	{/if}
	{#if playing && playable?.lyrics}
		<!-- 歌詞の行が変わるたびに読み上げると曲と重なるので、読み上げの対象にしない（カードの「歌詞つき」で伝える） -->
		<p class="lyric" aria-hidden="true">{lyric || '\u00a0'}</p>
	{/if}
	{#if chain}
		<!-- フォークのこと（原曲・鳴らす範囲）はカードの下の帯にまとめる（12-18 C案） -->
		<div class="band">
			<!-- 原曲：「〈原曲を作った人〉『原曲の題』から」 -->
			<p class="origin">
				<Icon name="layers" size="1.1em" />
				<Avatar pubkey={chain[0].event.pubkey} seenIn={chain[0].event.id} size={18} link />
				<UserName pubkey={chain[0].event.pubkey} seenIn={chain[0].event.id} />
				<span class="from">{t.embed.sfxForkFrom(chain[0].song.title)}</span>
			</p>
			{#if ranges.length > 0}
				<fieldset class="ranges">
					<!-- 見出しは読み上げだけ（切り替えの3つで見て分かる） -->
					<legend class="sr-only">{t.embed.sfxRangeLegend}</legend>
					{#each ranges as [value, label, enabled] (value)}
						<label class:disabled={!enabled}>
							<input type="radio" name="sfx-range-{event.id}" {value} bind:group={range} disabled={!enabled} />{label}
						</label>
					{/each}
				</fieldset>
			{/if}
		</div>
	{/if}
	{#if pack?.ok}
		<div class="chips" role="group" aria-label={t.embed.sfxAuditionGroup(title)}>
			{#each pack.value.sounds as [name, steps] (name)}
				<button
					type="button"
					class="chip"
					class:on={auditioning === name}
					aria-label={t.embed.sfxAuditionLabel(soundName(name))}
					onclick={(e) => audition(e, name, steps)}
				>
					<Icon name="play" size="0.8em" fill />{soundName(name)}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.embed {
		display: block;
		margin: 0.4rem 0;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--media-radius);
		background: var(--surface-2);
		color: var(--text);
		white-space: normal;
		font-size: 0.92em;
		cursor: auto;
	}
	.row {
		display: flex;
		gap: 0.65rem;
		align-items: center;
	}
	.play {
		flex: none;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 1px solid var(--accent);
		border-radius: 50%;
		background: var(--surface);
		color: var(--accent);
		cursor: pointer;
	}
	.play:hover {
		background: var(--accent-soft);
	}
	/* 鳴っているときは塗りつぶし＋■（形でも分かる） */
	.play[aria-pressed='true'] {
		background: var(--accent);
		color: var(--surface);
	}
	.play:disabled {
		border-color: var(--border-strong);
		background: transparent;
		color: var(--muted);
		cursor: not-allowed;
	}
	.play:focus-visible,
	.chip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.kind {
		font-size: 0.78em;
		color: var(--muted);
	}
	.title {
		font-weight: 700;
		font-size: 1.05em;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.off .title {
		color: var(--muted);
	}
	/* BPM などはカードの幅いっぱいの行に（▶ の横の細い列に詰めない） */
	.meta {
		margin: 0.35rem 0 0;
		line-height: 1.5;
		color: var(--muted);
		font-size: 0.85em;
		font-variant-numeric: tabular-nums;
	}
	.by {
		display: flex;
		align-items: center;
		gap: 0.3em;
		min-width: 0;
		color: var(--muted);
		font-size: 0.85em;
	}
	/* 歌詞の行はカードの幅いっぱい */
	.embed > .by {
		margin-top: 0.2rem;
		line-height: 1.6;
	}
	/* 下の帯：カードの端まで広げ、上の線と背景で曲そのものの情報と分ける */
	.band {
		margin: 0.5rem -0.65rem -0.5rem;
		padding: 0.45rem 0.65rem 0.55rem;
		border-top: 1px solid var(--border);
		border-radius: 0 0 var(--media-radius) var(--media-radius);
		background: var(--surface);
	}
	/* 名前のあとに題を続けて流し込む。題はまとまりで次の行へ送り、題の途中で切れないように */
	.origin {
		margin: 0 0 0.4rem;
		color: var(--muted);
		font-size: 0.85em;
		line-height: 1.6;
	}
	.origin > :global(*) {
		vertical-align: middle;
	}
	.from {
		display: inline-block;
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	/* 鳴らす範囲：帯の幅いっぱいに3等分のつながったバー。選んだものは塗り＋太字（色だけにしない） */
	.ranges {
		display: flex;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		overflow: hidden;
		font-size: 0.82em;
	}
	.ranges label {
		position: relative;
		flex: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 30px;
		padding: 0 0.5em;
		background: var(--surface);
		cursor: pointer;
		white-space: nowrap;
	}
	.ranges label + label {
		border-left: 1px solid var(--border-strong);
	}
	/* 丸は見せず、ラベル全体を押せるようにする（キーボード・読み上げはふつうのラジオボタンのまま） */
	.ranges input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
		margin: 0;
	}
	.ranges label:has(:checked) {
		background: var(--accent);
		color: var(--surface);
		font-weight: 700;
	}
	.ranges label:has(:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -4px;
	}
	.ranges label:has(:checked:focus-visible) {
		outline-color: var(--surface);
	}
	/* 選べないもの（歌詞だけのフォークの「追加トラック」など）は打ち消し線と薄い字 */
	.ranges label.disabled {
		color: var(--muted);
		text-decoration: line-through;
		cursor: not-allowed;
	}
	.lyric {
		margin: 0.45rem 0 0;
		padding: 0.4rem 0.6rem;
		border-radius: var(--r-s);
		background: var(--surface);
		font-weight: 700;
		font-size: 1.05em;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-top: 0.45rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		min-height: 36px;
		padding: 0 0.7em;
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 0.85em;
		cursor: pointer;
	}
	.chip:hover {
		border-color: var(--accent);
	}
	.chip.on {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
</style>
