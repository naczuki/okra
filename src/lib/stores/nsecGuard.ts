// 入力に秘密鍵（nsec）が入っているときは、外に送る前に確認ダイアログを出す。
// テスト用アカウントの nsec は扱えるようにしつつ、本物の秘密鍵をうっかり送らないように
import { hasNsec } from '../nostr/links';
import { confirmAction } from './confirm.svelte';
import { t } from '../i18n';

const MESSAGE = {
	/** 検索リレーに送る（検索の言葉） */
	search: t.actions.nsecSearch,
	/** 投稿・ステータス・リアクション・zap のひとこと・絵文字・リレーリストなど、誰でも読めるところに出る */
	publish: t.actions.nsecPublish
};

let confirming = false;

/**
 * texts のどれかに nsec が入っていれば確認ダイアログを出す。入っていなければそのまま true。
 * 「やめる」なら false。ダイアログを出している間にもう一度呼ばれたら false（重ねて出さない）
 */
export async function confirmNsec(kind: keyof typeof MESSAGE, ...texts: (string | undefined)[]): Promise<boolean> {
	if (!texts.some((t) => t && hasNsec(t))) return true;
	if (confirming) return false;
	confirming = true;
	try {
		return await confirmAction({
			title: t.actions.nsecTitle,
			message: MESSAGE[kind],
			okLabel: kind === 'search' ? t.actions.nsecSearchOk : t.actions.nsecPublishOk,
			danger: true
		});
	} finally {
		confirming = false;
	}
}
