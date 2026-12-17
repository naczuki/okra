// 読み込めなかったアイコンなどの画像。
// 前は一度読み込めないと、その丸はリロードするまでずっと代わりの絵のままだった。
// 回線が不安定なときに一度読み込めなかっただけでもそうなるので（2026-11-29）、間をおいて読み直す。
// 読み直しは画面に出さない Image で試し、読み込めたら外す（使っている所はその場で画像に戻る）。
// 同じ URL はアプリ全体で1つにまとめる（同じ人のアイコンがいくつ並んでいても、読み直しは1回）。
// 読み込み中のまま止まった画像（load も error も来ない）も、読み込めなかったものとして扱う（watchStall）
import type { Attachment } from 'svelte/attachments';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { trimOldest } from '../nostr/bounded';

/** 読み直すまでの間（1回目、2回目…）。使い切ったら、通信が戻る（online）まで読み直さない */
export const RETRY_DELAYS = [3_000, 10_000, 30_000, 2 * 60_000, 5 * 60_000];
/** 覚えておく URL の数の上限（超えたら古いものから忘れる。忘れた画像は、使っている所がまた読み込んでみる） */
const BROKEN_MAX = 1000;
/** 画面に入ってからこれだけ経っても読み込みが終わらない画像は、止まったとみなす */
export const STALL_MS = 20_000;
/** 読み直し（画面に出さない Image）を打ち切るまでの時間。大きい画像でも遅い回線で読み終わるよう、長めにする */
export const PROBE_TIMEOUT = 60_000;

interface Retry {
	/** 読み直した回数（読み込めたあとも残し、また読み込めなくなったら続きから間を延ばす） */
	tries: number;
	timer?: ReturnType<typeof setTimeout>;
	probing?: boolean;
}

/** 今は出さない画像の URL */
const broken = new SvelteSet<string>();
const retries = new Map<string, Retry>();
/**
 * 読み込み中のまま止まった画像の URL -> 止まった回数。
 * 止まった読み込みはブラウザが終わらせないことがあり、同じ URL の img を新しく置いても（読み直しの Image も）
 * その止まった読み込みにつながって、また止まったままになる（ページを読み込み直すまで出ない。2026-12-03）。
 * なので止まったものは、読み直すときに URL の後ろに目印（?okra-retry=回数）を付けて、別の読み込みにする
 */
const stalls = new SvelteMap<string, number>();
/**
 * 直接では読み込めなかった（img の error）ので、okra のサーバー（/api/image）を通して読み込む画像の URL。
 * 直接開けば出るのに、よそのページの img としては断られる画像がある（cdn.midjourney.com のアイコン。2026-12-17）。
 * 中継でも読み込めなければ、そこで markBroken の読み直しに進む。アプリを開いている間だけ覚える
 */
const proxied = new SvelteSet<string>();
let listening = false;

/** この画像を今は出さないか（読み込めなくて、読み直しを待っている） */
export function isBroken(url: string): boolean {
	return broken.has(url);
}

/** 読み直しの目印の名前 */
export const RETRY_PARAM = 'okra-retry';

/** 読み直しの目印を付けた URL（付けられない URL はそのまま） */
export function withRetryParam(url: string, n: number): string {
	try {
		const u = new URL(url);
		if (u.protocol !== 'http:' && u.protocol !== 'https:') return url;
		u.searchParams.set(RETRY_PARAM, String(n));
		return u.href;
	} catch {
		return url;
	}
}

/**
 * img の src に入れる URL。止まったことのある画像は、止まった読み込みにつながらないよう目印を付ける。
 * 止まったことの無い画像はそのまま（ふだんはブラウザのキャッシュがそのまま効く）
 */
export function imageSrc(url: string): string {
	const n = stalls.get(url);
	const src = n ? withRetryParam(url, n) : url;
	return proxied.has(url) ? proxyUrl(src) : src;
}

/** 中継（/api/image）を通す URL */
export function proxyUrl(url: string): string {
	return `/api/image?url=${encodeURIComponent(url)}`;
}

/** 中継を試せる URL か（http(s) の画像だけ。data: などはそもそも通信しない） */
function proxiable(url: string): boolean {
	return /^https?:\/\//i.test(url);
}

function bumpStall(url: string) {
	const n = (stalls.get(url) ?? 0) + 1;
	stalls.delete(url);
	stalls.set(url, n);
	trimOldest(stalls, BROKEN_MAX);
}

/**
 * img の error で呼ぶ（failedSrc は error になった img の src）。直接では読み込めなかったものは、まず中継（/api/image）を通して読み込んでみる
 * （src が変わって、使っている所がその場で読み直す）。中継でも読み込めなければ markBroken
 */
export function imageFailed(url: string, failedSrc?: string): void {
	if (proxiable(url)) {
		if (!proxied.has(url)) {
			proxied.add(url);
			trimOldest(proxied, BROKEN_MAX);
			return;
		}
		// 同じ画像を並べている所は一斉に error になる。中継に切り替える前の（直接の）読み込みの error は数えない
		if (failedSrc && !isProxySrc(failedSrc)) return;
	}
	markBroken(url);
}

function isProxySrc(src: string): boolean {
	try {
		return new URL(src, 'http://x').pathname === '/api/image';
	} catch {
		return false;
	}
}

/**
 * 画像を読み込めなかった（img の error）・読み込み中のまま止まった（stalled）。しばらく出さずに、間をおいて読み直す
 */
export function markBroken(url: string, stalled = false): void {
	if (broken.has(url)) return;

	if (stalled) bumpStall(url);
	listen();
	broken.add(url);
	trimOldest(broken, BROKEN_MAX, forget);
	// 読み込めたあとまたすぐ読み込めなくなるもの（読み直しでは読めても、出すと読めないもの）が
	// 読み直しを繰り返し続けないよう、回数は続きから数える
	const r = retries.get(url) ?? { tries: 0 };
	retries.delete(url);
	retries.set(url, r);
	// 回数を忘れたものは、出さないのもやめる（使っている所がまた読み込んでみる）
	trimOldest(retries, BROKEN_MAX * 2, (u) => broken.delete(u));
	schedule(url, r);
}

/**
 * 出していない画像を、今すぐ使っている所でもう一度読み込んでみる（投稿の画像の「読み込めませんでした」を押したとき）。
 * 読み直しの回数はそのまま（また読み込めなければ markBroken で続きから間をおく）
 */
export function unmarkBroken(url: string): void {
	// 止まったものは、読み直しの Image が止まったままつながっているかもしれないので、目印を変えて別の読み込みにする
	if (stalls.has(url)) bumpStall(url);
	const r = retries.get(url);
	if (r) {
		clearTimeout(r.timer);
		r.timer = undefined;
	}
	broken.delete(url);
}

function schedule(url: string, r: Retry) {
	clearTimeout(r.timer);
	r.timer = undefined;
	if (r.tries >= RETRY_DELAYS.length) return;
	r.timer = setTimeout(() => tryAgain(url), RETRY_DELAYS[r.tries]);
}

function tryAgain(url: string) {
	const r = retries.get(url);
	if (!r || !broken.has(url) || r.probing) return;
	r.timer = undefined;
	// 通信が無いと分かっているときは回数を使わず、戻ったとき（online）に読み直す
	if (globalThis.navigator?.onLine === false) return;
	r.tries++;
	r.probing = true;
	void probe(imageSrc(url)).then((ok) => {
		r.probing = false;
		if (!broken.has(url)) return;
		if (ok) broken.delete(url);
		else schedule(url, r);
	});
}

/**
 * 画面に出さずに読み込んでみる。img と同じく Referer を付けない（付けると断るサーバーがある）。
 * 読み込み中のまま止まったら、PROBE_TIMEOUT で打ち切って読み込めなかったことにする
 */
function probe(url: string): Promise<boolean> {
	return new Promise((resolve) => {
		let img: HTMLImageElement | undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const settle = (ok: boolean) => {
			clearTimeout(timer);
			if (img) {
				img.onload = img.onerror = null;
				// 打ち切ったときは通信もやめる
				if (!ok) img.removeAttribute('src');
			}
			resolve(ok);
		};
		try {
			img = new Image();
			img.referrerPolicy = 'no-referrer';
			img.onload = () => settle(true);
			img.onerror = () => settle(false);
			timer = setTimeout(() => settle(false), PROBE_TIMEOUT);
			img.src = url;
		} catch {
			settle(false);
		}
	});
}

function forget(url: string) {
	clearTimeout(retries.get(url)?.timer);
	retries.delete(url);
}

/** 画面に戻ったときに読み直すのは、前に読み直してからこれだけ経ってから（続けざまにアプリを切り替えたとき用） */
const RESUME_MIN_GAP = 60_000;
let lastResume = 0;

/**
 * 出していない画像を、待たずに今読み直す。
 * 通信が戻ったとき（online）は回数を数え直す。画面に戻ったときは、待っている最中のもの（タイマーのあるもの）はそのままにして、
 * 回数を使い切ったもの・通信が無くて止めていたものだけ1回読み直す
 */
function retryNow(reset: boolean) {
	for (const url of [...broken]) {
		const r = retries.get(url);
		if (!r || r.probing) continue;
		if (!reset && r.timer) continue;
		clearTimeout(r.timer);
		r.timer = undefined;
		if (reset) r.tries = 0;
		tryAgain(url);
	}
}

function onOnline() {
	retryNow(true);
}

function onVisible() {
	if (document.visibilityState !== 'visible') return;
	const now = Date.now();
	if (now - lastResume < RESUME_MIN_GAP) return;
	lastResume = now;
	retryNow(false);
}

function listen() {
	if (listening || typeof window === 'undefined') return;
	listening = true;
	window.addEventListener('online', onOnline);
	document.addEventListener('visibilitychange', onVisible);
}

// ---- 読み込み中のまま止まった画像 ----
// 回線が不安定だと、画像の通信が失敗で終わらずに止まったままになり、error が来ないことがある。
// そのままだと丸が空のまま（代わりの絵にもならない）なので、画面に入ってから STALL_MS 経っても読み込みが終わらない画像は
// markBroken する（代わりの絵にして通信をやめ、あとで読み直す）。
// loading="lazy" の img は画面の近くに来るまで読み込みを始めない（そのあいだも complete は false）ので、
// 数え始めるのは画面に入ってから（Chrome が読み込みを始める距離は画面より広いので、画面に入れば始まっている）

/** 画面に入るのを待っている img → 入ったときに数え始める関数 */
const onEnter = new Map<Element, () => void>();
let io: IntersectionObserver | undefined;

function observer(): IntersectionObserver {
	io ??= new IntersectionObserver((entries) => {
		for (const e of entries) if (e.isIntersecting) onEnter.get(e.target)?.();
	});
	return io;
}

/**
 * img に付ける（`{@attach watchStall(url)}`）。画面に入ってから STALL_MS 経っても load も error も来なければ、
 * 止まったとみなして markBroken(url) する。画面が隠れている間は通信が止まっていることがあるので数えない
 */
export function watchStall(url: string): Attachment<HTMLImageElement> {
	return (img) => {
		if (typeof IntersectionObserver === 'undefined' || img.complete) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const unobserve = () => {
			onEnter.delete(img);
			io?.unobserve(img);
		};
		const stop = () => {
			clearTimeout(timer);
			timer = undefined;
			unobserve();
			img.removeEventListener('load', stop);
			img.removeEventListener('error', stop);
		};
		const check = () => {
			timer = undefined;
			if (img.complete) return stop();
			if (document.visibilityState === 'hidden') {
				timer = setTimeout(check, STALL_MS);
				return;
			}
			stop();
			markBroken(url, true);
		};
		onEnter.set(img, () => {
			unobserve();
			timer ??= setTimeout(check, STALL_MS);
		});
		img.addEventListener('load', stop);
		img.addEventListener('error', stop);
		observer().observe(img);
		return stop;
	};
}
