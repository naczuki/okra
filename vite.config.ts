import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { execSync } from 'node:child_process';
import { licenses } from './licenses.vite';
import { cspDirectives } from './csp.vite';

// 設定画面に出すバージョン（ビルドした日付〈日本時間〉＋コミットの頭7文字）。
// Workers Builds では WORKERS_CI_COMMIT_SHA にコミットが入る。無ければ git から取る
function commitSha(): string {
	const env = process.env.WORKERS_CI_COMMIT_SHA;
	if (env) return env;
	try {
		return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
	} catch {
		return '';
	}
}
const buildDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' })
	.format(new Date())
	.replaceAll('-', '.');

// ライブラリのライセンスを /licenses.txt にまとめる（画面と Web Worker の両方から集める）
const lic = licenses();

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify(buildDate),
		__APP_COMMIT__: JSON.stringify(commitSha().slice(0, 7))
	},
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Cloudflare Workers ＋ Static Assets（設定は wrangler.jsonc）
			adapter: adapter(),
			// スクリプトは okra のものだけ動かす（csp.vite.ts）。起動用のスクリプトのハッシュは SvelteKit が足す
			csp: { mode: 'hash', directives: cspDirectives() }
		}),
		lic.plugin
	],
	// 画像の WebP 書き出し（@jsquash/webp）の Worker。中で wasm を動的に読み込むので ES モジュールで出す
	worker: { format: 'es', plugins: () => [lic.worker()] },
	// @jsquash/webp は new URL('….wasm', import.meta.url) で wasm を読むので、開発時の事前バンドルから外す
	optimizeDeps: { exclude: ['@jsquash/webp'] },
	test: {
		// *.test.ts を Node 上で動かす（まとめたーと同じ）
		include: ['src/**/*.test.ts'],
		environment: 'node'
	}
});
