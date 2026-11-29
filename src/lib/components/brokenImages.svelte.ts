// 読み込めなかったアイコンなどの画像。
// 前は一度読み込めないと、その丸はリロードするまでずっと代わりの絵のままだった。
// 回線が不安定なときに一度読み込めなかっただけでもそうなるので（2026-11-29）、間をおいて読み直す。
// 読み直しは画面に出さない Image で試し、読み込めたら外す（使っている所はその場で画像に戻る）。
// 同じ URL はアプリ全体で1つにまとめる（同じ人のアイコンがいくつ並んでいても、読み直しは1回）
import { SvelteSet } from 'svelte/reactivity';
import { trimOldest } from '../nostr/bounded';

/** 読み直すまでの間（1回目、2回目…）。使い切ったら、通信が戻る（online）まで読み直さない */
export const RETRY_DELAYS = [3_000, 10_000, 30_000, 2 * 60_000, 5 * 60_000];
/** 覚えておく URL の数の上限（超えたら古いものから忘れる。忘れた画像は、使っている所がまた読み込んでみる） */
const BROKEN_MAX = 1000;

interface Retry {
	/** 読み直した回数（読み込めたあとも残し、また読み込めなくなったら続きから間を延ばす） */
	tries: number;
	timer?: ReturnType<typeof setTimeout>;
	probing?: boolean;
}

/** 今は出さない画像の URL */
const broken = new SvelteSet<string>();
const retries = new Map<string, Retry>();
let listening = false;

/** この画像を今は出さないか（読み込めなくて、読み直しを待っている） */
export function isBroken(url: string): boolean {
	return broken.has(url);
}

/** 画像を読み込めなかった（img の error）。しばらく出さずに、間をおいて読み直す */
export function markBroken(url: string): void {
	if (broken.has(url)) return;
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
	void probe(url).then((ok) => {
		r.probing = false;
		if (!broken.has(url)) return;
		if (ok) broken.delete(url);
		else schedule(url, r);
	});
}

/** 画面に出さずに読み込んでみる。img と同じく Referer を付けない（付けると断るサーバーがある） */
function probe(url: string): Promise<boolean> {
	return new Promise((resolve) => {
		try {
			const img = new Image();
			img.referrerPolicy = 'no-referrer';
			img.onload = () => resolve(true);
			img.onerror = () => resolve(false);
			img.src = url;
		} catch {
			resolve(false);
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
