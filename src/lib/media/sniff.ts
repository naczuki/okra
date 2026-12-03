// 投稿の画像が動く画像（GIF・APNG・動く WebP）かを、ファイルの先頭を読んで確かめる。
// 拡張子や imeta の種類で分からない画像（.webp・.png・拡張子なし）だけに使う。
// 読めない（CORS で断られる・通信できない）ときは undefined（分からない）
import { keepAsIsType } from './image';

/** 読む長さ。APNG の acTL や WebP の VP8X はふつう先頭の近くにある */
const HEAD_BYTES = 64 * 1024;
const cache = new Map<string, Promise<boolean | undefined>>();
const CACHE_MAX = 500;

export function sniffAnimated(url: string): Promise<boolean | undefined> {
	let p = cache.get(url);
	if (p) return p;
	p = read(url);
	cache.set(url, p);
	if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
	return p;
}

async function read(url: string): Promise<boolean | undefined> {
	const ac = new AbortController();
	try {
		const res = await fetch(url, {
			mode: 'cors',
			referrerPolicy: 'no-referrer',
			headers: { Range: `bytes=0-${HEAD_BYTES - 1}` },
			signal: ac.signal
		});
		if (!res.ok || !res.body) return undefined;
		const reader = res.body.getReader();
		const head = new Uint8Array(HEAD_BYTES);
		let n = 0;
		while (n < HEAD_BYTES) {
			const { done, value } = await reader.read();
			if (done) break;
			const take = Math.min(value.length, HEAD_BYTES - n);
			head.set(value.subarray(0, take), n);
			n += take;
		}
		ac.abort();
		return keepAsIsType(head.subarray(0, n)) !== undefined;
	} catch {
		return undefined;
	}
}
