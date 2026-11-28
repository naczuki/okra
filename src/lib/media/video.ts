import type { QualityLevel } from '../stores/settings.svelte';
import { compressedVideoName, VIDEO_SKIP_AT_OR_BELOW } from './videoCore';

/**
 * 投稿画面で選んだ動画を、アップロードする前に縮める（前は eHagaki がしていた）。
 * Mediabunny で Worker の中で変換する（videoWorker.ts）。縮めないとき・縮められなかったとき
 * （WebCodecs が無い・H.264 に書き出せない・音声が消える・小さくならない）は元のファイルを返す。
 * 中止されたら Worker を止めて AbortError（signal の reason）を投げる
 */
export async function compressVideo(
	file: File,
	level: QualityLevel,
	opts: { signal?: AbortSignal; onProgress?: (progress: number) => void } = {}
): Promise<File> {
	const { signal, onProgress } = opts;
	if (signal?.aborted) throw signal.reason;
	if (!file.type.startsWith('video/') || level === 'none' || file.size <= VIDEO_SKIP_AT_OR_BELOW) return file;
	if (typeof VideoEncoder === 'undefined') return file;
	let worker: Worker;
	try {
		worker = new Worker(new URL('./videoWorker.ts', import.meta.url), { type: 'module' });
	} catch (e) {
		console.warn('[compressVideo] Worker を作れなかったので元のままアップロードします', e);
		return file;
	}
	return new Promise<File>((resolve, reject) => {
		const finish = () => {
			signal?.removeEventListener('abort', onAbort);
			worker.terminate();
		};
		const onAbort = () => {
			finish();
			reject(signal?.reason ?? new DOMException('中止しました', 'AbortError'));
		};
		signal?.addEventListener('abort', onAbort, { once: true });
		worker.onmessage = (e: MessageEvent) => {
			const m = e.data as
				| { type: 'progress'; value: number }
				| { type: 'done'; buffer: ArrayBuffer }
				| { type: 'skip'; reason: string }
				| { type: 'error'; message: string };
			if (m.type === 'progress') {
				onProgress?.(m.value);
				return;
			}
			finish();
			if (m.type === 'done') {
				resolve(new File([m.buffer], compressedVideoName(file.name), { type: 'video/mp4' }));
			} else {
				if (m.type === 'error') console.warn('[compressVideo] 縮小できなかったため元のままアップロードします', m.message);
				else console.info('[compressVideo] 元のままアップロードします：', m.reason);
				resolve(file);
			}
		};
		worker.onerror = (e) => {
			finish();
			console.warn('[compressVideo] Worker で失敗したので元のままアップロードします', e.message);
			resolve(file);
		};
		worker.postMessage({ type: 'convert', file, level });
	});
}
