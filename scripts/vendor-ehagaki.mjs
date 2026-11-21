// eHagaki Host-owned Composer Lite の配布物を static/vendor/ehagaki/<公開日>/ に取り込む（ベンダリング）。
// 使い方：npm run vendor:ehagaki
//
// 配信元（GitHub Pages）から実行時に読み込むと、配信元の更新・侵害がそのまま okra のオリジンで動くため、
// 配布物を一式このリポジトリに置き、okra と同じオリジンから配る。eHagaki の更新は、このスクリプトで
// 取り込み直して差分を確かめ、composer.svelte.ts の EHAGAKI_BASE を新しいディレクトリに替えたときだけ反映される。
//
// 辿り方：入口（ehagaki-composer.js）から、JS の中の相対パスの文字列（"./assets/…js" など）、
// new URL("….js", import.meta.url) の Worker、CSS 変数 --ehagaki-icon-<16進> に入っているアイコン名（icons/…svg）を追う。
// 取り込んだファイルの SHA-256 を manifest.json に書く（テストで中身が変わっていないことを確かめる）。
import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://lokuyow.github.io/ehagaki/web-component/host-owned/';
const ENTRY = 'ehagaki-composer.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = join(ROOT, 'static', 'vendor', 'ehagaki');

async function get(rel) {
	const url = new URL(rel, SOURCE).href;
	if (!url.startsWith(SOURCE)) throw new Error(`配布物の外を参照しています：${url}`);
	const res = await fetch(url);
	if (!res.ok) throw new Error(`${res.status} ${url}`);
	return { res, body: Buffer.from(await res.arrayBuffer()) };
}

/** JS の中から、同じ配布物の別ファイルへの参照を拾う（rel はそのファイルの配布物内の位置） */
function referencesOf(rel, text) {
	const found = new Set();
	const base = new URL(rel, SOURCE);
	const add = (path, from = base) => {
		const abs = new URL(path, from).href;
		if (abs.startsWith(SOURCE)) found.add(abs.slice(SOURCE.length));
	};
	// import("./assets/x.js")・import … from "./x.js" など
	for (const m of text.matchAll(/["'`](\.{1,2}\/[^"'`\s${}]+?\.(?:m?js|css|wasm|json|svg))["'`]/g)) add(m[1]);
	// new URL("x.js", import.meta.url)（Worker）
	for (const m of text.matchAll(/new URL\(\s*["']([^"':]+?\.(?:m?js|wasm))["']\s*,\s*import\.meta\.url/g)) add(m[1]);
	// アイコン：CSS 変数 --ehagaki-icon-<ファイル名の16進>。assetBase（配布物の先頭）からの icons/ に置かれる
	for (const m of text.matchAll(/--ehagaki-icon-([0-9a-f]+)/g)) {
		const name = Buffer.from(m[1], 'hex').toString();
		if (/^[A-Za-z0-9._-]+\.svg$/.test(name)) add(`icons/${name}`, new URL(SOURCE));
	}
	return found;
}

const first = await get(ENTRY);
const lastModified = first.res.headers.get('last-modified');
if (!lastModified) throw new Error('入口の Last-Modified が無いので、置き場所の名前（公開日）を決められません');
const published = new Date(lastModified).toISOString().slice(0, 10);
const outDir = join(VENDOR, published);
const files = new Map([[ENTRY, first.body]]);
const queue = [...referencesOf(ENTRY, first.body.toString('utf8'))];
while (queue.length > 0) {
	const rel = queue.shift();
	if (files.has(rel)) continue;
	const { body } = await get(rel);
	files.set(rel, body);
	if (/\.m?js$/.test(rel)) queue.push(...referencesOf(rel, body.toString('utf8')));
}

await rm(outDir, { recursive: true, force: true });
const hashes = {};
for (const rel of [...files.keys()].sort()) {
	const body = files.get(rel);
	const path = join(outDir, 'host-owned', rel);
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, body);
	hashes[rel] = createHash('sha256').update(body).digest('hex');
}
const manifest = {
	source: SOURCE,
	lastModified,
	etag: first.res.headers.get('etag'),
	fetchedAt: new Date().toISOString(),
	files: hashes
};
await writeFile(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);

console.log(`${files.size} 個のファイルを static/vendor/ehagaki/${published}/host-owned/ に取り込みました`);
const others = (await readdir(VENDOR, { withFileTypes: true }))
	.filter((d) => d.isDirectory() && d.name !== published)
	.map((d) => d.name);
if (others.length > 0) {
	console.log(`前の版：${others.join('、')}（EHAGAKI_BASE を替えて動作を確かめたら消してください）`);
}
console.log(`次に src/lib/stores/composer.svelte.ts の EHAGAKI_BASE を '/vendor/ehagaki/${published}/host-owned/' にします`);
