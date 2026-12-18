import { describe, expect, it } from 'vitest';
import {
	noteFrequency,
	parsePack,
	parseSong,
	sfxTypeOf,
	formatSfxDuration,
	resolveSfxFork,
	mergeForkSongs,
	lyricAt,
	sfxForkTags
} from './sfx';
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
		expect(noteFrequency(99999)).toBeUndefined();
		expect(noteFrequency(10)).toBeUndefined();
		expect(noteFrequency('C-1')).toBeUndefined(); // 8.18 Hz は 20 Hz 未満
		expect(noteFrequency('C4')).toBeCloseTo(261.63, 1);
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
		expect(parseSong(ev('sfx-song/a', { bpm: 120, tracks: [{ steps: [[99999, 1]] }] }))).toEqual({ ok: false, reason: 'invalid' });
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

describe('parseSong（JP-03 の読み方）', () => {
	it('bpm が無ければ 120、version が 1 以外は鳴らさない', () => {
		const r = parseSong(ev('sfx-song/a', { tracks: [{ steps: [[440, 1]] }] }));
		expect(r.ok && r.value.bpm).toBe(120);
		expect(r.ok && r.value.tracks[0].volume).toBe(0.15);
		expect(parseSong(ev('sfx-song/a', { version: 2, bpm: 120, tracks: [{ steps: [[440, 1]] }] })).ok).toBe(false);
	});
	it('トラックは 8 本まで鳴らす・範囲外の音は飛ばす・長さは 0.01〜32 拍', () => {
		const tracks = Array.from({ length: 10 }, () => ({ wave: 'square', steps: [[440, 1], [5, 1], [440, 100]] }));
		const r = parseSong(ev('sfx-song/a', { bpm: 60, tracks }));
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.value.tracks).toHaveLength(8);
		expect(r.value.tracks[0].steps).toEqual([[440, 1], [440, 32]]);
		expect(r.value.seconds).toBe(33);
	});
	it('題名は 64 文字まで', () => {
		const r = parseSong(ev('sfx-song/a', { title: 'あ'.repeat(100), tracks: [{ steps: [[440, 1]] }] }));
		expect(r.ok && [...r.value.title].length).toBe(64);
	});
	it('tracks が空でも歌詞があれば取り下げではない（歌詞だけのフォーク）', () => {
		const r = parseSong(ev('sfx-song/a', { bpm: 120, tracks: [], lyrics: [[0, 'あ'], [4, 'い']] }));
		expect(r.ok).toBe(true);
		expect(r.ok && r.value.tracks).toEqual([]);
		expect(parseSong(ev('sfx-song/a', { bpm: 120, tracks: [], lyrics: 'x' }))).toEqual({ ok: false, reason: 'withdrawn' });
	});
	it('歌詞：形の合わない行は飛ばし、同じ拍は後のもの、曲の長さを超える行は使わない', () => {
		const r = parseSong(
			ev('sfx-song/a', { bpm: 120, tracks: [{ steps: [[440, 8]] }], lyrics: [[4, 'b'], [0, 'a'], [4, 'c'], ['x', 'y'], [9, 'z']] })
		);
		expect(r.ok && r.value.lyrics).toEqual([
			[0, 'a'],
			[4, 'c']
		]);
		if (!r.ok || !r.value.lyrics) return;
		expect(lyricAt(r.value.lyrics, -1)).toBeUndefined();
		expect(lyricAt(r.value.lyrics, 3.9)).toBe('a');
		expect(lyricAt(r.value.lyrics, 5)).toBe('c');
	});
});

describe('フォーク（JP-04）', () => {
	const id = (n: number) => String(n).repeat(64).slice(0, 64);
	const song = (n: number, content: unknown, parent?: number, pubkey = 'p' + n): NostrEvent => ({
		...ev(`sfx-song/s${n}`, content),
		id: id(n),
		pubkey,
		tags: [
			['d', `sfx-song/s${n}`],
			...(parent ? [['e', id(1), 'wss://r.example', 'root'], ['e', id(parent), 'wss://r.example', 'parent']] : [])
		]
	});
	const root = song(1, { bpm: 120, loop: true, collab: true, tracks: [{ steps: [[440, 4]] }] });
	const bass = song(2, { bpm: 120, tracks: [{ wave: 'triangle', steps: [[110, 8]] }] }, 1);
	const lyr = song(3, { bpm: 120, tracks: [], lyrics: [[0, 'あ'], [6, 'い'], [99, 'う']] }, 2);
	const all = new Map([root, bass, lyr].map((e) => [e.id, e]));
	const lookup = (x: string) => all.get(x);

	it('e タグの root・parent を読む', () => {
		expect(sfxForkTags(root)).toBeUndefined();
		expect(sfxForkTags(lyr)).toMatchObject({ rootId: id(1), parentId: id(2), relays: ['wss://r.example'] });
	});
	it('原曲から順に重ね、bpm・loop は原曲、歌詞は重ねた長さで切る', () => {
		const r = resolveSfxFork(lyr, lookup);
		expect(r.status).toBe('ok');
		if (r.status !== 'ok') return;
		expect(r.chain.map((c) => c.event.id)).toEqual([id(1), id(2), id(3)]);
		const m = mergeForkSongs(r.chain);
		expect(m.tracks).toHaveLength(2);
		expect(m.loop).toBe(true);
		expect(m.beats).toBe(8);
		expect(m.lyrics).toEqual([
			[0, 'あ'],
			[6, 'い']
		]);
		expect(m.lyricsBy).toBe('p3');
	});
	it('まだ無い曲は取りに行く、見つからない・collab でない・bpm が違うときは検証できない', () => {
		expect(resolveSfxFork(bass, () => undefined)).toEqual({
			status: 'pending',
			need: { id: id(1), relays: ['wss://r.example'], author: undefined }
		});
		expect(resolveSfxFork(bass, () => null).status).toBe('broken');
		const closed = song(1, { bpm: 120, tracks: [{ steps: [[440, 4]] }] });
		expect(resolveSfxFork(bass, () => closed).status).toBe('broken');
		const fast = song(2, { bpm: 121, tracks: [{ steps: [[110, 8]] }] }, 1);
		expect(resolveSfxFork(fast, lookup).status).toBe('broken');
	});
});
