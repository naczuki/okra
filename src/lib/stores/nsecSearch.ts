// 検索の言葉に秘密鍵（nsec）が入っているときは、検索リレーに送る前に確かめる。
// テスト用アカウントの nsec は探せるようにしつつ、本物の秘密鍵をうっかり送らないように
import { hasNsec } from '../nostr/links';
import { confirmAction } from './confirm.svelte';

/** nsec が入っていなければそのまま true。入っていれば確認ダイアログを出し、「検索する」なら true */
export function confirmNsecSearch(query: string): Promise<boolean> {
	if (!hasNsec(query)) return Promise.resolve(true);
	return confirmAction({
		title: '秘密鍵（nsec）で検索しますか？',
		message: '入力した nsec1… を、そのまま検索リレーに送ります。テスト用ではない本物の秘密鍵なら、やめてください。',
		okLabel: '検索する',
		danger: true
	});
}
