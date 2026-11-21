// ほかの人のカスタム絵文字を押したときに出す画面（その絵文字と、入っている絵文字セットの一覧。自分のリストに追加できる）
import { parseAddress } from '../nostr/article';
import type { CustomEmoji } from '../nostr/types';

export const emojiInfo = $state({
	open: false,
	/** 押した絵文字（絵文字セットだけを開いたときは無し） */
	emoji: undefined as CustomEmoji | undefined,
	/** 絵文字セット（kind:30030）のアドレス（kind:pubkey:d）。分からなければ空 */
	setAddress: '',
	/** 絵文字セットを探すときのリレーヒント */
	relays: [] as string[]
});

/** NIP-30 の4つ目の値が絵文字セット（kind:30030）のアドレスなら、それを返す */
export function emojiSetAddress(address: string | undefined): string {
	const a = address ? parseAddress(address) : undefined;
	return a?.kind === 30030 ? address! : '';
}

/** 絵文字を押したとき */
export function openEmojiInfo(emoji: CustomEmoji) {
	emojiInfo.emoji = { ...emoji };
	emojiInfo.setAddress = emojiSetAddress(emoji.address);
	emojiInfo.relays = [];
	emojiInfo.open = true;
}

/** 絵文字セットを開く（検索欄・URL の naddr など） */
export function openEmojiSet(address: string, relays: string[] = []) {
	emojiInfo.emoji = undefined;
	emojiInfo.setAddress = emojiSetAddress(address);
	emojiInfo.relays = relays;
	emojiInfo.open = true;
}
