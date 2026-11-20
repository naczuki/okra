// 画像ファイルの先頭を見て、動く画像かどうかを見分ける。
// 動く画像は canvas で縮めると1枚目だけになってしまうので、縮めずにそのまま送る。

function ascii(b: Uint8Array, at: number, len: number): string {
	if (at + len > b.length) return '';
	return String.fromCharCode(...b.subarray(at, at + len));
}

function u32(b: Uint8Array, at: number): number {
	return ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** APNG（acTL チャンクが IDAT より前にある PNG）か */
export function isApng(b: Uint8Array): boolean {
	if (b.length < 8 || PNG_SIGNATURE.some((v, i) => b[i] !== v)) return false;
	let p = 8;
	while (p + 8 <= b.length) {
		const type = ascii(b, p + 4, 4);
		if (type === 'acTL') return true;
		if (type === 'IDAT' || type === 'IEND') return false;
		p += 12 + u32(b, p);
	}
	return false;
}

/** 動く WebP（VP8X の animation フラグが立っている）か */
export function isAnimatedWebp(b: Uint8Array): boolean {
	if (ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return false;
	return ascii(b, 12, 4) === 'VP8X' && b.length > 20 && (b[20] & 0x02) !== 0;
}

/** 動く AVIF（ftyp に avis ブランドがある）か */
export function isAnimatedAvif(b: Uint8Array): boolean {
	if (ascii(b, 4, 4) !== 'ftyp') return false;
	const end = Math.min(u32(b, 0), b.length);
	if (ascii(b, 8, 4) === 'avis') return true;
	// 12〜15 は minor version。その後ろが互換ブランドの並び
	for (let p = 16; p + 4 <= end; p += 4) {
		if (ascii(b, p, 4) === 'avis') return true;
	}
	return false;
}

/** 動く画像か（GIF は形式だけでは分からないので、呼ぶ側で常にそのまま扱う） */
export function isAnimatedImage(type: string, b: Uint8Array): boolean {
	if (type === 'image/png' || type === 'image/apng') return isApng(b);
	if (type === 'image/webp') return isAnimatedWebp(b);
	if (type === 'image/avif') return isAnimatedAvif(b);
	return false;
}
