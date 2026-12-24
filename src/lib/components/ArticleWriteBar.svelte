<script lang="ts">
	// 自分のプロフィールの記事タブの一番上：「記事を書く」「まとめを作る」（まとめたー）と、この端末の下書き。
	// 2026-12-03 にユーザーと決めた入口（投稿欄には置かない）
	import Icon from './Icon.svelte';
	import { auth } from '../stores/auth.svelte';
	import { draftsOf, newDraftId, removeDraft, type ArticleDraft } from '../stores/articleDrafts.svelte';
	import { confirmAction } from '../stores/confirm.svelte';
	import { openView } from '../stores/nav.svelte';
	import { absoluteTime } from '../stores/ui.svelte';
	import { t } from '../i18n';

	/** まとめたーの「まとめを作る」 */
	const MATOME_NEW = 'https://matometr.naczuki.workers.dev/new';

	const drafts = $derived(draftsOf(auth.pubkey ?? undefined));

	function write() {
		openView({ type: 'article-edit', draft: newDraftId() });
	}

	function open(d: ArticleDraft) {
		openView({ type: 'article-edit', draft: d.id, address: d.address });
	}

	const titleOf = (d: ArticleDraft) => d.form.title.trim() || t.common.untitled;

	async function remove(d: ArticleDraft) {
		const pk = auth.pubkey;
		if (!pk) return;
		const ok = await confirmAction({
			title: t.articleEdit.confirmRemoveDraftTitle,
			message: t.articleEdit.confirmRemoveDraftMessage,
			okLabel: t.articleEdit.draftRemove,
			danger: true
		});
		if (ok) removeDraft(pk, d.id);
	}
</script>

<div class="write">
	<div class="row">
		<button type="button" class="new" onclick={write}><Icon name="pencil" size="1.05em" />{t.articleEdit.write}</button>
		<a class="matome" href={MATOME_NEW} target="_blank" rel="noopener noreferrer" title={t.articleEdit.matomeTip}
			>{t.articleEdit.matome}<Icon name="external" size="0.95em" /></a
		>
	</div>
	{#if drafts.length > 0}
		<section class="drafts" aria-labelledby="article-drafts-head">
			<h3 id="article-drafts-head">{t.articleEdit.drafts}<span class="note">{t.articleEdit.draftsNote}</span></h3>
			<ul>
				{#each drafts as d (d.id)}
					<li>
						<button type="button" class="open" aria-label={t.articleEdit.draftOpen(titleOf(d))} onclick={() => open(d)}>
							<span class="name">{titleOf(d)}</span>
							<span class="when">
								{#if d.address}<span class="badge">{t.articleEdit.draftRewriting}</span>{/if}
								{absoluteTime(Math.floor(d.updatedAt / 1000), Math.floor(Date.now() / 1000))}
							</span>
						</button>
						<button type="button" class="remove" aria-label={t.articleEdit.draftRemoveLabel(titleOf(d))} onclick={() => remove(d)}
							>{t.articleEdit.draftRemove}</button
						>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.write {
		display: grid;
		gap: 0.6rem;
		padding: 0.8rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
	.new {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font: inherit;
		font-weight: 700;
		font-size: 0.9rem;
		padding: 0.35rem 1rem;
		min-height: 36px;
		border-radius: 999px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--on-accent);
		cursor: pointer;
	}
	.matome {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.85rem;
		color: var(--link);
		min-height: 32px;
	}
	.drafts h3 {
		margin: 0 0 0.3rem;
		font-size: 0.85rem;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.6rem;
	}
	.note {
		font-weight: normal;
		font-size: 0.75rem;
		color: var(--muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.3rem;
	}
	li {
		display: flex;
		align-items: stretch;
		gap: 0.4rem;
	}
	.open {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		font: inherit;
		font-size: 0.88rem;
		text-align: left;
		padding: 0.35rem 0.7rem;
		min-height: 36px;
		border-radius: var(--r-s);
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
	}
	.open:hover {
		border-color: var(--border-strong);
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.when {
		flex: none;
		font-size: 0.75rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
	}
	.badge {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 0 0.45rem;
		color: var(--text);
	}
	.remove {
		flex: none;
		font: inherit;
		font-size: 0.8rem;
		padding: 0 0.7rem;
		min-height: 36px;
		border-radius: var(--r-s);
		border: 1px solid var(--border);
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.remove:hover {
		color: var(--text);
		border-color: var(--border-strong);
	}
</style>
