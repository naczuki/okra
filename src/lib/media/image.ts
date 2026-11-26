import type { QualityLevel } from '../stores/settings.svelte';

/**
 * 投稿画面で選んだ画像を、アップロードする前に縮める（前は eHagaki がしていた）。
 * 強さ・書き出し方は eHagaki に合わせる（2026-11-17 公開の配布物の imageCompressionService.ts で確認）：
 * - 高は短い辺 2048px・品質 0.95、中は 1024px・0.8、低は 800px・0.5 の WebP
 * - 画素数は 800 万まで・長い辺は 8192px まで。大きくはしない
 * - 20KB 以下・GIF・アニメーションの WebP は縮めない。縮めた結果が元より大きければ元のまま
 * - canvas で WebP を書き出せないブラウザでは wasm（@jsquash/webp）で書き出す。それもだめなら JPEG（PNG は PNG）
 */
export const IMAGE_PRESETS: Record<Exclude<QualityLevel, 'none'>, { maxShortEdge: number; quality: number }> = {
	high: { maxShortEdge: 2048, quality: 0.95 },
	medium: { maxShortEdge: 1024, quality: 0.8 },
	low: { maxShortEdge: 800, quality: 0.5 }
};

const MAX_PIXELS = 8e6;
const MAX_LONG_EDGE = 8192;
/** これ以下の大きさのファイルは縮めない */
export const SKIP_AT_OR_BELOW = 20 * 1024;

/** 縮めたあとの大きさ */
export function targetSize(width: number, height: number, maxShortEdge: number): { width: number; height: number } {
	if (![width, height, maxShortEdge].every((v) => Number.isFinite(v) && v > 0)) {
		throw new Error('画像の大きさが分かりません');
	}
	const scale = Math.min(
		1,
		maxShortEdge / Math.min(width, height),
		Math.sqrt(MAX_PIXELS / (width * height)),
		MAX_LONG_EDGE / Math.max(width, height)
	);
	return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

/** WebP のファイルの先頭から、アニメーションかどうか（VP8X のフラグ）。形が違えば invalid */
export function webpKind(head: Uint8Array): 'static' | 'animated' | 'invalid' {
	const text = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
	if (head.length < 21 || text(0, 4) !== 'RIFF' || text(8, 12) !== 'WEBP') return 'invalid';
	const chunk = text(12, 16);
	if (chunk === 'VP8 ' || chunk === 'VP8L') return 'static';
	if (chunk !== 'VP8X') return 'invalid';
	return head[20] & 0x02 ? 'animated' : 'static';
}

/** 縮めたファイルの名前（拡張子を書き出した形式に替える） */
export function renamed(name: string, type: string): string {
	const ext = ({ 'image/webp': '.webp', 'image/jpeg': '.jpg', 'image/png': '.png' } as Record<string, string>)[type];
	return ext ? `${name.replace(/\.[^.]+$/, '')}${ext}` : name;
}

export interface ProcessedImage {
	file: File;
	width?: number;
	height?: number;
}

function abortError(signal?: AbortSignal): unknown {
	return signal?.reason ?? new DOMException('中止しました', 'AbortError');
}

function throwIfAborted(signal?: AbortSignal) {
	if (signal?.aborted) throw abortError(signal);
}

/** 中止されたら待つのをやめる */
function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
	if (!signal) return promise;
	throwIfAborted(signal);
	return new Promise<T>((resolve, reject) => {
		const onAbort = () => reject(abortError(signal));
		signal.addEventListener('abort', onAbort, { once: true });
		promise.then(
			(v) => {
				signal.removeEventListener('abort', onAbort);
				resolve(v);
			},
			(e) => {
				signal.removeEventListener('abort', onAbort);
				reject(e);
			}
		);
	});
}

/** 画像を読み込む。使い終わったら release を呼ぶ（Object URL を消す） */
async function loadImage(file: Blob, signal?: AbortSignal): Promise<{ img: HTMLImageElement; release: () => void }> {
	const url = URL.createObjectURL(file);
	const img = new Image();
	const release = () => {
		img.src = '';
		URL.revokeObjectURL(url);
	};
	try {
		img.src = url;
		await abortable(img.decode(), signal);
		return { img, release };
	} catch (e) {
		release();
		throw e;
	}
}

/** 画像の大きさ（読めなければ undefined） */
export async function imageDimensions(file: Blob): Promise<{ width: number; height: number } | undefined> {
	try {
		const { img, release } = await loadImage(file);
		const size = { width: img.naturalWidth, height: img.naturalHeight };
		release();
		return size.width > 0 && size.height > 0 ? size : undefined;
	} catch {
		return undefined;
	}
}

let webpCanvasSupport: boolean | undefined;

/** canvas で WebP を書き出せるか（Safari などは PNG で返してくる） */
function canvasCanEncodeWebp(): boolean {
	if (webpCanvasSupport !== undefined) return webpCanvasSupport;
	try {
		const c = document.createElement('canvas');
		c.width = c.height = 2;
		webpCanvasSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
	} catch {
		webpCanvasSupport = false;
	}
	return webpCanvasSupport;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number, signal?: AbortSignal) {
	return abortable(
		new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality)),
		signal
	).then((blob) => (blob && blob.size > 0 && blob.type === type ? blob : null));
}

/** wasm で WebP にする。まず Worker で、だめなら画面のスレッドで */
async function encodeWebpWasm(image: ImageData, quality: number, signal?: AbortSignal): Promise<ArrayBuffer> {
	let worker: Worker | undefined;
	try {
		worker = new Worker(new URL('./webpWorker.ts', import.meta.url), { type: 'module' });
		const w = worker;
		return await abortable(
			new Promise<ArrayBuffer>((resolve, reject) => {
				w.onmessage = (e: MessageEvent<{ ok: boolean; buffer?: ArrayBuffer; error?: string }>) =>
					e.data.ok && e.data.buffer ? resolve(e.data.buffer) : reject(new Error(e.data.error ?? 'WebPに変換できませんでした'));
				w.onerror = (e) => reject(new Error(e.message || 'WebPに変換できませんでした'));
				w.postMessage({ data: image.data, width: image.width, height: image.height, quality });
			}),
			signal
		);
	} catch (e) {
		if (signal?.aborted) throw e;
	} finally {
		worker?.terminate();
	}
	const { default: encode } = await import('@jsquash/webp/encode.js');
	throwIfAborted(signal);
	return abortable(encode(image, { quality }), signal);
}

/** 試験用：canvas の WebP を使わず wasm で書き出す（canvas で WebP を書き出せないブラウザの確かめ） */
export const testHooks = { forceWasm: false };

/**
 * 画像を設定の強さで縮める。縮めないとき・縮められなかったときは元のファイルを返す。
 * 中止されたら AbortError（signal の reason）を投げる
 */
export async function compressImage(file: File, level: QualityLevel, signal?: AbortSignal): Promise<ProcessedImage> {
	throwIfAborted(signal);
	const original = async (): Promise<ProcessedImage> => ({ file, ...(await imageDimensions(file)) });
	if (!file.type.startsWith('image/')) return { file };
	if (level === 'none' || file.type === 'image/gif' || file.size <= SKIP_AT_OR_BELOW) return original();
	const preset = IMAGE_PRESETS[level];
	let canvas: HTMLCanvasElement | undefined;
	let release: (() => void) | undefined;
	try {
		if (file.type === 'image/webp') {
			const head = new Uint8Array(await abortable(file.slice(0, 32).arrayBuffer(), signal));
			if (webpKind(head) !== 'static') return original();
		}
		const loaded = await loadImage(file, signal);
		release = loaded.release;
		const img = loaded.img;
		const size = targetSize(img.naturalWidth, img.naturalHeight, preset.maxShortEdge);
		canvas = document.createElement('canvas');
		canvas.width = size.width;
		canvas.height = size.height;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('canvas が使えません');
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(img, 0, 0, size.width, size.height);

		let blob: Blob | null = null;
		if (canvasCanEncodeWebp() && !testHooks.forceWasm) blob = await canvasToBlob(canvas, 'image/webp', preset.quality, signal);
		if (!blob) {
			try {
				const data = ctx.getImageData(0, 0, size.width, size.height);
				const buffer = await encodeWebpWasm(data, Math.round(preset.quality * 100), signal);
				if (buffer.byteLength > 0) blob = new Blob([buffer], { type: 'image/webp' });
			} catch (e) {
				if (signal?.aborted) throw e;
				console.warn('[compressImage] WebP にできませんでした', e);
			}
		}
		if (!blob) {
			const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
			if (type === 'image/jpeg') {
				// JPEG は透明にできないので、透明なところを白にする
				ctx.globalCompositeOperation = 'destination-over';
				ctx.fillStyle = '#fff';
				ctx.fillRect(0, 0, size.width, size.height);
			}
			blob = await canvasToBlob(canvas, type, preset.quality, signal);
		}
		if (!blob) throw new Error('画像を書き出せませんでした');
		if (blob.size >= file.size) return { file, width: img.naturalWidth, height: img.naturalHeight };
		return {
			file: new File([blob], renamed(file.name, blob.type), { type: blob.type }),
			width: size.width,
			height: size.height
		};
	} catch (e) {
		if (signal?.aborted) throw e;
		console.warn('[compressImage] 縮められなかったので元のままアップロードします', e);
		return original();
	} finally {
		release?.();
		if (canvas) canvas.width = canvas.height = 0;
	}
}
