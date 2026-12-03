// アニメーション画像（GIF・動く WebP や PNG・カスタム絵文字・アイコン・バナー）を何秒動かすか。
// ブラウザは端末の「アニメーション効果」（Windows）や「視差効果を減らす」をオフにしても img の GIF を止めないので、
// okra のほうで止める（設定の「アニメーション画像の再生」、2026-12-03）。止めかたは AnimatedImage.svelte
import { settings } from './settings.svelte';

const query = typeof matchMedia === 'undefined' ? undefined : matchMedia('(prefers-reduced-motion: reduce)');
let reduce = $state(query?.matches ?? false);
query?.addEventListener('change', (e) => (reduce = e.matches));

/** 端末で「動きを減らす」にしているか（設定の説明に出す） */
export function reducedMotion(): boolean {
	return reduce;
}

/** 今の設定で、アニメーション画像を動かす秒数。Infinity＝ずっと、0＝はじめから止める */
export function animationSeconds(): number {
	const m = settings.animation;
	if (m === 'play') return Infinity;
	if (m === 'still') return 0;
	if (m === 'system') return reduce ? 0 : Infinity;
	return Number(m);
}

/** URL・種類（imeta の m）から、動く画像かどうか。分からなければ undefined（中身で確かめる） */
export function animatedByName(url: string, mime?: string): boolean | undefined {
	const m = mime?.toLowerCase();
	if (m === 'image/gif' || m === 'image/apng') return true;
	if (m === 'image/jpeg' || m === 'image/jpg' || m === 'image/svg+xml') return false;
	let path = '';
	try {
		path = new URL(url).pathname.toLowerCase();
	} catch {
		return undefined;
	}
	if (/\.(gif|apng)$/.test(path)) return true;
	if (/\.(jpe?g|svg|bmp|ico)$/.test(path)) return false;
	return undefined;
}

// 画面に入ったかを見る IntersectionObserver は1つにまとめる（カスタム絵文字がたくさん並ぶので）
const watchers = new Map<Element, () => void>();
let io: IntersectionObserver | undefined;

/** 要素が画面に入ったら1回だけ呼ぶ。戻り値で見るのをやめる */
export function onceVisible(el: Element, fn: () => void): () => void {
	if (typeof IntersectionObserver === 'undefined') {
		fn();
		return () => {};
	}
	io ??= new IntersectionObserver((entries) => {
		for (const e of entries) {
			if (!e.isIntersecting) continue;
			const f = watchers.get(e.target);
			watchers.delete(e.target);
			io?.unobserve(e.target);
			f?.();
		}
	});
	watchers.set(el, fn);
	io.observe(el);
	return () => {
		watchers.delete(el);
		io?.unobserve(el);
	};
}
