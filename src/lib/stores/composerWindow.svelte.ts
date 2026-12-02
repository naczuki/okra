/**
 * 投稿欄を別ウィンドウに出す（PC だけ。2026-12-02 にユーザーと決めた）。
 *
 * - ページの投稿欄の「別ウィンドウで開く」で外に出す。出した窓は投稿しても閉じない
 * - 一度外に出したら、窓を ✕ で閉じても次の「投稿」はまた窓で開く（書きかけは消す）。
 *   窓の「画面内に戻す」で、書きかけのままページの投稿欄に戻し、次からもページで開く
 * - 窓のチェック「常に手前」：ほかのアプリより手前に出し続ける（Document Picture-in-Picture。Chrome・Edge 116〜。
 *   使えないブラウザではチェックを出さない）。位置と大きさはブラウザが覚える
 * - 窓のチェック「起動時に開く」：okra を開いたら窓も開く（ブラウザで okra のポップアップを許可しておく）。
 *   常に手前の窓はクリックしないと開けないので、起動時はふつうの窓で開き、okra の画面のどこかを押したら手前の窓に替える
 * - ふつうの窓（window.open）の位置と大きさは okra が覚える
 * - どちらの窓も、中身は okra のページから描く（Svelte の mount）。リレーへの接続は増えず、okra のタブを閉じると一緒に閉じる
 *
 * 窓を開けるのは、クリックなどの操作の中だけ（ブラウザの決まり）。開けなかったときはページの投稿欄で開く
 */
import { mount, unmount } from 'svelte';
import PopoutComposer from '../components/PopoutComposer.svelte';
import { composer, draft, resetDraft, setComposerWindowOpener, target } from './composer.svelte';
import { isDesktop } from './layout.svelte';
import { loadJson, saveJson } from './storage';
import { toast } from './ui.svelte';
import { t } from '../i18n';
import { isDarkTheme } from '../theme';

const KEY = 'okra:composer-window';
const WINDOW_NAME = 'okra-composer';
/** ふつうの窓で開く入れ物のページ（static/compose.html）。about:blank で開くとアドレス欄に about:blank と出るため */
const WINDOW_URL = '/compose.html';

interface Saved {
	popout: boolean;
	ontop: boolean;
	startup: boolean;
	/** ふつうの窓の位置と大きさ（画面上の位置・中の大きさ） */
	x: number | null;
	y: number | null;
	w: number;
	h: number;
}

const DEFAULTS: Saved = { popout: false, ontop: false, startup: false, x: null, y: null, w: 480, h: 360 };
const saved = typeof localStorage === 'undefined' ? DEFAULTS : loadJson<Saved>(KEY, DEFAULTS);

export const composerWindow = $state({
	/** 投稿欄を別ウィンドウで開く（「ページに戻す」まで続く） */
	popout: saved.popout,
	/** 常に手前に出す */
	ontop: saved.ontop,
	/** okra を開いたら窓も開く */
	startup: saved.startup,
	/** 今開いている窓：window＝ふつうの窓、pip＝常に手前の窓 */
	open: null as null | 'window' | 'pip',
	/** 常に手前にしたいが、今はふつうの窓で開いている（起動時など。okra の「投稿」を押すと替える） */
	pinPending: false
});

let bounds = { x: saved.x, y: saved.y, w: saved.w, h: saved.h };

function persist() {
	saveJson(KEY, {
		popout: composerWindow.popout,
		ontop: composerWindow.ontop,
		startup: composerWindow.startup,
		...bounds
	} satisfies Saved);
}

interface DocumentPiP {
	requestWindow(options?: {
		width?: number;
		height?: number;
		/** Chrome の「タブに戻す」ボタンを出さない（Chrome 124〜。古いブラウザでは無視される） */
		disallowReturnToOpener?: boolean;
	}): Promise<Window>;
	readonly window: Window | null;
}
function documentPiP(): DocumentPiP | undefined {
	return (window as Window & { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
}

/** 「常に手前」が使えるブラウザか */
export function pipSupported(): boolean {
	return typeof window !== 'undefined' && !!documentPiP();
}

/** 投稿欄を別ウィンドウに出せるか（PC のときだけ） */
export function canPopout(): boolean {
	return isDesktop();
}

// ---- 開いている窓 ----

let win: Window | null = null;
/** 開いて、入れ物のページを読み込み中のふつうの窓 */
let loading: Window | null = null;
let app: ReturnType<typeof mount> | null = null;
let stops: (() => void)[] = [];
/** こちらから閉じるときの理由（✕ で閉じたときと分ける） */
let closing: 'dock' | 'switch' | 'quiet' | null = null;

/** 窓の中を okra と同じ見た目にする：スタイルシート・<html> の属性（テーマ・文字の設定）を写し、変わったら追う */
function mirrorDocument(w: Window): () => void {
	const doc = w.document;
	doc.title = t.composer.windowTitle();
	if (!doc.querySelector('meta[charset]')) {
		const meta = doc.createElement('meta');
		meta.setAttribute('charset', 'utf-8');
		doc.head.append(meta);
	}

	const copies = new Map<Node, Node>();
	const isStyle = (n: Node): n is HTMLElement =>
		(n instanceof HTMLLinkElement && n.rel === 'stylesheet') || n instanceof HTMLStyleElement;
	const add = (n: Node) => {
		if (!isStyle(n) || copies.has(n)) return;
		const c = doc.importNode(n, true);
		copies.set(n, c);
		doc.head.append(c);
	};
	for (const n of document.head.childNodes) add(n);
	const headObserver = new MutationObserver((records) => {
		for (const r of records) {
			r.addedNodes.forEach(add);
			r.removedNodes.forEach((n) => {
				const c = copies.get(n);
				if (c) (c as ChildNode).remove();
				copies.delete(n);
			});
		}
	});
	headObserver.observe(document.head, { childList: true });

	// テーマ（data-theme）・文字の大きさや書体（style の変数）など。レイアウト用の class は写さない。
	// テーマが「端末の設定」（data-theme なし）のときは、okra の本体でいま出ている明暗を決めて入れる。
	// 常に手前の窓（Chrome）は、端末がライトでも prefers-color-scheme がダークになり、窓だけ真っ黒になったため（2026-12-02）
	const LAYOUT_CLASSES = ['wide', 'nav-right', 'scroll-locked', 'composer-open'];
	const syncRoot = () => {
		const from = document.documentElement;
		const to = doc.documentElement;
		for (const a of [...to.attributes]) if (!from.hasAttribute(a.name)) to.removeAttribute(a.name);
		for (const a of from.attributes) to.setAttribute(a.name, a.value);
		if (!from.dataset.theme) to.dataset.theme = isDarkTheme() ? 'dark' : 'light';
		to.classList.remove(...LAYOUT_CLASSES);
		to.classList.add('composer-window');
	};
	syncRoot();
	const rootObserver = new MutationObserver(syncRoot);
	rootObserver.observe(document.documentElement, { attributes: true });
	const media = window.matchMedia('(prefers-color-scheme: dark)');
	media.addEventListener('change', syncRoot);

	return () => {
		headObserver.disconnect();
		rootObserver.disconnect();
		media.removeEventListener('change', syncRoot);
	};
}

function teardown() {
	for (const stop of stops) stop();
	stops = [];
	if (app) {
		const a = app;
		app = null;
		try {
			void unmount(a);
		} catch {
			// 窓がもう無くても続ける
		}
	}
	win = null;
	composerWindow.open = null;
}

/** 窓が閉じられた（✕・ページに戻す・種類の切り替え） */
function onClosed(w: Window) {
	if (w !== win) return;
	const reason = closing;
	closing = null;
	teardown();
	if (reason) return;
	// ✕ で閉じた：書きかけを消す（返信先・引用も外す）
	composerWindow.pinPending = false;
	resetDraft();
	target.setAll({ reply: null, quotes: [], channel: null });
	composer.label = '';
}

/** 開いた窓に投稿欄を描く */
function attach(w: Window, kind: 'window' | 'pip') {
	if (win && win !== w) {
		const old = win;
		closing = 'switch';
		teardown();
		closing = null;
		try {
			old.close();
		} catch {
			// 閉じられなくても続ける
		}
	}
	win = w;
	composerWindow.open = kind;
	if (kind === 'pip') composerWindow.pinPending = false;

	stops.push(mirrorDocument(w));
	const body = w.document.body;
	body.replaceChildren();
	app = mount(PopoutComposer, { target: body, props: { win: w } });

	const closed = () => onClosed(w);
	w.addEventListener('pagehide', closed);
	stops.push(() => w.removeEventListener('pagehide', closed));

	// okra のタブを閉じたら（再読み込みも）一緒に閉じる
	const closeWithPage = () => {
		closing = 'quiet';
		try {
			w.close();
		} catch {
			// 閉じられなくても続ける
		}
	};
	window.addEventListener('pagehide', closeWithPage);
	stops.push(() => window.removeEventListener('pagehide', closeWithPage));

	// ふつうの窓：位置と大きさを覚える（動かしたことはイベントで分からないので、ときどき見る）。閉じたかどうかも見る
	const timer = setInterval(() => {
		if (w.closed) return closed();
		if (kind !== 'window') return;
		const next = { x: w.screenX, y: w.screenY, w: w.innerWidth, h: w.innerHeight };
		if (next.w < 100 || next.h < 100) return;
		if (next.x !== bounds.x || next.y !== bounds.y || next.w !== bounds.w || next.h !== bounds.h) {
			bounds = next;
			persist();
		}
	}, 1000);
	stops.push(() => clearInterval(timer));
}

/** 読み込み中の窓をやめる */
function dropLoading() {
	const w = loading;
	loading = null;
	if (!w) return;
	if (!win) composerWindow.open = null;
	try {
		w.close();
	} catch {
		// 閉じられなくても続ける
	}
}

/**
 * ふつうの窓を開く。開けなければ false（ポップアップが止められたなど）。
 * 入れ物のページ（WINDOW_URL）を読み込んでから描く。読み込めないまま 5 秒たったら、そのまま描く
 */
function openNormal(): boolean {
	const features = [`popup`, `width=${bounds.w}`, `height=${bounds.h}`];
	if (bounds.x !== null && bounds.y !== null) features.push(`left=${bounds.x}`, `top=${bounds.y}`);
	let w: Window | null = null;
	try {
		w = window.open(WINDOW_URL, WINDOW_NAME, features.join(','));
	} catch {
		w = null;
	}
	if (!w) return false;
	const opened = w;
	loading = opened;
	// ページの投稿欄を出さないよう、読み込み中も窓で開いていることにする
	composerWindow.open = composerWindow.open ?? 'window';
	const started = performance.now();
	const check = () => {
		if (loading !== opened) return;
		if (opened.closed) {
			loading = null;
			if (!win) composerWindow.open = null;
			return;
		}
		let ready = false;
		try {
			ready = opened.location.href !== 'about:blank' && opened.document.readyState === 'complete';
		} catch {
			// 読み込みの途中で見えないことがある
		}
		if (!ready && performance.now() - started < 5000) {
			setTimeout(check, 50);
			return;
		}
		loading = null;
		try {
			attach(opened, 'window');
		} catch {
			// 描けなかった：窓を閉じてページの投稿欄で開く
			try {
				opened.close();
			} catch {
				// 閉じられなくても続ける
			}
			if (!win) {
				composerWindow.open = null;
				composer.open = true;
			}
		}
	};
	check();
	return true;
}

/**
 * 常に手前の窓を開く。開くのは後から（Promise）なので、すぐには分からない。
 * 開けなかったら onFail を呼ぶ
 */
function openPiP(onFail: () => void): boolean {
	const pip = documentPiP();
	if (!pip) return false;
	try {
		pip.requestWindow({ width: 480, height: 360, disallowReturnToOpener: true }).then(
			(w) => attach(w, 'pip'),
			() => onFail()
		);
	} catch {
		return false;
	}
	return true;
}

/** 開いている窓を前に出し、入力欄へ */
function focusWindow() {
	try {
		(win ?? loading)?.focus();
	} catch {
		// 前に出せなくても続ける
	}
	draft.focusRequest++;
}

/** 常に手前の窓が開けなかった：ふつうの窓に替えられないので、ページの投稿欄で開く */
function pipFailed() {
	if (win) return;
	composer.open = true;
	draft.focusRequest++;
}

/**
 * 投稿ボタン・リプライなどから（クリックの中で呼ばれる）。外に出す設定なら窓を開く・前に出して true。
 * ページの投稿欄で開くときは false
 */
function openFromClick(): boolean {
	if (!composerWindow.popout || !canPopout()) return false;
	const wantPiP = composerWindow.ontop && pipSupported();
	if (loading && !win) {
		focusWindow();
		return true;
	}
	if (win) {
		// 起動時にふつうの窓で開いていて、常に手前にしたい：今のクリックで手前の窓に替える
		if (wantPiP && composerWindow.open === 'window') {
			if (openPiP(() => focusWindow())) return true;
		}
		focusWindow();
		return true;
	}
	if (wantPiP) return openPiP(pipFailed);
	return openNormal();
}

setComposerWindowOpener(openFromClick);

/**
 * 常に手前にしたいが、ふつうの窓で開いている（起動時など）：okra の画面のどこかをクリックしたら（キーを押しても）、その場で手前の窓に替える。
 * 手前の窓は okra のタブの中の操作がないと開けない（小さい窓の中のクリックは数えてもらえない）ため（2026-12-02 にユーザーと決めた）。
 * クリックそのものは止めない
 */
function pinOnInteraction(e: Event) {
	if (!composerWindow.pinPending || composerWindow.open !== 'window' || !win || loading) return;
	if (e instanceof KeyboardEvent && (e.key === 'Escape' || e.isComposing)) return; // Esc は操作に数えられない
	openPiP(() => {});
}
if (typeof window !== 'undefined') {
	window.addEventListener('click', pinOnInteraction, true);
	window.addEventListener('keydown', pinOnInteraction, true);
}

// ---- 画面から ----

/** ページの投稿欄の「別ウィンドウで開く」 */
export function popOut() {
	composerWindow.popout = true;
	persist();
	const opened = composerWindow.ontop && pipSupported() ? openPiP(pipFailed) : openNormal();
	if (!opened) {
		toast(t.composer.toastWindowFailed, true);
		return;
	}
	composer.open = false;
}

/** 窓の「画面内に戻す」：書きかけのままページの投稿欄に戻す。次からもページで開く */
export function dock() {
	composerWindow.popout = false;
	composerWindow.pinPending = false;
	persist();
	dropLoading();
	const w = win;
	closing = 'dock';
	teardown();
	closing = null;
	try {
		w?.close();
	} catch {
		// 閉じられなくても続ける
	}
	composer.open = true;
	try {
		window.focus();
	} catch {
		// 前に出せなくても続ける
	}
	draft.focusRequest++;
}

/** 窓の中の Esc：okra の本体へ戻る（窓は開いたまま。フォーカスは本体で前にあった場所） */
export function focusPage() {
	try {
		window.focus();
	} catch {
		// 前に出せなくても続ける
	}
}

/** 窓のチェック「常に手前」 */
export function setOnTop(on: boolean) {
	composerWindow.ontop = on;
	persist();
	if (!win) return;
	if (on && composerWindow.open === 'window') {
		// 手前の窓を開くにはクリックが要る。窓の中のクリックで開けるかは試してみる（開けなければ、okra の「投稿」を押したときに替える）
		const ok = openPiP(() => (composerWindow.pinPending = true));
		if (!ok) composerWindow.pinPending = true;
	} else if (!on && composerWindow.open === 'pip') {
		// ふつうの窓に替える。開けなければ手前の窓のまま
		if (!openNormal()) toast(t.composer.toastNormalWindowFailed, true);
	} else if (!on) {
		composerWindow.pinPending = false;
	}
}

/** 窓のチェック「起動時に開く」 */
export function setStartup(on: boolean) {
	composerWindow.startup = on;
	persist();
}

/** okra を開いたとき（ログインして読み込みが済んだら）：「起動時に開く」なら、ふつうの窓で開く */
export function openAtStartup() {
	if (!composerWindow.popout || !composerWindow.startup || !canPopout() || win) return;
	if (!openNormal()) {
		toast(t.composer.toastPopupBlocked, true);
		return;
	}
	composerWindow.pinPending = composerWindow.ontop && pipSupported();
}

/** ログアウトしたとき：窓を閉じる（書きかけは呼ぶ側で消す） */
export function closeComposerWindow() {
	dropLoading();
	const w = win;
	if (!w) return;
	closing = 'quiet';
	teardown();
	closing = null;
	try {
		w.close();
	} catch {
		// 閉じられなくても続ける
	}
}
