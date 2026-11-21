// 投稿がどのタイムラインに出ているか（「前後のタイムライン」をどのタイムラインで出すかに使う）。
// タブ・画面が setContext で知らせ、投稿（Note）が読む。知らせていない所（通知・スレッド・検索など）はホーム
import { getContext, setContext } from 'svelte';

export type TimelineSource =
	| { type: 'home' }
	/** relays が空なら読み込みリレー全部（グローバルタブと同じ） */
	| { type: 'global'; relays: string[] }
	/** フォローセット（kind:30000）の d タグ */
	| { type: 'list'; d: string }
	/** その人の投稿。relays はその人の書き込みリレー（NIP-65） */
	| { type: 'profile'; pubkey: string; relays: string[] }
	/**
	 * その人のホーム（プロフィール画面の「TL」タブ）。フォローしている人はその人のフォロー一覧（kind:3）、
	 * relays はその人の読み込みリレー（NIP-65。空なら自分の読み込みリレー）
	 */
	| { type: 'userHome'; pubkey: string; relays: string[] }
	| { type: 'channel'; id: string; relays: string[] };

const KEY = Symbol('timeline-source');

/** このコンポーネントの中に出す投稿が、どのタイムラインのものかを知らせる（そのときの値を返す関数で渡す） */
export function provideTimelineSource(get: () => TimelineSource) {
	setContext(KEY, get);
}

/** 投稿が出ているタイムライン。コンポーネントの初期化のときに呼び、返った関数を使うときに呼ぶ */
export function timelineSourceGetter(): () => TimelineSource {
	return getContext<(() => TimelineSource) | undefined>(KEY) ?? (() => ({ type: 'home' }));
}
