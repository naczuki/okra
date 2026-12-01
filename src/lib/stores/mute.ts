// ミュート・ミュート解除のボタンから呼ぶ（確認してから保存し、結果をトーストで出す）
import { displayName } from '../nostr/cache.svelte';
import { setMuted } from '../nostr/mutes.svelte';
import type { MuteType } from '../nostr/mutelist';
import { confirmAction } from './confirm.svelte';
import { errorText, toast } from './ui.svelte';

const NOTE =
	'ミュートリスト（NIP-51 kind:10000）に非公開（暗号化）で追加し、ほかの端末やクライアントとも共有します。';

async function save(type: MuteType, value: string, mute: boolean, done: string) {
	try {
		await setMuted(type, value, mute);
		toast(done);
	} catch (e) {
		toast(errorText(e), true);
	}
}

export async function muteUser(pubkey: string) {
	const name = displayName(pubkey);
	const ok = await confirmAction({
		title: `${name} をミュートしますか？`,
		message: `このアカウントの投稿・リポスト・リアクション・通知を表示しなくなります。${NOTE}`,
		okLabel: 'ミュートする'
	});
	if (ok) await save('p', pubkey, true, `${name} をミュートしました`);
}

export async function unmuteUser(pubkey: string) {
	await save('p', pubkey, false, `${displayName(pubkey)} のミュートを解除しました`);
}

export async function muteThread(rootId: string) {
	const ok = await confirmAction({
		title: 'このスレッドをミュートしますか？',
		message: `このスレッドの投稿・リプライと、そこへのリアクションなどの通知を表示しなくなります。${NOTE}`,
		okLabel: 'ミュートする'
	});
	if (ok) await save('e', rootId, true, 'スレッドをミュートしました');
}

export async function unmuteThread(rootId: string) {
	await save('e', rootId, false, 'スレッドのミュートを解除しました');
}

export async function unmuteHashtag(tag: string) {
	await save('t', tag, false, `#${tag} のミュートを解除しました`);
}

export async function unmuteWord(word: string) {
	await save('word', word, false, `「${word}」のミュートを解除しました`);
}

/** 設定画面から足す。保存できたら true（入力欄を空にするため） */
export async function muteHashtag(tag: string): Promise<boolean> {
	return saveOk('t', tag, `#${tag} をミュートしました`);
}

export async function muteWord(word: string): Promise<boolean> {
	return saveOk('word', word, `「${word}」をミュートしました`);
}

async function saveOk(type: MuteType, value: string, done: string): Promise<boolean> {
	try {
		await setMuted(type, value, true);
		toast(done);
		return true;
	} catch (e) {
		toast(errorText(e), true);
		return false;
	}
}
