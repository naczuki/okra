<script lang="ts">
	// nokakoi の曲（sfx-song）・効果音パック（sfx-pack）のカード（12-09 A案：1行のカード・nokakoi へのリンクは付けない）。
	// 曲は ▶ で再生・■ で停止。パックは音ごとの試聴ボタン。押すまで鳴らさない。鳴るのは同時に1つ。
	// 取り下げ（中身が空）・読めないものは生の JSON を出さず、押せないカードにする
	import { onMount } from 'svelte';
	import type { NostrEvent } from '../nostr/types';
	import { dTag } from '../nostr/tags';
	import { formatSfxDuration, parsePack, parseSong, sfxTypeOfEvent, type SfxStep } from '../nostr/sfx';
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
	const slug = $derived(dTag(event).replace(/^sfx-(song|pack)\//, ''));
	const title = $derived(parsed?.ok ? parsed.value.title : slug);
	const kindLabel = $derived(
		(type === 'song' ? t.embed.kindSfxSong : t.embed.kindSfxPack) +
			(settings.expertMode ? t.embed.sfxExpert(type === 'song' ? 'sfx-song' : 'sfx-pack') : '')
	);

	// 鳴らす部分は別のファイル。カードが出たら読み始め、押したときにはそろっているようにする
	// （読み込みを待ってから鳴らすと、ブラウザによってはボタンを押した扱いにならず音が出ない）
	let player: Player | undefined;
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
		if (!song?.ok) return;
		const p = player ?? (await loadPlayer());
		if (playing) {
			p.stopSfx();
			return;
		}
		mine = true;
		playing = true;
		position = 0;
		p.playSong(
			song.value,
			(s) => (position = s),
			() => {
				playing = false;
				mine = false;
			}
		);
	}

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
			{#if song?.ok}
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
				<button type="button" class="play" disabled aria-label={t.embed.sfxUnplayableLabel(title)}>
					<Icon name="play" size={20} fill />
				</button>
			{/if}
		{/if}
		<span class="main">
			<span class="kind"><Icon name="music" size="1.1em" /> {kindLabel}</span>
			<span class="title">{title}</span>
			<span class="meta">
				{#if !parsed?.ok}
					{parsed?.reason === 'withdrawn' ? t.embed.sfxWithdrawn : t.embed.sfxInvalid}
				{:else if song?.ok}
					{t.embed.sfxSongMeta(
						Math.round(song.value.bpm),
						playing
							? `${formatSfxDuration(position)} / ${formatSfxDuration(song.value.seconds)}`
							: formatSfxDuration(song.value.seconds),
						song.value.tracks.length,
						song.value.loop
					)}
				{:else if pack?.ok}
					{t.embed.sfxPackMeta(pack.value.sounds.length)}
				{/if}
			</span>
			<span class="by">
				<Avatar pubkey={event.pubkey} seenIn={event.id} size={18} link />
				<UserName pubkey={event.pubkey} seenIn={event.id} />
			</span>
		</span>
	</div>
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
		border-radius: 10px;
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
	.meta {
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
