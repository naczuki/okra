// ボタンを押したあとの確認とお知らせ（フォロー・ミュート・秘密鍵の入力・開けないもの）
import { k } from '../detail.svelte';
export const actions = {
	// フォロー
	toastFollowed: (name: string) => `${name} をフォローしました`,
	confirmUnfollowTitle: (name: string) => `${name} のフォローを解除しますか？`,
	get confirmUnfollowMessage() {
		return k('フォロー一覧（NIP-02 kind:3）から削除します。ホームのタイムラインにこのアカウントの投稿が表示されなくなります。ほかの端末やクライアントとも共有します。');
	},
	confirmUnfollowOk: 'フォロー解除する',
	toastUnfollowed: (name: string) => `${name} のフォローを解除しました`,
	/** 保存したあと、ほかの端末での新しい変更が遅れて届き、それも入れて保存し直したとき */
	followMerged: '他の端末での変更を取り込みました',
	/** 上の保存し直しができなかったとき */
	followMergeFailed: 'ほかの端末でのフォローの変更を入れられなかったかもしれません。フォロー一覧を確かめてください',

	// ミュート
	get muteNote() {
		return k('ミュートリスト（NIP-51 kind:10000）に非公開（暗号化）で追加し、ほかの端末やクライアントとも共有します。');
	},
	confirmMuteUserTitle: (name: string) => `${name} をミュートしますか？`,
	confirmMuteUserMessage: (note: string) => `このアカウントの投稿・リポスト・リアクション・通知を表示しなくなります。${note}`,
	confirmMuteThreadTitle: 'このスレッドをミュートしますか？',
	confirmMuteThreadMessage: (note: string) => `このスレッドの投稿・リプライと、そこへのリアクションなどの通知を表示しなくなります。${note}`,
	confirmMuteHashtagTitle: (tag: string) => `#${tag} をミュートしますか？`,
	confirmMuteHashtagMessage: (note: string) => `このハッシュタグが付いた投稿と、そこへのリアクションなどの通知を表示しなくなります。${note}`,
	confirmMuteOk: 'ミュートする',
	toastUserMuted: (name: string) => `${name} をミュートしました`,
	toastUserUnmuted: (name: string) => `${name} のミュートを解除しました`,
	toastThreadMuted: 'スレッドをミュートしました',
	toastThreadUnmuted: 'スレッドのミュートを解除しました',
	toastTagMuted: (tag: string) => `#${tag} をミュートしました`,
	toastTagUnmuted: (tag: string) => `#${tag} のミュートを解除しました`,
	toastWordMuted: (word: string) => `「${word}」をミュートしました`,
	toastWordUnmuted: (word: string) => `「${word}」のミュートを解除しました`,


	// 秘密鍵（nsec）が入っていたとき
	nsecTitle: '秘密鍵（nsec）が入力されました',
	nsecSearch: '入力した nsec1… は検索リレーに送られます。テスト目的でない場合は中止してください。',
	nsecPublish: '入力した nsec1… は公開されます。テスト目的でない場合は中止してください。',
	nsecSearchOk: '検索する',
	nsecPublishOk: '送信する',

	// ID から開く
	toastCannotOpenKind: (kind: string) => `この種類（kind:${kind}）はまだ開けません`,
	toastIdNotFound: 'その ID の投稿もプロフィールも見つかりませんでした'
};
