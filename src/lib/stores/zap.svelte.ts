// ザップの画面を開く・閉じる
import type { NostrEvent } from '../nostr/types';
import { zapRecipient } from '../nostr/zap';
import { blockIfReadOnly } from './readOnly';

export const zapDialog = $state({
	open: false,
	/** 受け取り手 */
	recipient: '',
	/** 受け取り手のプロフィールを探すリレー（zap タグの3つ目） */
	relay: undefined as string | undefined,
	/** ザップする投稿（人へのザップなら null） */
	target: null as NostrEvent | null,
	/** zap タグで受け取り手が複数（分割）指定されている（今は送れない） */
	split: false
});

/** 投稿へのザップ。zap タグがあればその人へ（NIP-57 Appendix G） */
export function openZapForEvent(target: NostrEvent) {
	if (blockIfReadOnly('zap')) return;
	const r = zapRecipient(target);
	zapDialog.recipient = r.pubkey;
	zapDialog.relay = r.relay;
	zapDialog.split = r.split;
	zapDialog.target = target;
	zapDialog.open = true;
}

/** 人へのザップ（プロフィール画面から） */
export function openZapForUser(pubkey: string) {
	if (blockIfReadOnly('zap')) return;
	zapDialog.recipient = pubkey;
	zapDialog.relay = undefined;
	zapDialog.split = false;
	zapDialog.target = null;
	zapDialog.open = true;
}

export function closeZap() {
	zapDialog.open = false;
}
