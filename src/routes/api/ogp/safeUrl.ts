// /api/ogp が取りに行ってよい URL かの判定。
// リダイレクトで内部ネットワークへ誘導されないよう、最初の URL だけでなく
// リダイレクト先ごとに毎回この判定を通す。
// 注意：Workers からは DNS の解決結果を見られないので、ホスト名が内部アドレスに解決される場合までは防げない
// （IP アドレスの直接指定と、内部向けの名前の形だけを弾く）。

import { isPrivateHost } from '../../../lib/net/privateHost';

export { isPrivateHost };

/** 取りに行ってよい URL か（スキーム・認証情報・ポート・宛先アドレス） */
export function isAllowedTarget(u: URL): boolean {
	return (
		/^https?:$/.test(u.protocol) &&
		!u.username &&
		!u.password &&
		(u.port === '' || u.port === '80' || u.port === '443') &&
		!isPrivateHost(u.hostname)
	);
}
