// 覗く TL（「いまの日本語 Nostr」）の中か。中では投稿の画像・動画をぼかし、押すまで見せない
// （nostter の「パブリック」と同じ。荒れたときにいちばん困るのは、目に飛び込んでくる画像なので）。
// PeekTimeline が setContext で知らせ、Media が読む
import { getContext, setContext } from 'svelte';

const KEY = Symbol('peek-blur');

export function providePeekBlur() {
	setContext(KEY, true);
}

/** コンポーネントの初期化のときに呼ぶ */
export function inPeekBlur(): boolean {
	return getContext<boolean | undefined>(KEY) ?? false;
}
