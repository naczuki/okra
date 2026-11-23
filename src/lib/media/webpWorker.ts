/// <reference lib="webworker" />
/**
 * WebP の書き出し（wasm）を画面と別のスレッドで動かす。
 * canvas で WebP を書き出せないブラウザ（canvas.toBlob が WebP を返さない）でだけ使う。
 * eHagaki も同じく @jsquash/webp を Worker で使っていた
 */
import encode from '@jsquash/webp/encode.js';

interface Request {
	data: Uint8ClampedArray<ArrayBuffer>;
	width: number;
	height: number;
	quality: number;
}

self.onmessage = async (e: MessageEvent<Request>) => {
	try {
		const { data, width, height, quality } = e.data;
		const buffer = await encode(new ImageData(data, width, height), { quality });
		(self as unknown as DedicatedWorkerGlobalScope).postMessage({ ok: true, buffer }, [buffer]);
	} catch (err) {
		self.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
	}
};
