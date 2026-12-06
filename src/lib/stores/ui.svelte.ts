import type { CustomEmoji, NostrEvent } from '../nostr/types';
import { t } from '../i18n';
import { blockIfReadOnly, readOnlyQuiet } from './readOnly';

// ---- 時刻表示用の時計（日付が変わったら表示を「月/日」付きに切り替える） ----
export const clock = $state({ now: Math.floor(Date.now() / 1000) });
if (typeof window !== 'undefined') {
	setInterval(() => (clock.now = Math.floor(Date.now() / 1000)), 30_000);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * 時刻の表示（絶対時刻、端末の時刻）。
 * 今日は「22:16」、今年は「11/20 22:16」、それより前（や先）の年は「2025/11/20 22:16」
 */
export function absoluteTime(t: number, now: number): string {
	const date = new Date(t * 1000);
	const today = new Date(now * 1000);
	const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
	const md = `${date.getMonth() + 1}/${date.getDate()}`;
	if (date.getFullYear() !== today.getFullYear()) return `${date.getFullYear()}/${md} ${hm}`;
	if (date.getMonth() !== today.getMonth() || date.getDate() !== today.getDate()) return `${md} ${hm}`;
	return hm;
}

export function fullTime(t: number): string {
	return new Date(t * 1000).toLocaleString('ja-JP');
}

// ---- トースト ----
export const toasts = $state<{ id: number; text: string; error?: boolean }[]>([]);
let toastId = 0;

export function toast(text: string, error = false) {
	// 見るだけで止めた操作は案内を出してあるので、エラーのトーストは重ねない（readOnly.ts）
	if (error && readOnlyQuiet()) return;
	const id = ++toastId;
	toasts.push({ id, text, error });
	setTimeout(() => {
		const i = toasts.findIndex((t) => t.id === id);
		if (i >= 0) toasts.splice(i, 1);
	}, error ? 6000 : 3000);
}

/**
 * エラーを画面に出す文にする。nostr-login の NIP-46 の時間切れ（Nip46Error、code が TIMEOUT）・
 * キーストアに接続の許可が無いとき（「no permission」）・キャンセルは日本語にする
 */
export function errorText(e: unknown): string {
	if (!(e instanceof Error)) return String(e);
	if (e.name === 'Nip46Error' && (e as Error & { code?: unknown }).code === 'TIMEOUT')
		return t.errors.keystoreTimeout;
	if (e.name === 'Nip46Error' && /no permission/i.test(e.message))
		return t.errors.keystoreNoPermission;
	if (e.message === 'Cancelled by user') return t.errors.cancelled;
	return e.message;
}

// ---- リアクションピッカー ----
export const picker = $state({
	open: false,
	/** リアクションする相手（purpose が 'default' のときは null） */
	target: null as NostrEvent | null,
	mode: 'pick' as 'pick' | 'create',
	/** react＝リアクションを送る、default＝デフォルトのリアクションを選ぶ、post＝投稿画面の本文に絵文字を入れる */
	purpose: 'react' as 'react' | 'default' | 'post',
	/** purpose が post のとき：選んだ（作った）カスタム絵文字を本文に入れる */
	onPost: null as ((emoji: CustomEmoji) => void) | null,
	/** どこに出すか：main＝okra のページ、popout＝別ウィンドウに出した投稿欄（src/lib/stores/composerWindow.svelte.ts） */
	where: 'main' as 'main' | 'popout'
});

export function openPicker(target: NostrEvent, mode: 'pick' | 'create' = 'pick') {
	if (blockIfReadOnly('reaction')) return;
	picker.target = target;
	picker.mode = mode;
	picker.purpose = 'react';
	picker.onPost = null;
	picker.where = 'main';
	picker.open = true;
}

/**
 * 投稿画面から：カスタム絵文字を選んで（または作って）本文に入れる。
 * リアクションのピッカーをそのまま使い、端末の絵文字と文字の入力欄は出さない
 */
export function openPostEmojiPicker(onPost: (emoji: CustomEmoji) => void, where: 'main' | 'popout' = 'main') {
	picker.target = null;
	picker.mode = 'pick';
	picker.purpose = 'post';
	picker.onPost = onPost;
	picker.where = where;
	picker.open = true;
}

/** 設定画面から：デフォルトのリアクションを選ぶ */
export function openDefaultReactionPicker() {
	picker.target = null;
	picker.mode = 'pick';
	picker.purpose = 'default';
	picker.onPost = null;
	picker.where = 'main';
	picker.open = true;
}

export function closePicker() {
	picker.open = false;
	picker.target = null;
	picker.onPost = null;
}
