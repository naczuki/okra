// ビルドしたアプリに入っているライブラリのライセンスを、/licenses.txt にまとめて一緒に配る。
// 圧縮でライブラリの著作権表記が消えるので、その代わり（MIT・Apache・BSD は表記を一緒に配るのが条件、
// MPL・LGPL はソースの場所を知らせるのが条件）。
// クライアント側（画面と Web Worker）に入ったモジュールだけを数える。サーバー側（Worker の入口）は配らないので入れない。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const LICENSE_FILE = /^(licen[cs]e|copying|notice)/i;
const CODE_FILE = /\.(m?[jt]s|cjs|map)$/i;

/** 配布物の中に別のパッケージを取り込んでいるもの（node_modules からは読まないので、モジュールの一覧に出てこない）。 */
const BUNDLED_INSIDE: Record<string, string[]> = {
	// rx-nostr の dist は rxjs を中に含んでいる
	'rx-nostr': ['rxjs']
};

/**
 * npm のパッケージにライセンスのファイルが入っていないもの。元のリポジトリの LICENSE を写して一緒に配る。
 * @konemono/nostr-login: https://github.com/TsukemonoGit/nostr-login/blob/main/LICENSE（2026-12-03 に確認）
 */
const MISSING_LICENSE: Record<string, string> = {
	'@konemono/nostr-login': `MIT License

Copyright (c) 2023 Nostr.Band

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`
};

/** モジュールのパスから node_modules の中のパッケージの場所を出す（一番内側の node_modules）。 */
export function packageDir(id: string): string | null {
	const path = id.split('?')[0].replace(/\\/g, '/').replace(/^\0/, '');
	const at = path.lastIndexOf('/node_modules/');
	if (at < 0) return null;
	const rest = path.slice(at + '/node_modules/'.length).split('/');
	const n = rest[0].startsWith('@') ? 2 : 1;
	if (rest.length <= n) return null;
	return path.slice(0, at + '/node_modules/'.length) + rest.slice(0, n).join('/');
}

/** パッケージの中のライセンスのファイル（直下と、licenses/・codec/ などの下。node_modules は見ない）。 */
function licenseFiles(dir: string, depth = 0, inLicensesDir = false): string[] {
	const out: string[] = [];
	for (const name of readdirSync(dir).sort()) {
		if (name === 'node_modules' || name.startsWith('.')) continue;
		const p = join(dir, name);
		if (statSync(p).isDirectory()) {
			if (depth < 3) out.push(...licenseFiles(p, depth + 1, inLicensesDir || /^licen[cs]es?$/i.test(name)));
		} else if (!CODE_FILE.test(name) && (inLicensesDir || LICENSE_FILE.test(name))) {
			out.push(p);
		}
	}
	return out;
}

function repoUrl(pkg: { repository?: string | { url?: string }; homepage?: string }): string {
	const r = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
	if (r) {
		return r
			.replace(/^git\+/, '')
			.replace(/\.git$/, '')
			.replace(/^git:\/\//, 'https://')
			.replace(/^github:/, 'https://github.com/')
			.replace(/^([\w-]+\/[\w.-]+)$/, 'https://github.com/$1');
	}
	return pkg.homepage ?? '';
}

export function thirdPartyLicenses(dirs: Iterable<string>): string {
	const parts: string[] = [
		'okra',
		'https://github.com/naczuki/okra',
		'MIT License',
		'',
		'このアプリに含まれているライブラリと、そのライセンスです。',
		'Third-party software included in this app and their licenses.'
	];
	const all = new Set(dirs);
	for (const dir of dirs) {
		for (const inner of BUNDLED_INSIDE[dir.split('/node_modules/').at(-1) ?? ''] ?? []) {
			all.add(dir.slice(0, dir.lastIndexOf('/node_modules/') + '/node_modules/'.length) + inner);
		}
	}
	const seen = new Set<string>();
	for (const dir of [...all].sort()) {
		const file = join(dir, 'package.json');
		if (!existsSync(file)) continue;
		const pkg = JSON.parse(readFileSync(file, 'utf8'));
		const key = `${pkg.name}@${pkg.version}`;
		if (seen.has(key)) continue;
		seen.add(key);
		parts.push('', '='.repeat(72), key, `License: ${pkg.license ?? '(see below)'}`);
		const url = repoUrl(pkg);
		if (url) parts.push(`Source: ${url}`);
		const missing = MISSING_LICENSE[pkg.name];
		if (missing) parts.push('', '--- LICENSE（元のリポジトリから写したもの） ---', '', missing);
		for (const f of licenseFiles(dir)) {
			parts.push('', `--- ${f.slice(dir.length + 1).replace(/\\/g, '/')} ---`, '', readFileSync(f, 'utf8').trimEnd());
		}
	}
	return parts.join('\n') + '\n';
}

/**
 * 画面のビルドと Web Worker のビルドで同じ集め役を使い、画面のビルドの最後に licenses.txt を出す。
 * Web Worker は画面のビルドの途中で作られるので、その時点でもう集まっている。
 */
export function licenses(): { plugin: Plugin; worker: () => Plugin } {
	const dirs = new Set<string>();
	const collect = (ids: Iterable<string>) => {
		for (const id of ids) {
			const d = packageDir(id);
			if (d) dirs.add(d);
		}
	};
	return {
		plugin: {
			name: 'okra-licenses',
			apply: 'build',
			generateBundle(_options, bundle) {
				if (this.environment?.name !== 'client') return;
				for (const chunk of Object.values(bundle)) {
					if (chunk.type === 'chunk') collect(Object.keys(chunk.modules));
					else if (chunk.originalFileNames) collect(chunk.originalFileNames);
				}
				this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: thirdPartyLicenses(dirs) });
			}
		},
		worker: () => ({
			name: 'okra-licenses-worker',
			generateBundle(_options, bundle) {
				for (const chunk of Object.values(bundle)) {
					if (chunk.type === 'chunk') collect(Object.keys(chunk.modules));
					// wasm などのアセットは元のモジュールの場所を持つ
					else if (chunk.originalFileNames) collect(chunk.originalFileNames);
				}
			}
		})
	};
}
