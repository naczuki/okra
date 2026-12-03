// 通知を受け取る範囲（設定の「通知を受け取る範囲」）。範囲の外のユーザーからの通知は、通知タブにもホームTLにも出さない。
//
// 「フォローのフォローまで」のときは、フォローしているユーザー全員のフォロー一覧（kind:3）を取ってきて、
// そこに出てくるユーザーを集める。人数が多いと大きくなるので端末には保存せず、開くたびに取り直す。
// 取れるまでの間は、フォローしているユーザーからの通知だけが出る（届いた分から順に広がる）。
import { streamEvents } from './client';
import { chunkAuthors } from './feed.svelte';
import { FOLLOW_LIST_KIND, followsOf } from './followlist';
import { classify, inNotificationScope } from './notifications';
import { session } from './session.svelte';
import type { NostrEvent } from './types';
import { settings } from '../stores/settings.svelte';

/** version はフォローのフォローが増えるたびに上がる（表示を作り直す合図） */
export const notificationScopeState = $state({ version: 0, loading: false });

// 中身が大きくなるので $state にはしない（version で知らせる）
let fof = new Set<string>();
let loadedFor = '';
let controller: AbortController | undefined;

let followSet = new Set<string>();
let followSource: string[] = [];
function follows(): ReadonlySet<string> {
	if (session.follows !== followSource) {
		followSource = session.follows;
		followSet = new Set(followSource);
	}
	return followSet;
}

/** フォローしているユーザーのフォロー一覧を取ってくる。同じフォロー一覧で取り終えていれば何もしない */
async function loadFollowsOfFollows() {
	const me = session.pubkey;
	if (!me) return;
	const list = session.follows;
	const key = `${me}:${session.followsVersion}:${list.length}`;
	if (key === loadedFor) return;
	loadedFor = key;
	controller?.abort();
	const ctrl = new AbortController();
	controller = ctrl;
	const next = new Set<string>();
	fof = next;
	notificationScopeState.version++;
	if (list.length === 0) return;
	notificationScopeState.loading = true;
	try {
		// 同じ人の古い版が混ざっても、そのときフォローしていた人が少し多く入るだけなので気にしない
		await streamEvents(
			chunkAuthors([...list], { kinds: [FOLLOW_LIST_KIND] }),
			(events) => {
				if (ctrl.signal.aborted) return;
				for (const e of events) {
					if (e.kind !== FOLLOW_LIST_KIND) continue;
					for (const p of followsOf(e)) next.add(p);
				}
				notificationScopeState.version++;
			},
			{ relays: settings.indexRelays, withDefault: true, timeout: 10000, signal: ctrl.signal }
		);
	} catch {
		// 取れなかった分は範囲に入らないだけ。次にフォロー一覧が変わったら取り直す
	} finally {
		if (controller === ctrl) notificationScopeState.loading = false;
	}
}

// 「フォローのフォローまで」を選んでいる間だけ取りに行く（ログイン・フォローの変化にも合わせる）
$effect.root(() => {
	$effect(() => {
		if (settings.notificationScope !== 'fof' || !session.ready || !session.pubkey) return;
		void session.follows;
		void session.followsVersion;
		void loadFollowsOfFollows();
	});
});

/** この通知を出すか（範囲の中か）。範囲が「すべて」なら全部出す */
export function notificationInScope(event: NostrEvent, me: string): boolean {
	const scope = settings.notificationScope;
	if (scope === 'all') return true;
	void notificationScopeState.version;
	const info = classify(event, me);
	if (!info) return false;
	return inNotificationScope(info, scope, follows(), fof, settings.notificationZapAlways);
}
