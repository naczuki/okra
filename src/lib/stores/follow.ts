// フォロー・フォロー解除のボタンから呼ぶ（解除だけ確認してから保存し、結果をトーストで出す）
import { displayName } from '../nostr/cache.svelte';
import { setFollowing } from '../nostr/follows.svelte';
import { confirmAction } from './confirm.svelte';
import { errorText, toast } from './ui.svelte';

async function save(pubkey: string, follow: boolean, done: string) {
	try {
		await setFollowing(pubkey, follow);
		toast(done);
	} catch (e) {
		toast(errorText(e), true);
	}
}

export async function followUser(pubkey: string) {
	await save(pubkey, true, `${displayName(pubkey)} をフォローしました`);
}

export async function unfollowUser(pubkey: string) {
	const name = displayName(pubkey);
	const ok = await confirmAction({
		title: `${name} のフォローを解除しますか？`,
		message:
			'フォロー一覧（NIP-02 kind:3）から削除します。ホームのタイムラインにこのアカウントの投稿が表示されなくなります。ほかの端末やクライアントとも共有します。',
		okLabel: 'フォロー解除する'
	});
	if (ok) await save(pubkey, false, `${name} のフォローを解除しました`);
}
