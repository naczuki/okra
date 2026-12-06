// nips の本体（master）にある NIP の番号を README の一覧から取って src/lib/nostr/mergedNips.json に書く。
// npm run build の前（prebuild）に毎回走る。取れなかったとき（通信できない・形が変わった）は今のファイルをそのまま使い、ビルドは止めない。
import { readFile, writeFile } from 'node:fs/promises';

const README = 'https://raw.githubusercontent.com/nostr-protocol/nips/master/README.md';
const OUT = new URL('../src/lib/nostr/mergedNips.json', import.meta.url);

try {
	const res = await fetch(README, { signal: AbortSignal.timeout(10_000) });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	const text = await res.text();
	// 「- [NIP-01: …](01.md)」と、取り消し線の「- ~~[NIP-04: …](04.md) …~~」（unrecommended も本体にある）
	const ids = [...text.matchAll(/\[NIP-([0-9A-F]{2}):[^\]]*\]\(([0-9A-F]{2})\.md\)/g)]
		.filter((m) => m[1] === m[2])
		.map((m) => m[1]);
	const list = [...new Set(ids)].sort();
	// 一覧の形が変わって拾えなくなったときに、表を空にしない
	if (list.length < 50) throw new Error(`NIP が ${list.length} 個しか見つからない`);
	const before = await readFile(OUT, 'utf8').catch(() => '');
	const after = JSON.stringify(list) + '\n';
	if (before !== after) await writeFile(OUT, after);
	console.log(`[update-nips] ${list.length} 個${before === after ? '（変化なし）' : '（更新）'}`);
} catch (e) {
	console.warn(`[update-nips] 取れなかったので今の一覧を使う: ${e instanceof Error ? e.message : e}`);
}
