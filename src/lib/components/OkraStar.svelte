<script lang="ts">
	// オクラの輪切り（角の丸い5つの出っ張りの星）。投稿ボタン・ログイン前の画面・読み込み中の印に使う。
	// 色は currentColor。アイコン（static/icon-transparent.svg）の輪郭に合わせてある。
	let {
		size = 24,
		ridges = false,
		ring = false,
		spin = false
	}: {
		size?: number | string;
		/** 断面の中の筋（種の部屋の仕切り）を描く。ring と一緒に使う */
		ridges?: boolean;
		/** 塗りつぶさず、縁だけの輪にする */
		ring?: boolean;
		/** ゆっくり回す（読み込み中）。動きを減らす設定のときはさらにゆっくりにする */
		spin?: boolean;
	} = $props();

	const uid = $props.id();

	// 外側の頂点（R=40）と、その間のくぼみ（r=26）を交互に10点。太い線の継ぎ目（stroke-linejoin）を丸めて角を落とす
	const points = Array.from({ length: 10 }, (_, i) => {
		const angle = -Math.PI / 2 + (i * Math.PI) / 5;
		const r = i % 2 === 0 ? 40 : 26;
		return `${(50 + r * Math.cos(angle)).toFixed(2)},${(50 + r * Math.sin(angle)).toFixed(2)}`;
	}).join(' ');

	// 筋：くぼみの向き（頂点と頂点の間）へ、中心の少し外から伸ばす
	const lines = Array.from({ length: 5 }, (_, i) => {
		const angle = -Math.PI / 2 + Math.PI / 5 + (i * 2 * Math.PI) / 5;
		return {
			x1: 50 + 9 * Math.cos(angle),
			y1: 50 + 9 * Math.sin(angle),
			x2: 50 + 23 * Math.cos(angle),
			y2: 50 + 23 * Math.sin(angle)
		};
	});
</script>

<svg class="star" class:spin viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" focusable="false">
	{#if ring}
		<defs>
			<mask id="{uid}-ring" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
				<polygon {points} fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round" />
				<polygon
					{points}
					fill="#000"
					stroke="#000"
					stroke-width="12"
					stroke-linejoin="round"
					transform="translate(50 50) scale(0.9) translate(-50 -50)"
				/>
			</mask>
		</defs>
		<rect width="100" height="100" fill="currentColor" mask="url(#{uid}-ring)" />
		{#if ridges}
			{#each lines as l, i (i)}
				<line {...l} stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
			{/each}
			<circle cx="50" cy="50" r="3.2" fill="currentColor" />
		{/if}
	{:else}
		<polygon {points} fill="currentColor" stroke="currentColor" stroke-width="12" stroke-linejoin="round" />
	{/if}
</svg>

<style>
	.star {
		display: block;
		flex: none;
	}
	.spin {
		animation: star-turn 8s linear infinite;
	}
	@keyframes star-turn {
		to {
			rotate: 1turn;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation-duration: 24s;
		}
	}
</style>
