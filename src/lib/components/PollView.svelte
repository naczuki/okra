<script lang="ts">
	/**
	 * 投票（NIP-88 kind:1068）の選択肢・回答・結果。
	 * 選んでから「投票する」で送る。結果は、投票した後・締め切った後と、「〇〇ユーザーが投票」を押したときに出す。
	 * 結果の選択肢を押すと、それを選んだユーザーの一覧を開く
	 */
	import { untrack } from 'svelte';
	import { parsePoll, pollEnded, remainingText, responseChoices, tallyPoll } from '../nostr/poll';
	import { loadPollVotes, pollVotes, sendPollResponse, showPoll } from '../nostr/polls.svelte';
	import { emojiSetsOf, emojiTags } from '../nostr/tags';
	import type { NostrEvent } from '../nostr/types';
	import { auth } from '../stores/auth.svelte';
	import { getCovered } from '../stores/covered.svelte';
	import { getTopHost } from '../stores/toTop.svelte';
	import { absoluteTime, clock, errorText, fullTime, toast } from '../stores/ui.svelte';
	import Avatar from './Avatar.svelte';
	import EmojiText from './EmojiText.svelte';
	import UserName from './UserName.svelte';
	import { t } from '../i18n';

	let { event }: { event: NostrEvent } = $props();

	const uid = $props.id();
	const poll = $derived(parsePoll(event));
	const emojis = $derived(Object.fromEntries(emojiTags(event).map((e) => [e.shortcode, e.url])));
	const emojiSets = $derived(emojiSetsOf(event));

	// 画面に出ている間だけ、回答を取って新しい回答を待つ（少し手前から）。外れたらやめる（投票のリレーにつないだままにしない）
	let root = $state<HTMLElement>();
	const covered = getCovered();
	const host = getTopHost();
	$effect(() => {
		const el = root;
		const e = event;
		if (!el || covered()) return;
		if (typeof IntersectionObserver === 'undefined') return untrack(() => showPoll(e));
		let leave: (() => void) | undefined;
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.at(-1)?.isIntersecting) leave ??= untrack(() => showPoll(e));
				else {
					leave?.();
					leave = undefined;
				}
			},
			// 重ねた画面は中身だけがスクロールするので、root にその要素を渡す（渡さないと rootMargin が効かない）
			{ root: host?.scroller() ?? null, rootMargin: '600px 0px' }
		);
		io.observe(el);
		return () => {
			io.disconnect();
			leave?.();
		};
	});

	const votes = $derived(pollVotes.get(event.id));
	const tally = $derived(tallyPoll(event.id, poll, votes?.responses ?? []));
	const ended = $derived(pollEnded(poll, clock.now));
	const mine = $derived(auth.pubkey ? tally.responses.get(auth.pubkey) : undefined);
	const myChoices = $derived(mine ? responseChoices(poll, mine) : []);

	let selected = $state<string[]>([]);
	let revoting = $state(false);
	let peek = $state(false);
	let sending = $state(false);
	let openVoters = $state<string | null>(null);

	const canVote = $derived(!!auth.pubkey && !ended);
	const showResults = $derived(ended || (!!mine && !revoting) || peek || !auth.pubkey);
	const voting = $derived(canVote && !showResults);
	const top = $derived(Math.max(0, ...[...tally.voters.values()].map((v) => v.length)));
	const loading = $derived(!votes?.loaded);
	/** 投票する前に途中経過を見ている */
	const peekable = $derived(peek && canVote && !(mine && !revoting));

	function pick(id: string) {
		if (!voting || sending) return;
		if (poll.multiple) selected = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
		else selected = [id];
	}

	async function vote() {
		if (!voting || sending || selected.length === 0) return;
		sending = true;
		try {
			// 選んだ順ではなく、選択肢の並び順で送る
			const choices = poll.options.map((o) => o.id).filter((id) => selected.includes(id));
			await sendPollResponse(event, poll.multiple ? choices : choices.slice(0, 1));
			toast(t.poll.toastVoted);
			revoting = false;
			peek = false;
			selected = [];
		} catch (e) {
			toast(t.poll.toastVoteFailed(errorText(e)), true);
		} finally {
			sending = false;
		}
	}

	/** 投票する前に途中経過を見る（もう一度押すと選ぶ画面に戻る） */
	function togglePeek() {
		peek = !peek;
		openVoters = null;
		if (peek) void loadPollVotes(event, true);
	}

	function startRevote() {
		selected = [...myChoices];
		revoting = true;
		peek = false;
		openVoters = null;
	}

	function cancelRevote() {
		revoting = false;
		selected = [];
	}

	function pct(n: number): number {
		return tally.total > 0 ? Math.round((n * 100) / tally.total) : 0;
	}
</script>

<div class="poll" role="group" aria-label={t.poll.label} bind:this={root}>
	<p class="kind">{poll.multiple ? t.poll.multiple : t.poll.single}</p>
	{#if poll.options.length === 0}
		<p class="muted">{t.poll.noOptions}</p>
	{:else if showResults}
		<ul class="options">
			{#each poll.options as o (o.id)}
				{@const voters = tally.voters.get(o.id) ?? []}
				{@const p = pct(voters.length)}
				<li>
					<button
						type="button"
						class="opt result"
						class:mine={myChoices.includes(o.id)}
						class:top={voters.length > 0 && voters.length === top}
						aria-expanded={openVoters === o.id}
						aria-controls="{uid}-{o.id}"
						disabled={voters.length === 0}
						title={voters.length > 0 ? t.poll.seeVoters : undefined}
						onclick={() => (openVoters = openVoters === o.id ? null : o.id)}
					>
						<span class="bar" style:width="{p}%"></span>
						<span class="label"
							><EmojiText text={o.label} {emojis} sets={emojiSets} />{#if myChoices.includes(o.id)}<span
									class="check"
									aria-label={t.poll.mine}>✓</span
								>{/if}</span
						>
						<span class="num">{voters.length}<span class="pct">（{p}%）</span></span>
					</button>
					{#if openVoters === o.id}
						<ul class="voters" id="{uid}-{o.id}" aria-label={t.poll.votersOf(o.label)}>
							{#each voters as pk (pk)}
								<li>
									<Avatar pubkey={pk} size={20} link />
									<UserName pubkey={pk} />
									<time title={fullTime(tally.responses.get(pk)!.created_at)}
										>{absoluteTime(tally.responses.get(pk)!.created_at, clock.now)}</time
									>
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<ul class="options">
			{#each poll.options as o (o.id)}
				<li>
					<button
						type="button"
						class="opt"
						class:multi={poll.multiple}
						class:sel={selected.includes(o.id)}
						role={poll.multiple ? 'checkbox' : 'radio'}
						aria-checked={selected.includes(o.id)}
						disabled={sending}
						onclick={() => pick(o.id)}
					>
						<span class="mark" aria-hidden="true"></span>
						<span class="label"><EmojiText text={o.label} {emojis} sets={emojiSets} /></span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	<!-- 左にボタン、右に「〇〇ユーザーが投票」と残り時間。途中経過に切り替えても右の位置は動かない -->
	<div class="meta">
		{#if voting || peekable || (canVote && mine) || revoting}
			<span class="start">
				{#if voting}
					<button type="button" class="vote" disabled={selected.length === 0 || sending} onclick={vote}
						>{sending ? t.common.sending : t.poll.vote}</button
					>
				{:else if peekable}
					<button type="button" class="vote ghost" onclick={togglePeek}>{t.poll.backToVote}</button>
				{/if}
				{#if revoting}
					<button type="button" class="link" onclick={cancelRevote}>{t.poll.cancelRevote}</button>
				{:else if canVote && mine}
					<button type="button" class="link" onclick={startRevote}>{t.poll.revote}</button>
				{/if}
			</span>
		{/if}
		<span class="end">
			{#if voting || peekable}
				<!-- 投票する前は、押すと途中経過を出す（もう一度押すと戻る） -->
				<button type="button" class="link" aria-pressed={peek} onclick={togglePeek}
					>{loading && tally.total === 0 ? t.common.loading : t.poll.total(tally.total)}</button
				>
			{:else}
				<span>{loading && tally.total === 0 ? t.common.loading : t.poll.total(tally.total)}</span>
			{/if}
			{#if poll.endsAt !== undefined}
				<span aria-hidden="true">・</span>
				{#if ended}
					<span title={fullTime(poll.endsAt)}>{t.poll.closed(absoluteTime(poll.endsAt, clock.now))}</span>
				{:else}
					<span title={fullTime(poll.endsAt)}>{remainingText(poll.endsAt, clock.now)}</span>
				{/if}
			{/if}
		</span>
	</div>
</div>

<style>
	.poll {
		margin-top: 0.5rem;
	}
	.kind {
		margin: 0 0 0.35rem;
		font-size: var(--fs-xs);
		color: var(--muted);
	}
	.muted {
		color: var(--muted);
		font-size: var(--fs-s);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.options {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.opt {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: 2.5rem;
		padding: 0.45rem 0.7rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--media-radius);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		overflow: hidden;
	}
	.opt:not(.result):hover {
		border-color: var(--accent);
	}
	.opt.sel {
		border-color: var(--accent);
	}
	.opt:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.mark {
		width: 1.05rem;
		height: 1.05rem;
		flex: none;
		border: 2px solid var(--border-strong);
		border-radius: 50%;
	}
	.opt.multi .mark {
		border-radius: var(--media-radius);
	}
	.opt.sel .mark {
		border-color: var(--accent);
		background: radial-gradient(var(--accent) 45%, transparent 50%);
	}
	.opt.multi.sel .mark {
		background: var(--accent);
		box-shadow: inset 0 0 0 2px var(--surface);
	}
	.label {
		position: relative;
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.label :global(.custom-emoji) {
		height: 1.3em;
		vertical-align: middle;
	}
	.opt.result {
		border-color: var(--border);
	}
	.opt.result:disabled {
		cursor: default;
		opacity: 1;
	}
	.opt.result.top .label {
		font-weight: 600;
	}
	.bar {
		position: absolute;
		inset: 0 auto 0 0;
		background: var(--surface-2);
		transition: width 0.3s;
	}
	.opt.mine .bar {
		background: var(--accent-soft);
	}
	@media (prefers-reduced-motion: reduce) {
		.bar {
			transition: none;
		}
	}
	.check {
		margin-left: 0.3rem;
		color: var(--accent);
		font-weight: 700;
	}
	.num {
		position: relative;
		flex: none;
		font-size: var(--fs-s);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.voters {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.45rem 0.7rem 0.25rem;
		font-size: var(--fs-s);
	}
	.voters li {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.voters time {
		margin-left: auto;
		flex: none;
		color: var(--muted);
		font-size: var(--fs-xs);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.6rem;
		margin-top: 0.5rem;
		font-size: var(--fs-s);
		color: var(--muted);
	}
	.vote {
		font: inherit;
		padding: 0.3rem 1rem;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.vote.ghost {
		background: none;
		color: var(--accent);
	}
	.start {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
	}
	.start .vote {
		min-width: 6.5rem;
	}
	.end {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.vote:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.link {
		background: none;
		border: 0;
		padding: 0;
		font: inherit;
		color: var(--link);
		cursor: pointer;
	}
</style>
