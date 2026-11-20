import { goto } from '$app/navigation';
import { page } from '$app/state';
import type { TimelineSource } from './timelineSource';

/** タブの上に重ねて開く画面。ブラウザの「戻る」で閉じられるよう履歴に積む */
export type View =
	| { type: 'profile'; pubkey: string }
	| { type: 'thread'; id: string; relays?: string[] }
	| { type: 'search'; query?: string }
	| { type: 'article'; address: string; relays?: string[] }
	| { type: 'channel'; id: string; relays?: string[] }
	/** 投稿（id、時刻 at）の前後のタイムライン */
	| { type: 'around'; id: string; at: number; source: TimelineSource }
	| { type: 'settings' };

export function viewStack(): View[] {
	return page.state.stack ?? [];
}

export function openView(view: View) {
	const stack = [...viewStack(), view];
	void goto(page.url.href, { shallow: true, state: { stack } });
}

export function closeView() {
	if (viewStack().length > 0) history.back();
}
