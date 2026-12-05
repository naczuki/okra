// ステータス（NIP-38）の編集
import { k } from '../detail.svelte';
export const status = {
	title: 'ステータスを編集',
	text: 'ステータス',
	textPlaceholder: '例：作業中、散歩中 :shortcode: も使えます',
	insertEmoji: 'カスタム絵文字を挿入',
	link: 'リンク（任意）',
	linkError: 'http:// または https:// で始まる URL を入力してください',
	expiry: '期限',
	get expiryHint() {
		return k('期限を設定すると、期限（NIP-40）に対応している書き込みリレーにのみ送信します。');
	},
	expiryKeep: (time: string) => `今の期限のまま（${time}）`,
	expiryNone: 'なし',
	expiry30m: '30分',
	expiry1h: '1時間',
	expiry4h: '4時間',
	expiryToday: '今日の終わりまで',
	expiry1w: '1週間',
	clear: 'クリア',
	save: '保存',
	toastCleared: 'ステータスをクリアしました',
	toastChanged: 'ステータスを変更しました',
	toastChangedSome: (n: number) => k(`ステータスを変更しました。期限（NIP-40）に対応している${n}個のリレーに送信しました`)
};
