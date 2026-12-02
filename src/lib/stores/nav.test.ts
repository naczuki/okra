// 重ねた画面を閉じる：history.go が戻り終わる前にもう一度閉じても、okra より前のページまで戻らないか。naddr で開く画面の種類も
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pointer } from '../nostr/links';

// ブラウザの履歴の代わり。history.go は、ブラウザと同じくすぐには戻らず、あとで（setTimeout）戻って popstate を出す。
// 続けて呼ぶと、そのたびに今いるところから数えて戻る（Chromium で確かめた動き）
const h = vi.hoisted(() => {
	type Entry = { path: string; state: App.PageState; outside?: boolean };
	const browser = {
		entries: [] as Entry[],
		index: 0,
		popstate: [] as (() => void)[],
		/** okra より前のページまで戻った（ブラウザではここで okra が閉じる） */
		left: false
	};
	const page = { state: {} as App.PageState, url: new URL('https://okra.test/') };
	function show() {
		const e = browser.entries[browser.index];
		page.state = e.state;
		page.url = new URL(e.path, 'https://okra.test/');
	}
	return { browser, page, show };
});

vi.mock('$app/state', () => ({ page: h.page }));
vi.mock('$app/navigation', () => ({
	goto: async (path: string, opts: { replace?: boolean; state: App.PageState }) => {
		const { browser } = h;
		const entry = { path, state: opts.state };
		if (opts.replace) browser.entries[browser.index] = entry;
		else {
			browser.entries = [...browser.entries.slice(0, browser.index + 1), entry];
			browser.index++;
		}
		h.show();
	}
}));
vi.mock('../nostr/client', () => ({ relayHint: () => '' }));
vi.mock('../nostr/cache.svelte', () => ({ eventCache: new Map() }));

const { closeAllViews, closeView, openView, pathOfStack, pushView, viewOfPointer } = await import('./nav.svelte');
const { pointerFromPath } = await import('../nostr/links');

const PK = '7e7e9c42a91bfef19fa929e5fda1b72e0ebc1a4c1141673e2794234d86addf4e';

/** 前のページ（ブラウザの新しいタブ・リンク元）→ okra（path）の順に開いたところ */
function start(path = '/') {
	h.browser.entries = [
		{ path: '/before', state: {}, outside: true },
		{ path, state: {} }
	];
	h.browser.index = 1;
	h.browser.popstate = [];
	h.browser.left = false;
	h.show();
}

/** 戻り終わるのを待つ */
const settle = () => vi.runAllTimersAsync();
const current = () => h.browser.entries[h.browser.index];
const left = () => h.browser.left;

function go(delta: number) {
	setTimeout(() => {
		const { browser } = h;
		const next = Math.min(Math.max(browser.index + delta, 0), browser.entries.length - 1);
		if (next === browser.index) return;
		browser.index = next;
		if (browser.entries[next].outside) {
			browser.left = true;
			return;
		}
		h.show();
		const listeners = browser.popstate;
		browser.popstate = [];
		listeners.forEach((l) => l());
	}, 0);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('history', { go, back: () => go(-1) });
	vi.stubGlobal('window', {
		addEventListener: (type: string, listener: () => void) => {
			if (type === 'popstate') h.browser.popstate.push(listener);
		}
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('closeAllViews', () => {
	it('ヘッダーのアプリ名（Header とタブの show の2か所から呼ぶ）でも、okra の最初の画面までしか戻らない', async () => {
		start();
		openView({ type: 'profile', pubkey: PK });
		openView({ type: 'settings' });
		closeAllViews();
		closeAllViews();
		await settle();
		expect(left()).toBe(false);
		expect(current().path).toBe('/');
		expect(h.page.state.stack ?? []).toEqual([]);
	});

	it('戻り終わったあとは、また閉じられる', async () => {
		start();
		openView({ type: 'settings' });
		closeAllViews();
		await settle();
		openView({ type: 'search' });
		closeAllViews();
		closeAllViews();
		await settle();
		expect(current().path).toBe('/');
		expect(h.page.state.stack ?? []).toEqual([]);
	});

	it('URL を直接開いた画面（/npub1…）の上に重ねていても、2回呼んでホームになる（前のページへは出ない）', async () => {
		start('/npub10elfcs4fr0l0r8af98jlmgdh9c8tcxjvz9qkw038js35mp4dma8qzvjptg');
		openView({ type: 'settings' });
		closeAllViews();
		closeAllViews();
		await settle();
		expect(left()).toBe(false);
		expect(current().path).toBe('/');
		expect(h.page.state).toEqual({ stack: [], depth: 0 });
	});
});

describe('closeView', () => {
	it('戻るボタンを続けて押しても、okra から出ない', async () => {
		start();
		openView({ type: 'settings' });
		closeView();
		closeView();
		await settle();
		expect(left()).toBe(false);
		expect(current().path).toBe('/');
	});

	it('1つずつ戻り終わってから押せば、重ねた数だけ閉じられる', async () => {
		start();
		openView({ type: 'profile', pubkey: PK });
		openView({ type: 'settings' });
		closeView();
		await settle();
		expect(h.page.state.stack?.map((v) => v.type)).toEqual(['profile']);
		closeView();
		await settle();
		expect(current().path).toBe('/');
	});
});

describe('naddr で開く画面', () => {
	const pointer = (kind: number): Pointer => ({
		type: 'address',
		kind,
		pubkey: PK,
		identifier: 'io.example.app@1.0.0',
		relays: ['wss://relay.example.com']
	});

	it('長文記事（kind:30023）は記事、アプリのリリース（kind:30063）はリリースの画面', () => {
		expect(viewOfPointer(pointer(30023))).toEqual({
			type: 'article',
			address: `30023:${PK}:io.example.app@1.0.0`,
			relays: ['wss://relay.example.com']
		});
		expect(viewOfPointer(pointer(30063))).toEqual({
			type: 'release',
			address: `30063:${PK}:io.example.app@1.0.0`,
			relays: ['wss://relay.example.com']
		});
	});

	it('ほかの種類は開けない', () => {
		expect(viewOfPointer(pointer(30030))).toBeUndefined();
		expect(viewOfPointer(pointer(32267))).toBeUndefined();
	});

	it('リリースの画面のアドレス欄は naddr で、その URL を開き直すとリリースの画面に戻る', () => {
		const view = viewOfPointer(pointer(30063));
		const path = pathOfStack(view ? [view] : []);
		expect(path).toMatch(/^\/naddr1/);
		const back = pointerFromPath(path);
		expect(back && viewOfPointer(back)).toEqual(view);
	});
});

describe('検索し直して積んだ履歴', () => {
	/** 検索画面を開いて、2回検索し直したところ（検索3回分） */
	function searchTwice() {
		start();
		openView({ type: 'search' });
		pushView({ type: 'search', entry: 1, steps: 1 });
		pushView({ type: 'search', entry: 2, steps: 2 });
	}

	it('戻るボタン（closeView）は1つ前の検索に戻る', async () => {
		searchTwice();
		closeView();
		await settle();
		expect(h.page.state.stack).toEqual([{ type: 'search', entry: 1, steps: 1 }]);
	});

	it('ヘッダーの検索アイコン（closeView(true)）は、検索し直した分もまとめて閉じる', async () => {
		searchTwice();
		closeView(true);
		closeView(true);
		await settle();
		expect(left()).toBe(false);
		expect(current().path).toBe('/');
		expect(h.page.state.stack ?? []).toEqual([]);
	});

	it('下に別の画面があれば、その画面に戻る', async () => {
		start();
		openView({ type: 'profile', pubkey: PK });
		openView({ type: 'search' });
		pushView({ type: 'search', entry: 1, steps: 1 });
		closeView(true);
		await settle();
		expect(h.page.state.stack?.map((v) => v.type)).toEqual(['profile']);
	});

	it('アプリ名（closeAllViews）は全部閉じる', async () => {
		searchTwice();
		closeAllViews();
		await settle();
		expect(left()).toBe(false);
		expect(h.page.state.stack ?? []).toEqual([]);
	});
});
