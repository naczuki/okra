import { describe, expect, it } from 'vitest';
import { packageDir } from '../licenses.vite';

describe('packageDir', () => {
	it('node_modules の中のパッケージの場所を出す', () => {
		expect(packageDir('/a/node_modules/marked/lib/marked.esm.js')).toBe('/a/node_modules/marked');
		expect(packageDir('/a/node_modules/@jsquash/webp/codec/enc/webp_enc.wasm?url')).toBe('/a/node_modules/@jsquash/webp');
		expect(packageDir('/a/node_modules/x/node_modules/@noble/curves/esm/index.js')).toBe('/a/node_modules/x/node_modules/@noble/curves');
		expect(packageDir('C:\\a\\node_modules\\uqr\\dist\\index.mjs')).toBe('C:/a/node_modules/uqr');
	});
	it('自前のファイルや仮想モジュールは null', () => {
		expect(packageDir('/a/src/lib/Main.svelte')).toBeNull();
		expect(packageDir('\0vite/preload-helper')).toBeNull();
	});
});
