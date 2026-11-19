import type { NostrEvent } from '../nostr/types';

// ---- 相対時刻用の時計 ----
export const clock = $state({ now: Math.floor(Date.now() / 1000) });
if (typeof window !== 'undefined') {
	setInterval(() => (clock.now = Math.floor(Date.now() / 1000)), 30_000);
}

export function relativeTime(t: number, now: number): string {
	const d = Math.max(0, now - t);
	if (d < 60) return 'たった今';
	if (d < 3600) return `${Math.floor(d / 60)}分`;
	if (d < 86400) return `${Math.floor(d / 3600)}時間`;
	if (d < 86400 * 7) return `${Math.floor(d / 86400)}日`;
	const date = new Date(t * 1000);
	return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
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
	target: null as NostrEvent | null,
	mode: 'pick' as 'pick' | 'create'
});

export function openPicker(target: NostrEvent, mode: 'pick' | 'create' = 'pick') {
	picker.target = target;
	picker.mode = mode;
}

export function closePicker() {
	picker.target = null;
}
