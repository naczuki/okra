import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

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
		})
	],
	test: {
		// *.test.ts を Node 上で動かす（まとめたーと同じ）
		include: ['src/**/*.test.ts'],
		environment: 'node'
	}
});
