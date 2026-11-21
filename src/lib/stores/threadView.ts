// スレッド画面の中か。スレッド画面だけで出すもの（一覧（▽）の「リポストの直後の投稿」）に使う。
// スレッド画面が setContext で知らせ、一覧（ReactionSummary）が読む
import { getContext, setContext } from 'svelte';

const KEY = Symbol('thread-view');

/** このコンポーネントの中はスレッド画面だと知らせる */
export function provideThreadView() {
	setContext(KEY, true);
}

/** スレッド画面の中か。コンポーネントの初期化のときに呼ぶ */
export function inThreadView(): boolean {
	return getContext<boolean | undefined>(KEY) ?? false;
}
