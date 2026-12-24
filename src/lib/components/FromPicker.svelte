<script lang="ts">
	// 絞り込みの from を選ぶ欄（保存した検索の編集で使う。探し方・見た目は検索画面の from と同じ）。
	// 名前・npub を打つと候補が出て、選ぶと「名前＋外す」に替わる
	import { untrack } from 'svelte';
	import Avatar from './Avatar.svelte';
	import { displayName, profiles, requestProfile } from '../nostr/cache.svelte';
	import { searchMentions, type MentionCandidate } from '../nostr/compose';
	import { parseInput } from '../nostr/links';
	import { mutedPubkeys } from '../nostr/mutes.svelte';
	import { session } from '../nostr/session.svelte';
	import { requestFollowProfiles } from '../stores/composer.svelte';
	import { t } from '../i18n';

	let { value = $bindable('') }: { value: string } = $props();

	let text = $state('');
	let open = $state(false);
	let active = $state(0);
	let candidates = $state<MentionCandidate[]>([]);
	let input = $state<HTMLInputElement>();
	let removeButton = $state<HTMLButtonElement>();

	/** 自分を先に、次にフォロー中のユーザー、ほかに手元にプロフィールがあるユーザー。ミュート中は除く */
	function userCandidates(): MentionCandidate[] {
		const out: MentionCandidate[] = [];
		const seen = new Set<string>();
		const push = (pubkey: string, rank: number) => {
			if (!pubkey || seen.has(pubkey) || mutedPubkeys.has(pubkey)) return;
			seen.add(pubkey);
			const p = profiles.get(pubkey);
			out.push({ pubkey, displayName: p?.display_name ?? '', name: p?.name ?? '', nip05: p?.nip05 ?? '', rank });
		};
		if (session.pubkey) push(session.pubkey, 0);
		for (const pk of session.follows) push(pk, 1);
		for (const pk of profiles.keys()) push(pk, 2);
		return out;
	}

	function refresh() {
		const q = text.trim();
		if (!open || !q) {
			candidates = [];
			return;
		}
		// npub・nprofile・16 進 64 桁なら、そのユーザー
		const target = parseInput(q);
		const pk = target?.type === 'profile' ? target.pubkey : target?.type === 'hex' ? target.hex : undefined;
		if (pk) {
			requestProfile(pk);
			candidates = [{ pubkey: pk, displayName: '', name: '', nip05: '', rank: 0 }];
			return;
		}
		candidates = searchMentions(userCandidates(), q.replace(/^[@＠]+/, ''), 8);
	}

	// 届いたプロフィールで並びが変わり続けると押しにくいので、打ったときと 0.3 秒ごとにまとめて作る
	$effect(() => {
		if (!open) return;
		void profiles.size;
		const timer = setTimeout(() => untrack(refresh), 300);
		return () => clearTimeout(timer);
	});

	function onInput() {
		open = !!text.trim();
		active = 0;
		if (open) requestFollowProfiles();
		refresh();
	}

	function pick(pubkey: string) {
		value = pubkey;
		requestProfile(pubkey);
		text = '';
		open = false;
		candidates = [];
		// 入力欄は「外す」に替わるので、そちらへ
		requestAnimationFrame(() => removeButton?.focus());
	}

	function remove() {
		value = '';
		requestAnimationFrame(() => input?.focus());
	}

	/** 候補を出しているとき：↑↓で選び、Enter・Tab で入れる、Esc で候補だけ閉じる（変換中のキーは使わない） */
	function onKey(e: KeyboardEvent) {
		if (e.isComposing || e.keyCode === 229) return;
		const n = candidates.length;
		if (!open || n === 0) {
			if (e.key === 'Enter') e.preventDefault();
			return;
		}
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
		} else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
			e.preventDefault();
			pick(candidates[active].pubkey);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			open = false;
		}
	}
</script>

{#if value}
	<div class="from-user">
		<Avatar pubkey={value} size={24} />
		<span class="from-name">{displayName(value)}</span>
		<button type="button" class="remove" bind:this={removeButton} aria-label={t.search.removeFrom(displayName(value))} onclick={remove}
			>{t.search.remove}</button
		>
	</div>
{:else}
	<input
		type="text"
		bind:this={input}
		bind:value={text}
		placeholder={t.search.fromPlaceholder}
		aria-label={t.search.fromLabel}
		autocomplete="off"
		autocapitalize="off"
		spellcheck="false"
		enterkeyhint="done"
		oninput={onInput}
		onkeydown={onKey}
		onblur={() => setTimeout(() => (open = false), 200)}
	/>
	{#if open && candidates.length > 0}
		<!-- 押しても欄からフォーカスを外さない（キーボードを閉じない） -->
		<div class="suggest" role="group" aria-label={t.search.userSuggest}>
			{#each candidates as c, i (c.pubkey)}
				<button
					type="button"
					aria-current={i === active ? 'true' : undefined}
					title={c.nip05 || c.name || displayName(c.pubkey)}
					onpointerdown={(ev) => ev.preventDefault()}
					onmousedown={(ev) => ev.preventDefault()}
					onclick={() => pick(c.pubkey)}
					><Avatar pubkey={c.pubkey} size={24} /><span>{displayName(c.pubkey)}</span>{#if c.name && c.name !== c.displayName}<small
							>@{c.name}</small
						>{/if}</button
				>
			{/each}
		</div>
	{/if}
{/if}

<style>
	input {
		width: 100%;
		min-width: 0;
		font: inherit;
		font-size: 1rem;
		padding: 0.35rem 0.6rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
	}
	.from-user {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.from-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	.remove {
		flex: none;
		font: inherit;
		font-size: 0.85rem;
		min-height: 36px;
		padding: 0.3rem 0.7rem;
		border-radius: var(--r-s);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.suggest {
		display: flex;
		gap: 0.3rem;
		padding-top: 0.4rem;
		overflow-x: auto;
		overscroll-behavior: contain;
	}
	.suggest button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex: none;
		max-width: 14rem;
		min-height: 36px;
		padding: 0.15rem 0.5rem 0.15rem 0.25rem;
		font: inherit;
		font-size: 0.8rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	/* 選んでいる候補：枠の色に加えて太字（色だけで伝えない） */
	.suggest button[aria-current='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		font-weight: 600;
	}
	.suggest span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.suggest small {
		flex: none;
		max-width: 6rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--muted);
	}
</style>
