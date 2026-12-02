// リアクション（kind:7）そのもののリポスト（NIP-18 の kind:16、k タグは 7）
import { repost } from '../nostr/actions';
import { displayName } from '../nostr/cache.svelte';
import type { NostrEvent } from '../nostr/types';
import { confirmAction } from './confirm.svelte';
import { errorText, toast } from './ui.svelte';
import { t } from '../i18n';

export async function repostReaction(reaction: NostrEvent) {
	const ok = await confirmAction({
		title: t.actions.confirmRepostReactionTitle(displayName(reaction.pubkey)),
		message: t.actions.confirmRepostReactionMessage,
		okLabel: t.actions.confirmRepostReactionOk
	});
	if (!ok) return;
	try {
		await repost(reaction);
		toast(t.note.toastReactionReposted);
	} catch (e) {
		toast(errorText(e), true);
	}
}
