import { mp3Name } from './audioCore';

/**
 * 音声を mp3 に直す（audioWorker.ts）。直せなかったら Error を投げる（元のままでは送り先が受け付けないので）。
 * 中止されたら Worker を止めて AbortError（signal の reason）を投げる
 */
export async function convertToMp3(
	file: File,
	opts: { signal?: AbortSignal; onProgress?: (progress: number) => void } = {}
): Promise<File> {
	const { signal, onProgress } = opts;
	if (signal?.aborted) throw signal.reason;
	const worker = new Worker(new URL('./audioWorker.ts', import.meta.url), { type: 'module' });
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
			const m = e.data as { type: 'progress'; value: number } | { type: 'done'; buffer: ArrayBuffer } | { type: 'error'; message: string };
			if (m.type === 'progress') {
				onProgress?.(m.value);
				return;
			}
			finish();
			if (m.type === 'done') resolve(new File([m.buffer], mp3Name(file.name), { type: 'audio/mpeg' }));
			else reject(new Error(m.message));
		};
		worker.onerror = (e) => {
			finish();
			reject(new Error(e.message || 'Worker で失敗しました'));
		};
		worker.postMessage({ type: 'convert', file });
	});
}
