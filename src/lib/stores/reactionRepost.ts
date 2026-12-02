// リアクション（kind:7）・リポスト（kind:6／16）そのもののリポスト（NIP-18 の kind:16。k タグは元の kind）
import { repost } from '../nostr/actions';
import { displayName } from '../nostr/cache.svelte';
import type { NostrEvent } from '../nostr/types';
import { confirmAction } from './confirm.svelte';
import { errorText, toast } from './ui.svelte';
import { t } from '../i18n';

export async function repostReaction(target: NostrEvent) {
	const isReaction = target.kind === 7;
	const name = displayName(target.pubkey);
	const ok = await confirmAction({
		title: isReaction ? t.actions.confirmRepostReactionTitle(name) : t.actions.confirmRepostRepostTitle(name),
		message: isReaction ? t.actions.confirmRepostReactionMessage : t.actions.confirmRepostRepostMessage(target.kind),
		okLabel: t.actions.confirmRepostReactionOk
	});
	if (!ok) return;
	try {
		await repost(target);
		toast(isReaction ? t.note.toastReactionReposted : t.note.toastRepostReposted);
	} catch (e) {
		toast(errorText(e), true);
	}
}
