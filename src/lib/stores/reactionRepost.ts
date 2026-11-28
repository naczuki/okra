// リアクション（kind:7）そのもののリポスト（NIP-18 の kind:16、k タグは 7）
import { repost } from '../nostr/actions';
import { displayName } from '../nostr/cache.svelte';
import type { NostrEvent } from '../nostr/types';
import { confirmAction } from './confirm.svelte';
import { errorText, toast } from './ui.svelte';

export async function repostReaction(reaction: NostrEvent) {
	const ok = await confirmAction({
		title: `${displayName(reaction.pubkey)} のリアクションをリポストしますか？`,
		message: 'リアクション（kind:7）を、リポスト（NIP-18 の kind:16）としてフォロワーに表示します。',
		okLabel: 'リポストする'
	});
	if (!ok) return;
	try {
		await repost(reaction);
		toast('リアクションをリポストしました');
	} catch (e) {
		toast(errorText(e), true);
	}
}
