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

/** 歌詞の1行（JP-08）：[開始拍, 歌詞]。空の文字列は「歌詞を消す」 */
export type SfxLyric = [number, string];

export type SfxSong = {
	title: string;
	bpm: number;
	loop: boolean;
	tracks: SfxTrack[];
	/** いちばん長いトラックの拍の数 */
	beats: number;
	seconds: number;
	/** ほかの人がトラックを重ねてよい曲か（JP-04） */
	collab: boolean;
	/** content に書かれたままの bpm（フォークで原曲とそろっているかを比べる。JP-04） */
	rawBpm: unknown;
	lyrics?: SfxLyric[];
	/** 歌詞を書いた人（フォークで歌詞が別の段にあるとき。JP-08） */
	lyricsBy?: string;
};

export type SfxPack = { title: string; wave: Exclude<SfxWave, 'noise'>; volume: number; sounds: [string, SfxStep[]][] };

/** 中身を読めたか。取り下げ（tracks・sounds が空）と、読めない（JSON が壊れている等）は分ける */
export type SfxParsed<T> = { ok: true; value: T } | { ok: false; reason: 'withdrawn' | 'invalid' };

/** 読む側の上限（JP-03「曲を読む」・カード実装ガイドの「読む側の上限例」） */
const LIMITS = {
	/** 4 本を超えても捨てずに鳴らす。安全のための上限（nokakoi のカードも重ねた合計の先頭 8 本） */
	tracks: 8,
	stepsPerTrack: 8192,
	beats: 4800,
	stepMin: 0.01,
	stepMax: 32,
	bpmMin: 40,
	bpmMax: 300,
	bpmDefault: 120,
	freqMin: 20,
	freqMax: 8000,
	volMin: 0.01,
	volMax: 0.3,
	songVolume: 0.15,
	packSounds: 32,
	notesPerSound: 32,
	soundSeconds: 4,
	titleLength: 64,
	contentBytes: 128 * 1024,
	lyricLines: 500,
	lyricLength: 200,
	/** フォークをたどる段の数（JP-04 の例） */
	forkLevels: 16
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

const NOTE_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * 周波数か音名（"A4"・"C#5"・"Bb3"）を周波数に。0 は休符。
 * 読めないもの・20〜8000 Hz の外のもの・MIDI 0〜127 の外の音名は undefined（その音は飛ばす。JP-03「音名」）
 */
export function noteFrequency(value: unknown): number | undefined {
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) return undefined;
		if (value === 0) return 0;
		return value >= LIMITS.freqMin && value <= LIMITS.freqMax ? value : undefined;
	}
	if (typeof value !== 'string') return undefined;
	const m = /^([A-G])([#b]?)(-?\d)$/.exec(value.trim());
	if (!m) return undefined;
	const midi = 12 * (Number(m[3]) + 1) + NOTE_SEMITONES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
	if (midi < 0 || midi > 127) return undefined;
	const f = 440 * Math.pow(2, (midi - 69) / 12);
	return f >= LIMITS.freqMin && f <= LIMITS.freqMax ? f : undefined;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;

function cleanText(value: string, max: number): string {
	return [...value.replace(CONTROL, ' ').trim()].slice(0, max).join('');
}

function cleanTitle(value: unknown, fallback: string): string {
	if (typeof value !== 'string') return fallback;
	return cleanText(value, LIMITS.titleLength) || fallback;
}

function parseJson(content: string): Record<string, unknown> | undefined {
	if (content.length > LIMITS.contentBytes) return undefined;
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

function parseTrack(raw: unknown): { track: SfxTrack; beats: number } | undefined {
	if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { steps?: unknown }).steps)) return undefined;
	const r = raw as { wave?: unknown; volume?: unknown; steps: unknown[] };
	const wave: SfxWave = WAVES.includes(r.wave as SfxWave) ? (r.wave as SfxWave) : 'square';
	const steps: SfxStep[] = [];
	let beats = 0;
	for (const s of r.steps.slice(0, LIMITS.stepsPerTrack)) {
		if (!Array.isArray(s) || typeof s[1] !== 'number' || !Number.isFinite(s[1])) continue;
		const len = clamp(s[1], LIMITS.stepMin, LIMITS.stepMax);
		let f: number | undefined;
		if (wave === 'noise') f = typeof s[0] === 'number' && Number.isFinite(s[0]) ? (s[0] > 0 ? 1 : 0) : undefined;
		else f = noteFrequency(s[0]);
		if (f === undefined) continue;
		if (beats + len > LIMITS.beats) break;
		steps.push([f, len]);
		beats += len;
	}
	// 休符だけのトラックは「使える音が 1 つもない」
	if (!steps.some(([f]) => f > 0)) return undefined;
	return { track: { wave, volume: volumeOf(r.volume, LIMITS.songVolume), steps }, beats };
}

/** 歌詞（JP-08）。形の合わない行は飛ばし、開始拍の順に。同じ拍は後に書かれたもの */
export function parseLyrics(value: unknown): SfxLyric[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const byBeat = new Map<number, string>();
	for (const item of value) {
		if (!Array.isArray(item) || item.length !== 2) continue;
		const [beat, text] = item;
		if (typeof beat !== 'number' || !Number.isFinite(beat) || beat < 0 || typeof text !== 'string') continue;
		byBeat.set(beat, cleanText(text, LIMITS.lyricLength));
	}
	const lines = [...byBeat].sort((a, b) => a[0] - b[0]).slice(0, LIMITS.lyricLines);
	return lines.some(([, text]) => text) ? lines : undefined;
}

/** 曲の長さ（拍）を超える行を外す。使える行が無ければ undefined */
function lyricsWithin(lyrics: SfxLyric[] | undefined, beats: number): SfxLyric[] | undefined {
	const lines = lyrics?.filter(([b]) => b <= beats);
	return lines?.some(([, text]) => text) ? lines : undefined;
}

/** 再生位置（拍）で出す歌詞の行（最初の行より前は undefined） */
export function lyricAt(lyrics: SfxLyric[], beat: number): string | undefined {
	let line: string | undefined;
	for (const [b, text] of lyrics) {
		if (b > beat) break;
		line = text;
	}
	return line;
}

function songOf(tracks: SfxTrack[], beats: number, bpm: number, rest: Omit<SfxSong, 'tracks' | 'beats' | 'seconds' | 'bpm'>): SfxSong {
	return { ...rest, tracks, beats, bpm, seconds: (beats * 60) / bpm };
}

/**
 * 曲（JP-03）を読む。範囲から少し外れた譜面も直して鳴らす。
 * tracks が空でも歌詞があれば、歌詞だけのフォーク（JP-08）として読む（tracks は空のまま）
 */
export function parseSong(event: NostrEvent): SfxParsed<SfxSong> {
	const json = parseJson(event.content);
	if (!json || !Array.isArray(json.tracks)) return { ok: false, reason: 'invalid' };
	if (json.version !== undefined && json.version !== 1) return { ok: false, reason: 'invalid' };
	const lyrics = parseLyrics(json.lyrics);
	if (json.tracks.length === 0 && !lyrics) return { ok: false, reason: 'withdrawn' };
	const bpm =
		typeof json.bpm === 'number' && Number.isFinite(json.bpm) ? clamp(json.bpm, LIMITS.bpmMin, LIMITS.bpmMax) : LIMITS.bpmDefault;
	const tracks: SfxTrack[] = [];
	let beats = 0;
	for (const raw of json.tracks.slice(0, LIMITS.tracks)) {
		const r = parseTrack(raw);
		if (!r) continue;
		tracks.push(r.track);
		beats = Math.max(beats, r.beats);
	}
	if (tracks.length === 0 && (json.tracks.length > 0 || !lyrics)) return { ok: false, reason: 'invalid' };
	return {
		ok: true,
		value: songOf(tracks, beats, bpm, {
			title: cleanTitle(json.title, sfxSlug(dTag(event))),
			loop: json.loop === true,
			collab: json.collab === true,
			rawBpm: json.bpm,
			// 歌詞だけのフォークは、重ねたあとの長さで比べる（mergeForkSongs）
			lyrics: tracks.length > 0 ? lyricsWithin(lyrics, beats) : lyrics,
			lyricsBy: lyrics ? event.pubkey : undefined
		})
	};
}

// ---- フォーク（JP-04） ----

export type SfxForkTags = { rootId: string; parentId: string; relays: string[]; parentAuthor?: string };

const HEX64 = /^[0-9a-f]{64}$/;

/** フォークの参照（e タグの root・parent）。parent が無ければフォークではない（undefined） */
export function sfxForkTags(event: NostrEvent): SfxForkTags | undefined {
	let rootId = '';
	let parentId = '';
	const relays: string[] = [];
	for (const tag of event.tags) {
		if (tag[0] !== 'e' || !tag[1]) continue;
		const id = tag[1].toLowerCase();
		if (!HEX64.test(id)) continue;
		if (tag[3] === 'root' && !rootId) rootId = id;
		if (tag[3] === 'parent' && !parentId) parentId = id;
		if (tag[2]?.startsWith('wss://') && !relays.includes(tag[2])) relays.push(tag[2]);
	}
	if (!parentId) return undefined;
	// a タグはすぐ上の曲のアドレス（30078:<pubkey>:<d>）。作者の書き込みリレーを探すヒントにだけ使う
	const a = event.tags.find((t) => t[0] === 'a' && t[1]?.startsWith(`${SFX_KIND}:`))?.[1]?.split(':')[1];
	return { rootId: rootId || parentId, parentId, relays, parentAuthor: a && HEX64.test(a) ? a : undefined };
}

/**
 * フォークをたどった結果。
 * - pending: まだ取りに行っている曲がある（need に、取りに行く ID）
 * - ok: chain に原曲から開いた曲までの順で並ぶ
 * - broken: 取れない・削除された・原曲が collab でない・bpm が違う・循環する、のどれか（JP-04 の「検証できない」）
 */
export type SfxForkChain =
	| { status: 'pending'; need: { id: string; relays: string[]; author?: string } }
	| { status: 'ok'; chain: { event: NostrEvent; song: SfxSong }[] }
	| { status: 'broken' };

/**
 * フォークを原曲までたどる。lookup は ID からイベントを返す（まだ無ければ undefined、見つからない・削除されたなら null）。
 * フォークでない曲には使わない（sfxForkTags が undefined のもの）
 */
export function resolveSfxFork(event: NostrEvent, lookup: (id: string) => NostrEvent | null | undefined): SfxForkChain {
	const first = parseSong(event);
	if (!first.ok) return { status: 'broken' };
	const chain = [{ event, song: first.value }];
	const seen = new Set([event.id]);
	let cur = event;
	for (;;) {
		const tags = sfxForkTags(cur);
		if (!tags) break;
		if (seen.has(tags.parentId) || chain.length >= LIMITS.forkLevels) return { status: 'broken' };
		const parent = lookup(tags.parentId);
		if (parent === undefined) return { status: 'pending', need: { id: tags.parentId, relays: tags.relays, author: tags.parentAuthor } };
		if (parent === null || parent.id !== tags.parentId || sfxTypeOfEvent(parent) !== 'song') return { status: 'broken' };
		const song = parseSong(parent);
		if (!song.ok) return { status: 'broken' };
		chain.unshift({ event: parent, song: song.value });
		seen.add(parent.id);
		cur = parent;
	}
	const root = chain[0].song;
	if (!root.collab || chain.some((c) => c.song.rawBpm !== root.rawBpm)) return { status: 'broken' };
	return { status: 'ok', chain };
}

/**
 * 原曲から順にトラックを重ねた 1 つの曲にする。bpm と loop は原曲のもの。
 * 歌詞は開いた曲からさかのぼって、最初に歌詞を持つ曲のもの（JP-08）
 */
export function mergeForkSongs(chain: { event: NostrEvent; song: SfxSong }[]): SfxSong {
	const root = chain[0].song;
	const child = chain[chain.length - 1].song;
	const tracks: SfxTrack[] = [];
	for (const { song } of chain) for (const tr of song.tracks) if (tracks.length < LIMITS.tracks) tracks.push(tr);
	const beats = Math.max(0, ...tracks.map((tr) => tr.steps.reduce((sum, [, len]) => sum + len, 0)));
	const withLyrics = [...chain].reverse().find((c) => c.song.lyrics);
	return songOf(tracks, beats, root.bpm, {
		title: child.title,
		loop: root.loop,
		collab: root.collab,
		rawBpm: root.rawBpm,
		lyrics: lyricsWithin(withLyrics?.song.lyrics, beats),
		lyricsBy: withLyrics?.event.pubkey
	});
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
