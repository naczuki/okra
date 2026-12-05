import { describe, expect, it } from 'vitest';
import { idType } from './copyId';

describe('idType', () => {
	it('NIP-19 の ID の形の名前', () => {
		expect(idType('nevent1qqs0abc')).toBe('nevent');
		expect(idType('naddr1qq9xyz')).toBe('naddr');
		expect(idType('npub1s2es6vzyg9')).toBe('npub');
	});
});
