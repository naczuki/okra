// 日本語の文言。画面ごとにファイルを分けている。
//
// 決めてある言葉（docs/notes.md と同じ）:
// - 「人」ではなく「ユーザー」
// - 取り消す操作は「外す」
// - Lightning のコードは「LNコード」、zap の受領書は「受取確認」、受け取る側は「送信先」
// - 「Lightning アドレス」（半角スペースあり）
//
// 名前の付け方:
// - 〜Label: 読み上げ名（aria-label）。画面には出ない
// - 〜Tip: ツールチップ（title）。マウスを乗せたときに出る
// - 〜Placeholder: 入力欄の薄い字
// - toast〜: 画面の下に一時的に出るお知らせ
// - (x) => `…${x}…`: ${…} の所に数などが入る。${…} はそのまま残して、まわりの文字だけ直す
import { actions } from './actions';
import { articleEdit } from './articleEdit';
import { channel } from './channel';
import { common } from './common';
import { embed } from './embed';
import { composer } from './composer';
import { emoji } from './emoji';
import { errors } from './errors';
import { font } from './font';
import { lists } from './lists';
import { login } from './login';
import { nav } from './nav';
import { note } from './note';
import { peek } from './peek';
import { notification } from './notification';
import { poll } from './poll';
import { profile } from './profile';
import { reaction } from './reaction';
import { readOnly } from './readOnly';
import { search } from './search';
import { settings } from './settings';
import { status } from './status';
import { views } from './views';
import { zap } from './zap';

export const ja = {
	actions,
	articleEdit,
	channel,
	common,
	embed,
	composer,
	emoji,
	errors,
	font,
	lists,
	login,
	nav,
	note,
	notification,
	peek,
	poll,
	profile,
	reaction,
	readOnly,
	search,
	settings,
	status,
	views,
	zap
};
