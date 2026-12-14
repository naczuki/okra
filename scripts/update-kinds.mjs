// kind の一覧（nostr-protocol/registry-of-kinds の schema.yaml）にある kind の番号と名前を取って
// src/lib/nostr/registryKinds.json に書く。本文の「kind:N」の札が、一覧のページのその kind を開くのに使う（specLinks.ts）。
// npm run build の前（prebuild）に毎回走る。取れなかったとき（通信できない・形が変わった）は今のファイルをそのまま使い、ビルドは止めない。
import { readFile, writeFile } from 'node:fs/promises';

const SCHEMA = 'https://raw.githubusercontent.com/nostr-protocol/registry-of-kinds/master/schema.yaml';
const OUT = new URL('../src/lib/nostr/registryKinds.json', import.meta.url);

/** YAML の 1 行の値（"…"・'…' で囲んであれば外す） */
function unquote(v) {
	v = v.trim();
	if (v.startsWith('"') && v.endsWith('"')) return JSON.parse(v);
	if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replaceAll("''", "'");
	return v;
}

try {
	const res = await fetch(SCHEMA, { signal: AbortSignal.timeout(10_000) });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	const text = await res.text();
	const body = text.slice(text.search(/^kinds:/m));
	// 「  30078:」の次の行が「    description: …」
	const kinds = {};
	for (const m of body.matchAll(/^ {2}(\d{1,5}):\s*\n {4}description:(.*)$/gm)) kinds[m[1]] = unquote(m[2]);
	const count = Object.keys(kinds).length;
	// 形が変わって拾えなくなったときに、一覧を空にしない
	if (count < 100) throw new Error(`kind が ${count} 個しか見つからない`);
	const before = await readFile(OUT, 'utf8').catch(() => '');
	const after = JSON.stringify(kinds, null, '\t') + '\n';
	if (before !== after) await writeFile(OUT, after);
	console.log(`[update-kinds] ${count} 個${before === after ? '（変化なし）' : '（更新）'}`);
} catch (e) {
	console.warn(`[update-kinds] 取れなかったので今の一覧を使う: ${e instanceof Error ? e.message : e}`);
}
