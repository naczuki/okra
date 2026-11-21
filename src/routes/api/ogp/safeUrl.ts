// /api/ogp が取りに行ってよい URL かの判定。
// リダイレクトで内部ネットワークへ誘導されないよう、最初の URL だけでなく
// リダイレクト先ごとに毎回この判定を通す。
// 注意：Workers からは DNS の解決結果を見られないので、ホスト名が内部アドレスに解決される場合までは防げない
// （IP アドレスの直接指定と、内部向けの名前の形だけを弾く）。

/** IPv4（ドット区切りの10進。URL のパーサーが 0x7f.1 や 2130706433 もこの形に直す）か */
function parseIPv4(h: string): number[] | undefined {
	const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
	if (!m) return undefined;
	const o = m.slice(1).map(Number);
	return o.every((n) => n <= 255) ? o : undefined;
}

function isPrivateIPv4(o: number[]): boolean {
	const [a, b, c] = o;
	return (
		a === 0 || // 0.0.0.0/8
		a === 10 ||
		a === 127 ||
		(a === 100 && b >= 64 && b <= 127) || // 共有アドレス空間 100.64.0.0/10
		(a === 169 && b === 254) || // リンクローカル（クラウドのメタデータもここ）
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 0 && c === 0) || // 192.0.0.0/24
		(a === 192 && b === 168) ||
		(a === 198 && (b === 18 || b === 19)) || // ベンチマーク用 198.18.0.0/15
		a >= 224 // マルチキャスト・予約・ブロードキャスト
	);
}

/** IPv6 を 16bit ×8 に展開する（URL のパーサーが正規化した形を想定。失敗したら undefined） */
function parseIPv6(h: string): number[] | undefined {
	if (!/^[0-9a-f:.]+$/.test(h) || !h.includes(':')) return undefined;
	let s = h;
	// 末尾が a.b.c.d の形なら 16bit ×2 に直す
	const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s)?.[1];
	if (v4) {
		const o = parseIPv4(v4);
		if (!o) return undefined;
		s = s.slice(0, -v4.length) + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16);
	}
	const halves = s.split('::');
	if (halves.length > 2) return undefined;
	const head = halves[0] ? halves[0].split(':') : [];
	const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
	const fill = 8 - head.length - tail.length;
	if (halves.length === 2 ? fill < 1 : fill !== 0) return undefined;
	const groups = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill('0'), ...tail];
	if (groups.length !== 8) return undefined;
	const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
	return nums.some(Number.isNaN) ? undefined : nums;
}

function isPrivateIPv6(g: number[]): boolean {
	const embeddedV4 = (hi: number, lo: number) => [hi >> 8, hi & 255, lo >> 8, lo & 255];
	// :: と ::1
	if (g.slice(0, 7).every((x) => x === 0) && g[7] <= 1) return true;
	if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7（ユニークローカル）
	if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10（リンクローカル）
	if ((g[0] & 0xff00) === 0xff00) return true; // マルチキャスト
	// IPv4 を埋め込む形は、その IPv4 で判定する
	// ::ffff:a.b.c.d（IPv4射影）, ::a.b.c.d（互換）
	if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0))
		return isPrivateIPv4(embeddedV4(g[6], g[7]));
	// 64:ff9b::/96（NAT64）
	if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0))
		return isPrivateIPv4(embeddedV4(g[6], g[7]));
	// 2002::/16（6to4）
	if (g[0] === 0x2002) return isPrivateIPv4(embeddedV4(g[1], g[2]));
	return false;
}

export function isPrivateHost(host: string): boolean {
	const h = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
	if (!h) return true;
	if (h.includes(':')) {
		const g = parseIPv6(h);
		return g ? isPrivateIPv6(g) : true; // 読めない形は通さない
	}
	const v4 = parseIPv4(h);
	if (v4) return isPrivateIPv4(v4);
	return (
		!h.includes('.') || // intranet など、内部向けの名前
		h === 'localhost' ||
		/\.(localhost|local|localdomain|internal|intranet|lan|home|corp|private|home\.arpa)$/.test(h)
	);
}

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
