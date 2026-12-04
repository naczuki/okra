// リアクション（kind:7）・リポスト（kind:6／16）そのもののリポスト（NIP-18 の kind:16。k タグは元の kind）
import { repost } from '../nostr/actions';
import { deleteEvents } from '../nostr/deletions.svelte';
import { myLiveReposts, reactionKey } from '../nostr/reactions.svelte';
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

/**
 * 自分のリポスト（kind:6 / 16）を取り消す（NIP-09 の削除要求）。
 * 同じものを何度もリポストしていたら、まだ消していない分をまとめて消す。確認と言い方はリアクションの取り消しとそろえる
 */
export async function undoRepost(target: NostrEvent) {
	const mine = myLiveReposts(reactionKey(target));
	if (mine.length === 0) return;
	const ok = await confirmAction({
		title: t.note.confirmUndoRepostTitle,
		message: t.common.deleteRequestMessage,
		okLabel: t.common.undo,
		danger: true
	});
	if (!ok) return;
	try {
		await deleteEvents(mine);
		toast(t.note.toastRepostUndone);
	} catch (e) {
		toast(errorText(e), true);
	}
}
