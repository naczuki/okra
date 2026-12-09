/**
 * nokakoi の曲（sfx-song）・効果音パック（sfx-pack）。kind:30078（NIP-78）の d が sfx-song/… か sfx-pack/… のもの。
 * content は楽譜の JSON で、音声ファイルは無い（鳴らすときに Web Audio で合成する。media/sfxPlayer.ts）。
 * 仕様: https://nokakoi.com/docs/sfx/cards/ ・ https://nokakoi.com/docs/sfx/song/ ・ https://nokakoi.com/docs/sfx/
 * kind:30078 はほかのアプリも使う汎用の種類なので、kind と d の頭の両方で見分ける。
 * 読む側の上限は仕様の「読む側の上限例」に合わせ、はみ出す値は丸める・切り捨てる
 */
import type { NostrEvent } from './types';
import { dTag } from './tags';

export const SFX_KIND = 30078;

export type SfxType = 'song' | 'pack';

export type SfxWave = 'square' | 'triangle' | 'sine' | 'sawtooth' | 'noise';

/** [周波数 Hz（0 は休符。noise は 1 が打つ・0 が休み）, 長さ（曲は拍・パックは秒）] */
export type SfxStep = [number, number];

export type SfxTrack = { wave: SfxWave; volume: number; steps: SfxStep[] };

export type SfxSong = { title: string; bpm: number; loop: boolean; tracks: SfxTrack[]; seconds: number };

export type SfxPack = { title: string; wave: Exclude<SfxWave, 'noise'>; volume: number; sounds: [string, SfxStep[]][] };

/** 中身を読めたか。取り下げ（tracks・sounds が空）と、読めない（JSON が壊れている等）は分ける */
export type SfxParsed<T> = { ok: true; value: T } | { ok: false; reason: 'withdrawn' | 'invalid' };

const LIMITS = {
	tracks: 4,
	stepsPerTrack: 8192,
	beats: 4800,
	bpmMin: 40,
	bpmMax: 300,
	freqMin: 20,
	freqMax: 8000,
	volMin: 0.01,
	volMax: 0.3,
	packSounds: 32,
	notesPerSound: 32,
	soundSeconds: 4,
	titleLength: 80
};

const WAVES: SfxWave[] = ['square', 'triangle', 'sine', 'sawtooth', 'noise'];

/** kind と d から、曲・パックのどちらか（どちらでもなければ undefined） */
export function sfxTypeOf(kind: number, identifier: string): SfxType | undefined {
	if (kind !== SFX_KIND) return undefined;
	if (identifier.startsWith('sfx-song/')) return 'song';
	if (identifier.startsWith('sfx-pack/')) return 'pack';
	return undefined;
}

export function sfxTypeOfEvent(event: NostrEvent): SfxType | undefined {
	return sfxTypeOf(event.kind, dTag(event));
}

/** 題名が無いときに出す d の名前の部分（sfx-song/test-drive → test-drive） */
export function sfxSlug(identifier: string): string {
	return identifier.replace(/^sfx-(song|pack)\//, '');
}

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

const NOTE_OFFSETS: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };

/** 周波数か音名（"A4"・"C#5"・"Bb3"）を周波数に。読めなければ undefined。0 は休符 */
export function noteFrequency(value: unknown): number | undefined {
	if (typeof value === 'number') {
		if (!Number.isFinite(value) || value < 0) return undefined;
		return value === 0 ? 0 : clamp(value, LIMITS.freqMin, LIMITS.freqMax);
	}
	if (typeof value !== 'string') return undefined;
	const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(value.trim());
	if (!m) return undefined;
	const semis = NOTE_OFFSETS[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12;
	return clamp(440 * Math.pow(2, semis / 12), LIMITS.freqMin, LIMITS.freqMax);
}

function cleanTitle(value: unknown, fallback: string): string {
	if (typeof value !== 'string') return fallback;
	// eslint-disable-next-line no-control-regex
	const s = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
	return s ? [...s].slice(0, LIMITS.titleLength).join('') : fallback;
}

function parseJson(content: string): Record<string, unknown> | undefined {
	try {
		const v = JSON.parse(content);
		return v && typeof v === 'object' && !Array.isArray(v) ? v : undefined;
	} catch {
		return undefined;
	}
}

function volumeOf(v: unknown, fallback: number): number {
	return typeof v === 'number' && Number.isFinite(v) ? clamp(v, LIMITS.volMin, LIMITS.volMax) : fallback;
}

export function parseSong(event: NostrEvent): SfxParsed<SfxSong> {
	const json = parseJson(event.content);
	if (!json || !Array.isArray(json.tracks)) return { ok: false, reason: 'invalid' };
	if (json.tracks.length === 0) return { ok: false, reason: 'withdrawn' };
	const bpm = typeof json.bpm === 'number' && Number.isFinite(json.bpm) ? clamp(json.bpm, LIMITS.bpmMin, LIMITS.bpmMax) : undefined;
	if (!bpm) return { ok: false, reason: 'invalid' };
	const tracks: SfxTrack[] = [];
	let beats = 0;
	for (const raw of json.tracks.slice(0, LIMITS.tracks)) {
		if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps)) continue;
		const wave: SfxWave = WAVES.includes(raw.wave) ? raw.wave : 'square';
		const steps: SfxStep[] = [];
		let trackBeats = 0;
		for (const s of raw.steps.slice(0, LIMITS.stepsPerTrack)) {
			if (!Array.isArray(s)) continue;
			const len = s[1];
			if (typeof len !== 'number' || !Number.isFinite(len) || len <= 0) continue;
			if (trackBeats + len > LIMITS.beats) break;
			const f = wave === 'noise' ? (s[0] ? 1 : 0) : noteFrequency(s[0]);
			if (f === undefined) continue;
			steps.push([f, len]);
			trackBeats += len;
		}
		if (steps.length === 0) continue;
		tracks.push({ wave, volume: volumeOf(raw.volume, 0.1), steps });
		beats = Math.max(beats, trackBeats);
	}
	if (tracks.length === 0) return { ok: false, reason: 'invalid' };
	return {
		ok: true,
		value: {
			title: cleanTitle(json.title, sfxSlug(dTag(event))),
			bpm,
			loop: json.loop === true,
			tracks,
			seconds: (beats * 60) / bpm
		}
	};
}

export function parsePack(event: NostrEvent): SfxParsed<SfxPack> {
	const json = parseJson(event.content);
	if (!json || !json.sounds || typeof json.sounds !== 'object' || Array.isArray(json.sounds)) return { ok: false, reason: 'invalid' };
	const entries = Object.entries(json.sounds as Record<string, unknown>);
	if (entries.length === 0) return { ok: false, reason: 'withdrawn' };
	const sounds: [string, SfxStep[]][] = [];
	for (const [name, raw] of entries.slice(0, LIMITS.packSounds)) {
		if (!Array.isArray(raw)) continue;
		const steps: SfxStep[] = [];
		let total = 0;
		for (const s of raw.slice(0, LIMITS.notesPerSound)) {
			if (!Array.isArray(s)) continue;
			const len = s[1];
			if (typeof len !== 'number' || !Number.isFinite(len) || len <= 0) continue;
			if (total + len > LIMITS.soundSeconds) break;
			const f = noteFrequency(s[0]);
			if (f === undefined) continue;
			steps.push([f, len]);
			total += len;
		}
		if (steps.length > 0) sounds.push([cleanTitle(name, ''), steps]);
	}
	if (sounds.length === 0) return { ok: false, reason: 'invalid' };
	const wave = WAVES.includes(json.wave as SfxWave) && json.wave !== 'noise' ? (json.wave as SfxPack['wave']) : 'square';
	return {
		ok: true,
		value: {
			title: cleanTitle(json.title, sfxSlug(dTag(event))),
			wave,
			volume: volumeOf(json.volume, 0.06),
			sounds: sounds.filter(([n]) => n)
		}
	};
}

/** 秒を「0:12」の形に */
export function formatSfxDuration(seconds: number): string {
	const s = Math.max(0, Math.round(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
