// NIP-46（Nostr Connect）の接続時に署名アプリへ求める許可（connect の optional_requested_permissions）。
// nokandro など、ここに無い kind の sign_event を「permission denied」で断る署名アプリがあるので、
// okra が署名する kind はすべてここに並べる（新しく署名する kind を足したら、ここにも足す。signerPerms.test.ts）。
// 並べた kind を足しても、前からログインしているユーザーの許可は変わらない（ログインし直したときに求め直す）。
import { ARTICLE_KIND } from './articleEdit';
import { BOOKMARK_LIST_KIND } from './bookmarklist';
import { PIN_LIST_KIND } from './pinlist';
import { POLL_KIND, POLL_RESPONSE_KIND } from './poll';

/**
 * okra が署名する kind。
 * プロフィール（kind:0）・投稿・フォロー（NIP-02 kind:3）・削除・リポスト・リアクション・チャンネルの編集（kind:41）・
 * チャンネル投稿・コメント（NIP-22 kind:1111）・投票と回答（NIP-88 kind:1068・1018）・ザップリクエスト（NIP-57 kind:9734）・
 * ミュート・投稿のピン留め（NIP-51 kind:10001）・リレーリスト・ブックマーク（kind:10003）・チャンネル一覧・プロフィールバッジ
 * （NIP-58 kind:10008）・絵文字・画像のアップロードの認証（Blossom kind:24242 / NIP-98 kind:27235）・リスト（NIP-51 kind:30000）・
 * 種類ごとのミュート（kind:30007）・記事（NIP-23 kind:30023）・アプリ専用データ（NIP-78 kind:30078。設定・タブのピン留め・
 * 保存した検索）・ステータス（NIP-38 kind:30315）
 */
export const SIGNED_KINDS: readonly number[] = [
	0,
	1,
	3,
	5,
	6,
	7,
	16,
	41,
	42,
	1111,
	POLL_RESPONSE_KIND,
	POLL_KIND,
	9734,
	10000,
	PIN_LIST_KIND,
	10002,
	BOOKMARK_LIST_KIND,
	10005,
	10008,
	10030,
	24242,
	27235,
	30000,
	30007,
	ARTICLE_KIND,
	30030,
	30078,
	30315
];

/** connect に渡す許可の文字列。ミュートの非公開の項目（NIP-51）の暗号化・復号（NIP-44、古い NIP-04 の復号）も求める */
export const NIP46_PERMS = [
	...SIGNED_KINDS.map((k) => `sign_event:${k}`),
	'nip44_encrypt',
	'nip44_decrypt',
	'nip04_decrypt'
].join(',');
