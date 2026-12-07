// 覗く TL のユーザーが通報（kind:1984）されているかを、覗く TL のリレーに聞いて覚える。
// 決まりは peek.ts の reportedUsers。確かめ終わるまでは出さない（スパムが一瞬見えないように）
import { SvelteSet } from 'svelte/reactivity';
import { fetchEvents } from './client';
import { PEEK_RELAYS, reportedUsers } from './peek';

/** 確かめ終わったユーザー */
export const reportChecked = new SvelteSet<string>();
/** 通報が多くて出さないユーザー */
export const reportBlocked = new SvelteSet<string>();

const pending = new Set<string>();
const asking = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** まだならまとめて聞きに行く（少し待って、そのあいだに来た分を1回で） */
export function requestReportCheck(pubkey: string): void {
	if (reportChecked.has(pubkey) || asking.has(pubkey) || pending.has(pubkey)) return;
	pending.add(pubkey);
	timer ??= setTimeout(flush, 200);
}

function flush() {
	timer = undefined;
	const batch = [...pending];
	pending.clear();
	for (const pk of batch) asking.add(pk);
	for (let i = 0; i < batch.length; i += 100) void check(batch.slice(i, i + 100));
}

async function check(pubkeys: string[]) {
	let reports: Awaited<ReturnType<typeof fetchEvents>> = [];
	try {
		reports = await fetchEvents({ kinds: [1984], '#p': pubkeys }, { relays: [...PEEK_RELAYS], timeout: 8000 });
	} catch {
		// 聞けなかったときは通報なしとして出す（覗く TL が空のままになるよりよい）
	}
	const blocked = reportedUsers(reports);
	for (const pk of pubkeys) {
		asking.delete(pk);
		if (blocked.has(pk)) reportBlocked.add(pk);
		reportChecked.add(pk);
	}
}
