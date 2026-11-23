import type { QualityLevel } from '../stores/settings.svelte';

/**
 * 動画の圧縮の設定（Worker と画面の両方から使う。Mediabunny は読み込まない）。
 * eHagaki に合わせる（2026-11-17 公開の配布物の videoCompressionConfig.ts と mediabunnyCompression で確認）：
 * - 高は長い辺 1280px、中は 640px（音声 44.1kHz）、低は 320px（音声 44.1kHz・モノラル）。画質は Mediabunny の QUALITY_HIGH・MEDIUM・LOW
 * - 映像は H.264（avc）、音声は AAC、入れ物は MP4（fastStart）
 * - 200KB 以下は縮めない
 */
export type VideoLevel = Exclude<QualityLevel, 'none'>;

export const VIDEO_PRESETS: Record<VideoLevel, { maxSize: number; audioSampleRate?: number; audioChannels?: number }> = {
	high: { maxSize: 1280 },
	medium: { maxSize: 640, audioSampleRate: 44100 },
	low: { maxSize: 320, audioSampleRate: 44100, audioChannels: 1 }
};

/** これ以下の大きさのファイルは縮めない */
export const VIDEO_SKIP_AT_OR_BELOW = 200 * 1024;

/** 偶数に切り上げる（H.264 は幅・高さが偶数） */
export function even(n: number): number {
	return Math.ceil(n / 2) * 2;
}

/**
 * 縮めたあとの大きさ。横長は幅を、縦長（と正方形）は高さを maxSize までにする（大きくはしない）。
 * options は Mediabunny に渡す width か height（片方だけ。もう片方は比率で決まる）
 */
export function videoResize(
	width: number,
	height: number,
	maxSize: number
): { options: { width?: number; height?: number }; size: { width: number; height: number } } {
	if (width > height) {
		const w = Math.min(width, maxSize);
		const ew = even(w);
		return { options: { width: w }, size: { width: ew, height: even(Math.round(ew / (width / height))) } };
	}
	const h = Math.min(height, maxSize);
	const eh = even(h);
	return { options: { height: h }, size: { width: even(Math.round((width / height) * eh)), height: eh } };
}

/** 縮めたファイルの名前（eHagaki と同じく「元の名前_compressed.mp4」） */
export function compressedVideoName(name: string): string {
	return `${name.replace(/\.[^.]+$/, '')}_compressed.mp4`;
}
