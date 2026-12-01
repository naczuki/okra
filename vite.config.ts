import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { licenses } from './licenses.vite';

// ライブラリのライセンスを /licenses.txt にまとめる（画面と Web Worker の両方から集める）
const lic = licenses();

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Cloudflare Workers ＋ Static Assets（設定は wrangler.jsonc）
			adapter: adapter()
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
