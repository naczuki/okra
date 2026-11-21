// 取り込んだ eHagaki の配布物（static/vendor/ehagaki）が、取り込んだときのまま置かれているかを確かめる。
// 手で書き換えたり、一部だけ消したりしていないか、EHAGAKI_BASE が実在する版を指しているかを見る
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EHAGAKI_BASE, EHAGAKI_MODULE } from './ehagakiAssets';

const STATIC = join(process.cwd(), 'static');
const versionDir = join(STATIC, EHAGAKI_BASE, '..');
const manifest = JSON.parse(readFileSync(join(versionDir, 'manifest.json'), 'utf8')) as {
	files: Record<string, string>;
};

describe('取り込んだ eHagaki', () => {
	it('EHAGAKI_MODULE は取り込んだ入口を指す', () => {
		expect(EHAGAKI_BASE).toMatch(/^\/vendor\/ehagaki\/\d{4}-\d{2}-\d{2}\/host-owned\/$/);
		expect(existsSync(join(STATIC, EHAGAKI_MODULE))).toBe(true);
		expect(manifest.files).toHaveProperty('ehagaki-composer.js');
	});

	it('どのファイルも取り込んだときの SHA-256 のまま', () => {
		for (const [rel, sha256] of Object.entries(manifest.files)) {
			const body = readFileSync(join(STATIC, EHAGAKI_BASE, rel));
			expect(createHash('sha256').update(body).digest('hex'), rel).toBe(sha256);
		}
	});

	it('ライセンスの表示を一緒に置いている', () => {
		expect(existsSync(join(STATIC, 'vendor/ehagaki/LICENSE'))).toBe(true);
		expect(existsSync(join(STATIC, 'vendor/ehagaki/THIRD_PARTY_LICENSES.md'))).toBe(true);
	});
});
