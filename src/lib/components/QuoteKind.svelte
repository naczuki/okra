<script lang="ts">
	// 投稿欄の引用の行（返信先・引用元・並べ替え画面）の種類の札（記事・絵文字セット・プロフィールなど）。
	// 色に頼らず枠と文字で見せる。縮めず、あとの説明のほうを「…」で切る（2026-12-12）
	let { label }: { label: string } = $props();
</script>

<span class="kind">{label}</span>

<style>
	.kind {
		flex: none;
		max-width: 50%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding: 0 0.35em;
		border: 1px solid var(--border-strong);
		border-radius: 4px;
		color: var(--text);
		font-size: 0.9em;
		font-weight: 600;
		line-height: 1.4;
	}
</style>
