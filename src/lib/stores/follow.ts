// フォロー・フォロー解除のボタンから呼ぶ（解除だけ確認してから保存し、結果をトーストで出す）
import { displayName } from '../nostr/cache.svelte';
import { setFollowing } from '../nostr/follows.svelte';
import { confirmAction } from './confirm.svelte';
import { errorText, toast } from './ui.svelte';
import { t } from '../i18n';

/** 保存したあと、ほかの端末で変えた新しい一覧があったと分かったとき */
export function warnNewerFound() {
	toast(t.actions.followNewerFound, true);
}

async function save(pubkey: string, follow: boolean, done: string) {
	try {
		await setFollowing(pubkey, follow, warnNewerFound);
		toast(done);
	} catch (e) {
		toast(errorText(e), true);
	}
}

export async function followUser(pubkey: string) {
	await save(pubkey, true, t.actions.toastFollowed(displayName(pubkey)));
}

export async function unfollowUser(pubkey: string) {
	const name = displayName(pubkey);
	const ok = await confirmAction({
		title: t.actions.confirmUnfollowTitle(name),
		message:
			t.actions.confirmUnfollowMessage,
		okLabel: t.actions.confirmUnfollowOk
	});
	if (ok) await save(pubkey, false, t.actions.toastUnfollowed(name));
}
