<script lang="ts">
	// QR コード（uqr で作り、SVG で描く）。読み取りやすいよう、画面の色に関係なく白地に黒
	import { encode } from 'uqr';

	let { text, size = 220, label }: { text: string; size?: number; label: string } = $props();

	const qr = $derived(encode(text, { ecc: 'M', border: 2 }));
	const path = $derived.by(() => {
		let d = '';
		qr.data.forEach((row, y) => {
			row.forEach((on, x) => {
				if (on) d += `M${x} ${y}h1v1h-1z`;
			});
		});
		return d;
	});
</script>

<svg
	class="qr"
	viewBox="0 0 {qr.size} {qr.size}"
	width={size}
	height={size}
	role="img"
	aria-label={label}
	shape-rendering="crispEdges"
>
	<rect width={qr.size} height={qr.size} fill="#fff" />
	<path d={path} fill="#000" />
</svg>

<style>
	.qr {
		display: block;
		max-width: 100%;
		height: auto;
		border-radius: var(--r-s);
	}
</style>
