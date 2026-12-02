import { t } from '../i18n';
/**
 * 添付の大きさの表示（投稿画面のサムネイル）。
 * 短い形（サムネイルの下に重ねる）：1.7M・190K・950B。10 未満は小数点以下 1 桁、それ以上は整数
 */
const UNITS = ['K', 'M', 'G'] as const;

export function shortBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) return '?';
	if (bytes < 1024) return `${Math.round(bytes)}B`;
	let value = bytes;
	for (const unit of UNITS) {
		value /= 1024;
		if (value < 1024 || unit === 'G') {
			const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
			// 9.96K のように丸めて 10 になるときは整数で出す
			return `${rounded >= 10 ? Math.round(rounded) : rounded}${unit}`;
		}
	}
	return '?';
}

/** 詳しい形（title に出す）：1.7 MB・190 KB */
export function longBytes(bytes: number): string {
	const s = shortBytes(bytes);
	return s.endsWith('B') && !/[KMG]B$/.test(s) ? s.replace(/B$/, ' B') : s.replace(/([KMG])$/, ' $1B');
}

/** 元の大きさと縮めたあとの大きさ。縮めなかったときは元の大きさだけ */
export function sizeChange(original: number, processed: number | undefined): { short: string; long: string } {
	if (processed === undefined || processed >= original) {
		return { short: shortBytes(original), long: t.composer.sizeAsIs(longBytes(original)) };
	}
	const saved = Math.round((1 - processed / original) * 100);
	return {
		short: `${shortBytes(original)}→${shortBytes(processed)}`,
		long: t.composer.sizeShrunk(longBytes(original), longBytes(processed), saved)
	};
}
