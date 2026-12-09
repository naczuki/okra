import { describe, expect, it } from 'vitest';
import { noteFrequency, parsePack, parseSong, sfxTypeOf, formatSfxDuration } from './sfx';
import type { NostrEvent } from './types';

const ev = (d: string, content: unknown): NostrEvent => ({
	id: 'x',
	pubkey: 'p',
	created_at: 0,
	kind: 30078,
	tags: [['d', d]],
	content: typeof content === 'string' ? content : JSON.stringify(content),
	sig: ''
});

describe('sfxTypeOf', () => {
	it('kind と d の頭で見分ける', () => {
		expect(sfxTypeOf(30078, 'sfx-song/a')).toBe('song');
		expect(sfxTypeOf(30078, 'sfx-pack/a')).toBe('pack');
		expect(sfxTypeOf(30078, 'okra/settings')).toBeUndefined();
		expect(sfxTypeOf(30023, 'sfx-song/a')).toBeUndefined();
	});
});

describe('noteFrequency', () => {
	it('音名・数・休符', () => {
		expect(noteFrequency('A4')).toBe(440);
		expect(noteFrequency('A5')).toBe(880);
		expect(noteFrequency('C#4')).toBeCloseTo(277.18, 1);
		expect(noteFrequency(0)).toBe(0);
		expect(noteFrequency(99999)).toBe(8000);
		expect(noteFrequency('zz')).toBeUndefined();
	});
});

describe('parseSong', () => {
	it('長さは一番長いトラックの拍 × 60 / BPM。音量は 0.3 まで', () => {
		const r = parseSong(
			ev('sfx-song/test', {
				bpm: 120,
				tracks: [
					{ wave: 'square', volume: 0.9, steps: [[440, 1], ['A4', 1]] },
					{ wave: 'noise', volume: 0.1, steps: [[1, 0.5], [0, 3.5]] }
				]
			})
		);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.value.seconds).toBe(2);
		expect(r.value.title).toBe('test');
		expect(r.value.tracks[0].volume).toBe(0.3);
		expect(r.value.loop).toBe(false);
	});
	it('tracks が空なら取り下げ、壊れていれば読めない', () => {
		expect(parseSong(ev('sfx-song/a', { bpm: 120, tracks: [] }))).toEqual({ ok: false, reason: 'withdrawn' });
		expect(parseSong(ev('sfx-song/a', '{oops'))).toEqual({ ok: false, reason: 'invalid' });
		expect(parseSong(ev('sfx-song/a', { tracks: [{ steps: [[440, 1]] }] }))).toEqual({ ok: false, reason: 'invalid' });
	});
	it('題名の制御文字を消す', () => {
		const r = parseSong(ev('sfx-song/a', { title: 'a\nb', bpm: 100, tracks: [{ steps: [[440, 1]] }] }));
		expect(r.ok && r.value.title).toBe('a b');
	});
});

describe('parsePack', () => {
	it('音ごとに読む・1音4秒まで', () => {
		const r = parsePack(
			ev('sfx-pack/p', { title: 'P', wave: 'triangle', sounds: { tab: [[440, 0.1]], long: [[440, 3], [440, 3]], bad: 'x' } })
		);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.value.wave).toBe('triangle');
		expect(r.value.sounds.map(([n]) => n)).toEqual(['tab', 'long']);
		expect(r.value.sounds[1][1]).toHaveLength(1);
	});
	it('sounds が空なら取り下げ', () => {
		expect(parsePack(ev('sfx-pack/p', { sounds: {} }))).toEqual({ ok: false, reason: 'withdrawn' });
	});
});

it('formatSfxDuration', () => {
	expect(formatSfxDuration(12)).toBe('0:12');
	expect(formatSfxDuration(75.4)).toBe('1:15');
});
