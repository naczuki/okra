// 重ねて開いた画面が、さらに上に開いた画面の下に隠れているか。
// 下の画面は残しておく（戻ったときにそのまま出すため）が、新着の購読まで続けていると、その画面だけで使うリレー
// （プロフィールの人の書き込みリレーなど）につないだままになり、戻らずに奥へ進むほど接続が増えていた
// （プロフィールを8人分重ねると 37 本。2026-12-22）。隠れて少したったら休ませ、戻ったら抜けた分から再開する
import { getContext, setContext } from 'svelte';
import type { Feed } from '../nostr/feed.svelte';

const KEY = Symbol('covered');

/** 重ねた画面1枚ぶんの囲い（ViewLayer.svelte）から知らせる */
export function setCovered(covered: () => boolean) {
	setContext(KEY, covered);
}

/** 自分のいる画面が下に隠れているか（重ねた画面の中でなければ、いつも false） */
export function getCovered(): () => boolean {
	return getContext<(() => boolean) | undefined>(KEY) ?? (() => false);
}

/** 隠れてから休ませるまでの時間。投稿を開いてすぐ戻る、のたびにつなぎ直さないように */
const PAUSE_AFTER_MS = 30_000;

/** 画面が隠れている間、feeds の新着の購読を休ませる（部品の初期化のときに呼ぶ） */
export function pauseWhenCovered(...feeds: Feed[]) {
	const covered = getCovered();
	$effect(() => {
		if (!covered()) {
			for (const f of feeds) f.pause(false);
			return;
		}
		const timer = setTimeout(() => {
			for (const f of feeds) f.pause(true);
		}, PAUSE_AFTER_MS);
		return () => clearTimeout(timer);
	});
}
