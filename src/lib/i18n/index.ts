// 画面の文言（表示・読み上げ名・ツールチップ・トースト・エラー）の入口。
// 文言そのものは ja/ の下のファイルにある。直し方は docs/notes.md の「文言の直し方」。
//
// 使い方: import { t } from '../i18n';  →  {t.zap.copyCode}、t.zap.codeTitle('210')
//
// 英語版を足すときは en/ に ja/ と同じ形のファイルを作り（型が Messages なので訳し漏れは npm run check で分かる）、
// ここで設定に合わせて ja と en を選ぶ。
import { ja } from './ja';

export type Messages = typeof ja;

export const t: Messages = ja;
