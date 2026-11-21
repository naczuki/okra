/**
 * eHagaki Host-owned Composer Lite の置き場所。
 * 入力欄・カスタム絵文字の入力・画像と動画の圧縮は eHagaki、投稿の組み立て・署名・送信とアップロードは okra
 * （2026-11-21 に Full から替えた。投稿に client タグ「okra」を付けるため）。
 *
 * 配布物は GitHub Pages から実行時に読まず、static/vendor/ehagaki/<公開日>/ に取り込んで okra から配る
 * （2026-11-21。配信元の更新・侵害がそのまま okra のオリジンで動かないように）。
 * 取り込み直すのは `npm run vendor:ehagaki`。eHagaki の更新は、取り込んで動作を確かめ、ここを新しい日付に替えたときだけ反映される。
 * ディレクトリを版ごとに分けているのは、ブラウザに残った古い入口が、消えたチャンクを読みに行かないようにするため
 */
export const EHAGAKI_BASE = '/vendor/ehagaki/2026-11-17/host-owned/';
export const EHAGAKI_MODULE = `${EHAGAKI_BASE}ehagaki-composer.js`;
