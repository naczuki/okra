<script lang="ts">
	import { emojiLabel } from '../nostr/content';
	// ほかの人のカスタム絵文字を押したときの画面。
	// 上：選んでいる絵文字。自分の絵文字リスト（kind:10030）か自分の絵文字セット（kind:30030）に1つだけ追加できる。
	// 下：その絵文字が入っている絵文字セット（NIP-30 の4つ目の値で分かるとき）の一覧。セットごと自分の絵文字リストに入れられる（a タグ）
	import { untrack } from 'svelte';
	import { parseAddress } from '../nostr/article';
	import { addressCache, missingAddresses, requestAddress } from '../nostr/cache.svelte';
	import {
		addEmojiSetRef,
		addEmojiTo,
		emojiInDestination,
		hasEmojiSetRef,
		session,
		type EmojiDestination
	} from '../nostr/session.svelte';
	import { addressOf, dTag, emojiTags, eventTitle } from '../nostr/tags';
	import type { CustomEmoji, NostrEvent } from '../nostr/types';
	import { auth } from '../stores/auth.svelte';
	import { emojiInfo } from '../stores/emojiInfo.svelte';
	import { errorText, toast } from '../stores/ui.svelte';
	import Sheet from './Sheet.svelte';
	import UserName from './UserName.svelte';

	/** 選んでいる絵文字（押した絵文字。セットの一覧から選び直せる） */
	let selected = $state<CustomEmoji | undefined>();
	let destination = $state('10030');
	let busy = $state(false);

	const address = $derived(emojiInfo.setAddress);
	const parsed = $derived(address ? parseAddress(address) : undefined);

	// 開いたら、押した絵文字を選び、絵文字セットを探す（自分が持っているものは手元のものを先に出す）
	$effect(() => {
		if (!emojiInfo.open) return;
		const emoji = emojiInfo.emoji;
		const p = parsed;
		untrack(() => {
			selected = emoji ? { ...emoji } : undefined;
			destination = '10030';
			if (p) requestAddress(p.kind, p.pubkey, p.identifier, emojiInfo.relays);
		});
	});

	const set = $derived.by<NostrEvent | undefined>(() => {
		if (!address) return undefined;
		const fetched = addressCache.get(address);
		const own = [...session.myEmojiSets, ...session.referencedEmojiSets].find((e) => addressOf(e) === address);
		if (fetched && own) return fetched.created_at >= own.created_at ? fetched : own;
		return fetched ?? own;
	});
	const setEmojis = $derived(set ? emojiTags(set) : []);
	const setMissing = $derived(!!address && !set && missingAddresses.has(address));
	const mySet = $derived(!!parsed && parsed.pubkey === auth.pubkey);
	const setAdded = $derived(!!address && hasEmojiSetRef(address));

	const title = $derived(selected ? `:${selected.shortcode}:` : set ? eventTitle(set) : '絵文字セット');

	function parseDestination(value: string): EmojiDestination {
		return value === '10030' ? { kind: 10030 } : { kind: 30030, d: value.slice('30030:'.length) };
	}
	const dest = $derived(parseDestination(destination));
	const alreadyAdded = $derived(!!selected && emojiInDestination(dest, selected.shortcode));
	// 追加先に同じショートコードがあるとき、同じ画像かどうか
	const sameImage = $derived.by(() => {
		if (!selected || !alreadyAdded) return false;
		const event =
			dest.kind === 10030 ? session.emojiList : session.myEmojiSets.find((e) => dTag(e) === dest.d);
		return !!event && emojiTags(event).some((e) => e.shortcode === selected?.shortcode && e.url === selected?.url);
	});

	function select(e: CustomEmoji) {
		selected = { ...e, address };
	}

	async function addOne() {
		if (!selected || busy) return;
		busy = true;
		try {
			await addEmojiTo(dest, { ...selected, address: selected.address || address || undefined });
			toast(`:${selected.shortcode}: を追加しました`);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}

	async function addSet() {
		if (!address || busy) return;
		busy = true;
		try {
			await addEmojiSetRef(address, emojiInfo.relays.find((r) => r.startsWith('wss://')) ?? '');
			toast(`絵文字セット「${set ? eventTitle(set) : (parsed?.identifier ?? '')}」を自分の絵文字リストに追加しました`);
		} catch (err) {
			toast(errorText(err), true);
		} finally {
			busy = false;
		}
	}
</script>

<Sheet bind:open={emojiInfo.open} {title}>
	{#if selected}
		<div class="picked">
			<img class="big" src={selected.url} alt=":{selected.shortcode}:" aria-label={emojiLabel(selected.shortcode)} referrerpolicy="no-referrer" />
			<code>:{selected.shortcode}:</code>
		</div>
		{#if auth.pubkey}
			<div class="add">
				<label>
					<span>この絵文字を追加</span>
					<select bind:value={destination} disabled={busy}>
						<option value="10030">絵文字リスト</option>
						{#each session.myEmojiSets as s (dTag(s))}
							<option value="30030:{dTag(s)}">絵文字セット「{eventTitle(s)}」（kind:30030）</option>
						{/each}
					</select>
				</label>
				<button type="button" class="primary" disabled={busy || alreadyAdded} onclick={addOne}>
					{alreadyAdded ? (sameImage ? '追加済み' : '同じ名前があります') : '追加'}
				</button>
			</div>
			{#if alreadyAdded && !sameImage}
				<p class="note">追加先に、同じショートコード（:{selected.shortcode}:）の別の絵文字があります。</p>
			{/if}
		{/if}
	{/if}

	<section class="set">
		{#if !address}
			<p class="note">
				この絵文字には絵文字セットの情報（NIP-30 emoji タグの4番目の要素）がありません。この絵文字単体で追加できます。
			</p>
		{:else if set}
			<div class="set-head">
				<div class="set-title">
					<strong>{eventTitle(set)}</strong>
					<span class="by"><UserName pubkey={set.pubkey} /> の絵文字セット（{setEmojis.length}個）</span>
				</div>
				{#if auth.pubkey && !mySet}
					<button type="button" class="primary" disabled={busy || setAdded} onclick={addSet}>
						{setAdded ? 'セットを追加済み' : 'セットごと追加'}
					</button>
				{/if}
			</div>
			{#if auth.pubkey && !mySet}
				<p class="note">
					セットごと追加すると、自分の絵文字リスト（kind:10030）にこのセットを登録します。セットを作った人が更新すると、リストの絵文字も変わります。
				</p>
			{/if}
			<div class="grid" role="group" aria-label="絵文字セットの絵文字（押すと選択します）">
				{#each setEmojis as e (e.shortcode)}
					<button
						type="button"
						class="cell"
						class:on={selected?.shortcode === e.shortcode && selected?.url === e.url}
						title=":{e.shortcode}:"
						aria-label={emojiLabel(e.shortcode)}
						onclick={() => select(e)}
						><img src={e.url} alt="" loading="lazy" referrerpolicy="no-referrer" /></button
					>
				{/each}
			</div>
			{#if setEmojis.length > 0}
				<p class="note">選択すると、上で選択中の絵文字が切り替わります。追加は1つずつ行えます。</p>
			{/if}
		{:else if setMissing}
			<p class="note">絵文字セット（kind:30030）が見つかりませんでした。</p>
		{:else}
			<p class="note">絵文字セットを読み込み中…</p>
		{/if}
		{#if !auth.pubkey}
			<p class="note">ログインすると、自分の絵文字リストに追加できます。</p>
		{/if}
	</section>
</Sheet>

<style>
	.picked {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.big {
		height: 64px;
		width: auto;
		max-width: 192px;
		object-fit: contain;
	}
	code {
		font-size: 0.9rem;
		overflow-wrap: anywhere;
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}
	.add label {
		display: grid;
		gap: 0.2rem;
		flex: 1 1 14rem;
		min-width: 0;
		font-size: 0.85rem;
	}
	select {
		/* iPhone で入力欄が拡大されないよう 16px 以上 */
		font: inherit;
		font-size: 16px;
		padding: 0.35rem 0.5rem;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		min-width: 0;
		max-width: 100%;
	}
	.primary {
		font: inherit;
		font-size: 0.88rem;
		font-weight: 600;
		padding: 0.4rem 1rem;
		border-radius: 999px;
		border: none;
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
		min-height: 38px;
		flex: none;
	}
	.primary:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.set {
		margin-top: 1rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--border);
	}
	.set-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.set-title {
		display: grid;
		flex: 1 1 12rem;
		min-width: 0;
	}
	.set-title strong {
		overflow-wrap: anywhere;
	}
	.by {
		font-size: 0.8rem;
		color: var(--muted);
	}
	.note {
		margin: 0.5rem 0 0;
		color: var(--muted);
		font-size: 0.8rem;
		line-height: 1.6;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		gap: 0.3rem;
		margin-top: 0.6rem;
	}
	.cell {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		padding: 0.2rem;
		border-radius: 8px;
		border: 1px solid transparent;
		background: none;
		cursor: pointer;
	}
	.cell:hover {
		background: var(--surface-2);
	}
	.cell.on {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.cell img {
		max-width: 100%;
		max-height: 32px;
		object-fit: contain;
	}
</style>
