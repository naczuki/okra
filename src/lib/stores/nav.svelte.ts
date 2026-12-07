import { goto } from '$app/navigation';
import { page } from '$app/state';
import { parseAddress } from '../nostr/article';
import { eventCache } from '../nostr/cache.svelte';
import { relayHint } from '../nostr/client';
import { RELEASE_KIND } from '../nostr/release';
import { pathOfPointer, pointerFromPath, type Pointer } from '../nostr/links';
import type { TimelineSource } from './timelineSource';
import { auth } from './auth.svelte';
import { PEEK_PATH } from './guest.svelte';

/** タブの上に重ねて開く画面。ブラウザの「戻る」で閉じられるよう履歴に積む */
export type View =
	/** relays はその人の投稿がありそうなリレー（nprofile のヒント・その人のイベントを受け取ったリレー） */
	| { type: 'profile'; pubkey: string; relays?: string[] }
	/** author は投稿の作者（分かれば。見つからないときに作者の書き込みリレーも探す） */
	| { type: 'thread'; id: string; relays?: string[]; author?: string }
	/**
	 * entry は検索ごとの見分け（その検索の入力・結果を searchState に取っておく）。steps はこの検索画面の中で積んだ検索の数。
	 * 別の条件で検索し直すたびに履歴に積み、「戻る」で前の検索に戻す（2026-12-02 にユーザーと決めた）。
	 * saved は保存した検索のタブから開いたとき（その条件を入れて検索する）
	 */
	| { type: 'search'; query?: string; entry?: number; steps?: number }
	| { type: 'article'; address: string; relays?: string[] }
	/** アプリのリリース（kind:30063） */
	| { type: 'release'; address: string; relays?: string[] }
	| { type: 'channel'; id: string; relays?: string[] }
	/** 投稿（id、時刻 at）の前後のタイムライン */
	| { type: 'around'; id: string; at: number; source: TimelineSource }
	/** 1つのリレーのタイムライン */
	| { type: 'relay'; url: string }
	/** その人のフォロー一覧（NIP-02 kind:3）。自分のものなら「編集」でまとめて外せる */
	| { type: 'follows'; pubkey: string; relays?: string[] }
	/** 自分のプロフィール（kind:0）の編集 */
	| { type: 'profile-edit' }
	/**
	 * 記事（長文記事 kind:30023）を書く。draft は下書きの見分け（新しく書くときも開く前に決める）、
	 * address は書き直す公開済みの自分の記事（kind:pubkey:d）
	 */
	| { type: 'article-edit'; draft?: string; address?: string }
	/** 自分が作ったチャンネル（NIP-28）の名前・説明・画像の編集 */
	| { type: 'channel-edit'; id: string; relays?: string[] }
	/** section は開いてそこまで送る設定の項目（自分のリレー一覧の「リレーを設定」から） */
	| { type: 'settings'; section?: 'relays' }
	/** ログイン中に /nozoku を開いたとき：のぞく TL（「いまの日本語 Nostr」）を重ねて出す（12-07 案C） */
	| { type: 'peek' };

/**
 * 重ねて開いている画面。履歴の状態（page.state）に積んである。
 * 状態が無いとき（/nevent1… などの URL を直接開いた・再読み込みした）は、URL の ID の画面を1つ開いていることにする
 */
export function viewStack(): View[] {
	const stack = page.state.stack;
	if (stack) return stack;
	// ログインしていなければ /nozoku はのぞく画面そのもの（Main.svelte）。ログイン中は重ねた画面で出す
	if (page.url.pathname === PEEK_PATH) return auth.pubkey ? [{ type: 'peek' }] : [];
	const pointer = pointerFromPath(page.url.pathname);
	const view = pointer ? viewOfPointer(pointer) : undefined;
	return view ? [view] : [];
}

/**
 * naddr で開く画面（長文記事 kind:30023・アプリのリリース kind:30063・プロフィール kind:0）。ほかの種類は undefined。
 * プロフィールは d を空にした naddr（NIP-19）で指されることがある（lumilumi の引用など）
 */
export function viewOfAddress(address: string, relays?: string[]): View | undefined {
	const kind = address.slice(0, address.indexOf(':'));
	if (kind === '0') {
		const a = parseAddress(address);
		if (a) return { type: 'profile', pubkey: a.pubkey, relays: relays?.length ? relays : undefined };
	}
	if (kind === '30023') return { type: 'article', address, relays };
	if (kind === String(RELEASE_KIND)) return { type: 'release', address, relays };
	return undefined;
}

/**
 * ID（npub・nevent・naddr など）で開く画面。開けない種類（naddr の記事・リリース以外）は undefined。
 * nevent の kind が分からないものはスレッドで開き、取れてからチャンネル・記事なら開き直す（ThreadView）
 */
export function viewOfPointer(p: Pointer): View | undefined {
	switch (p.type) {
		case 'profile':
			return { type: 'profile', pubkey: p.pubkey, relays: p.relays.length ? p.relays : undefined };
		case 'event':
			if (p.kind === 40) return { type: 'channel', id: p.id, relays: p.relays };
			return { type: 'thread', id: p.id, relays: p.relays, author: p.author };
		case 'address':
			return viewOfAddress(`${p.kind}:${p.pubkey}:${p.identifier}`, p.relays);
	}
}

/** 画面の ID（URL のパスにするもの）。検索・設定などは無し */
function pointerOfView(view: View): Pointer | undefined {
	const hints = (id: string, relays?: string[]) =>
		relays?.length ? relays : [relayHint(id)].filter(Boolean);
	switch (view.type) {
		case 'profile':
			return { type: 'profile', pubkey: view.pubkey, relays: view.relays ?? [] };
		case 'thread': {
			const e = eventCache.get(view.id);
			return {
				type: 'event',
				id: view.id,
				relays: hints(view.id, view.relays),
				author: view.author ?? e?.pubkey,
				kind: e?.kind
			};
		}
		case 'channel':
			return { type: 'event', id: view.id, relays: hints(view.id, view.relays), kind: 40 };
		case 'article':
		case 'release': {
			const a = parseAddress(view.address);
			return a ? { type: 'address', ...a, relays: view.relays ?? [] } : undefined;
		}
		default:
			return undefined;
	}
}

/**
 * 画面を重ねたときのアドレス欄（ほかのクライアントと同じ /npub1… /nevent1… /naddr1…）。
 * 一番上から順に見て、ID のある画面のもの。どれにも無ければ /
 */
export function pathOfStack(stack: View[]): string {
	for (let i = stack.length - 1; i >= 0; i--) {
		if (stack[i].type === 'peek') return PEEK_PATH;
		const p = pointerOfView(stack[i]);
		if (p) return pathOfPointer(p);
	}
	return '/';
}

/** 画面の見分け（同じ数だけ重ねたまま一番上を入れ替えたときも作り直すため） */
export function viewKey(view: View): string {
	switch (view.type) {
		case 'profile':
			return `profile:${view.pubkey}`;
		case 'follows':
			return `follows:${view.pubkey}`;
		case 'thread':
		case 'channel':
		case 'channel-edit':
		case 'around':
			return `${view.type}:${view.id}`;
		case 'article':
		case 'release':
			return `${view.type}:${view.address}`;
		case 'relay':
			return `relay:${view.url}`;
		case 'article-edit':
			return `article-edit:${view.draft ?? view.address ?? ''}`;
		case 'search':
		case 'settings':
		case 'profile-edit':
		case 'peek':
			return view.type;
	}
}

/** このアプリが積んだ履歴の数（戻ってもアプリから出ない数） */
function depth(): number {
	return page.state.depth ?? 0;
}

/**
 * 戻り始めた（history.go を呼んだ）ときの履歴の状態。戻り終わると page.state は別のものになる。
 * history.go はすぐには戻らず、戻り終わるまで page.state（depth）は前のまま。その間にもう一度閉じると、
 * 同じ数をもう一度戻ってしまい、okra より前のページ（ブラウザの新しいタブ・リンク元のページ）まで出てしまう。
 * ヘッダーのアプリ名は、Header とタブの show の両方から closeAllViews を呼ぶので、1回押しただけでこうなっていた
 */
let goingBackFrom: App.PageState | undefined;

/** 戻っている途中か（戻り始めたときの状態のままか） */
function goingBack(): boolean {
	return goingBackFrom !== undefined && goingBackFrom === page.state;
}

function goBack(delta: number) {
	goingBackFrom = page.state;
	history.go(-delta);
}

/**
 * 投稿の中の okra 自身のリンク（https://（okra のドメイン）/nozoku・/npub1… など）を、新しいタブではなくこの画面の中で開く。
 * 新しいタブだとログインの復元（拡張機能・リモート署名の返事）を待つ間ずっと「読み込み中」になり、
 * 返事が来ないとそのまま止まっていた（12-07 /nozoku のリンクで）。開けたら true（呼ぶ側はリンクの既定の動きを止める）
 */
export function openOkraLink(url: string): boolean {
	let target: URL;
	try {
		target = new URL(url, location.href);
	} catch {
		return false;
	}
	if (target.origin !== location.origin) return false;
	if (target.pathname === PEEK_PATH) {
		if (auth.pubkey) openView({ type: 'peek' });
		else void goto(PEEK_PATH);
		return true;
	}
	const pointer = pointerFromPath(target.pathname);
	const view = pointer ? viewOfPointer(pointer) : undefined;
	if (!view) return false;
	openView(view);
	return true;
}

export function openView(view: View) {
	const stack = [...viewStack(), view];
	void goto(pathOfStack(stack), { shallow: true, state: { stack, depth: depth() + 1 } });
}

/** 一番上の画面を入れ替えて、履歴に積む（「戻る」で入れ替える前に戻る。検索をし直したとき） */
export function pushView(view: View) {
	const stack = [...viewStack().slice(0, -1), view];
	void goto(pathOfStack(stack), { shallow: true, state: { stack, depth: depth() + 1 } });
}

/** 一番上の画面を入れ替える（履歴は増やさない） */
export function replaceView(view: View) {
	const stack = [...viewStack().slice(0, -1), view];
	void goto(pathOfStack(stack), { shallow: true, replace: true, state: { stack, depth: depth() } });
}

/** URL を直接開いた画面：戻るとこのアプリから出てしまうので、履歴を増やさずにホームにする */
function replaceWithHome() {
	void goto('/', { shallow: true, replace: true, state: { stack: [], depth: 0 } });
}

/**
 * 一番上の画面を閉じる（1つ戻る）。whole なら、その画面の中で積んだ履歴（検索画面で検索し直した分）もまとめて戻って、
 * 画面ごと閉じる（ヘッダーの検索アイコンで閉じたとき）
 */
export function closeView(whole = false) {
	if (goingBack()) return;
	const d = depth();
	if (d > 0) {
		const top = viewStack().at(-1);
		const steps = whole && top?.type === 'search' ? (top.steps ?? 0) : 0;
		goBack(Math.min(1 + steps, d));
	} else if (viewStack().length > 0) {
		replaceWithHome();
	}
}

/** 重ねた画面を全部閉じる（ヘッダーのアプリ名・下のタブの見出しを押したとき） */
export function closeAllViews() {
	if (goingBack()) return;
	const stack = viewStack();
	if (stack.length === 0) return;
	const d = depth();
	if (d === 0) {
		replaceWithHome();
		return;
	}
	// 一番下に URL を直接開いた画面があれば、そこまで戻ってからホームにする
	if (stack.length > d) {
		window.addEventListener('popstate', () => setTimeout(replaceWithHome, 0), { once: true });
	}
	goBack(d);
}
