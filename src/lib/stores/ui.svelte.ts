import type { NostrEvent } from '../nostr/types';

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
	const id = ++toastId;
	toasts.push({ id, text, error });
	setTimeout(() => {
		const i = toasts.findIndex((t) => t.id === id);
		if (i >= 0) toasts.splice(i, 1);
	}, error ? 6000 : 3000);
}

export function errorText(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

// ---- リアクションピッカー ----
export const picker = $state({
	open: false,
	/** リアクションする相手（purpose が 'default' のときは null） */
	target: null as NostrEvent | null,
	mode: 'pick' as 'pick' | 'create',
	/** react＝リアクションを送る、default＝デフォルトのリアクションを選ぶ */
	purpose: 'react' as 'react' | 'default'
});

export function openPicker(target: NostrEvent, mode: 'pick' | 'create' = 'pick') {
	picker.target = target;
	picker.mode = mode;
	picker.purpose = 'react';
	picker.open = true;
}

/** 設定画面から：デフォルトのリアクションを選ぶ */
export function openDefaultReactionPicker() {
	picker.target = null;
	picker.mode = 'pick';
	picker.purpose = 'default';
	picker.open = true;
}

export function closePicker() {
	picker.open = false;
	picker.target = null;
}
