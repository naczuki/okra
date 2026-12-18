/**
 * nokakoi の曲・効果音パック（nostr/sfx.ts）を Web Audio でその場で合成して鳴らす。
 * カードのボタンを押したときだけ読み込む（SfxCard から動的 import）。
 * 鳴るのは同時に1つだけ：別のを鳴らすと前のは止まる（仕様のおすすめ）。
 * 長い曲でも安定するよう、少し先（0.3 秒）までを 0.1 秒ごとに予約していく
 */
import type { SfxPack, SfxSong, SfxStep } from '../nostr/sfx';

type Playing = {
	stop: () => void;
};

let ctx: AudioContext | undefined;
let noiseBuffer: AudioBuffer | undefined;
let current: Playing | undefined;

const MASTER = 0.8;
const AHEAD = 0.3;
const TICK_MS = 100;

function audioContext(): AudioContext {
	if (!ctx) {
		const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
		ctx = new Ctor();
		noiseBuffer = undefined;
	}
	if (ctx.state === 'suspended') void ctx.resume();
	return ctx;
}

function noise(c: AudioContext): AudioBuffer {
	if (!noiseBuffer) {
		noiseBuffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
		const d = noiseBuffer.getChannelData(0);
		for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
	}
	return noiseBuffer;
}

function scheduleTone(
	c: AudioContext,
	out: AudioNode,
	wave: OscillatorType,
	freq: number,
	volume: number,
	when: number,
	duration: number,
	nodes: Set<AudioScheduledSourceNode>
) {
	const osc = c.createOscillator();
	const gain = c.createGain();
	osc.type = wave;
	osc.frequency.setValueAtTime(freq, when);
	// 始めは 2 ms（短い音はその 1/4）で立ち上げ、終わりまで直線で 0 に（JP-03「再生」）
	gain.gain.setValueAtTime(0, when);
	gain.gain.linearRampToValueAtTime(volume, when + Math.min(0.002, duration / 4));
	gain.gain.linearRampToValueAtTime(0.0001, when + duration);
	osc.connect(gain);
	gain.connect(out);
	nodes.add(osc);
	osc.onended = () => {
		nodes.delete(osc);
		osc.disconnect();
		gain.disconnect();
	};
	osc.start(when);
	osc.stop(when + duration);
}

function scheduleNoise(c: AudioContext, out: AudioNode, volume: number, when: number, duration: number, nodes: Set<AudioScheduledSourceNode>) {
	const src = c.createBufferSource();
	const filter = c.createBiquadFilter();
	const gain = c.createGain();
	const d = Math.max(duration, 0.03);
	src.buffer = noise(c);
	src.loop = true;
	filter.type = 'lowpass';
	filter.frequency.value = 4000;
	gain.gain.setValueAtTime(volume, when);
	gain.gain.exponentialRampToValueAtTime(0.0001, when + d);
	src.connect(filter);
	filter.connect(gain);
	gain.connect(out);
	nodes.add(src);
	src.onended = () => {
		nodes.delete(src);
		src.disconnect();
		filter.disconnect();
		gain.disconnect();
	};
	src.start(when, Math.random() * 1.5);
	src.stop(when + d + 0.02);
}

/** 鳴っているものを止める */
export function stopSfx() {
	const p = current;
	current = undefined;
	p?.stop();
}

function begin(onStop: () => void) {
	stopSfx();
	const c = audioContext();
	const out = c.createGain();
	out.gain.value = MASTER;
	out.connect(c.destination);
	const nodes = new Set<AudioScheduledSourceNode>();
	let timer: ReturnType<typeof setInterval> | undefined;
	const playing: Playing = {
		stop() {
			if (timer !== undefined) clearInterval(timer);
			for (const n of nodes) {
				try {
					n.stop();
				} catch {
					// もう止まっている
				}
			}
			out.disconnect();
			if (current === playing) current = undefined;
			onStop();
		}
	};
	current = playing;
	return {
		c,
		out,
		nodes,
		playing,
		setTimer(t: ReturnType<typeof setInterval>) {
			timer = t;
		}
	};
}

/** 鳴らしている曲の、トラックごとの出す・出さないを切り替える（フォークの「全部・原曲・追加トラック」） */
export type SongControl = { setMask: (mask: boolean[]) => void };

/**
 * 曲を鳴らす。loop の曲は止めるまで繰り返す。
 * onTick には再生位置（秒、ループ中は1周の中の位置）を渡す。止まったら onStop。
 * mask で false のトラックは鳴らさない（長さ・ループは変わらない。途中で切り替えても位置はそのまま）
 */
export function playSong(song: SfxSong, onTick: (seconds: number) => void, onStop: () => void, mask?: boolean[]): SongControl {
	const { c, out, nodes, playing, setTimer } = begin(onStop);
	const spb = 60 / song.bpm;
	const trackOuts = song.tracks.map((_, i) => {
		const g = c.createGain();
		g.gain.value = mask?.[i] === false ? 0 : 1;
		g.connect(out);
		return g;
	});
	const notes: { out: GainNode; wave: SfxSong['tracks'][number]['wave']; freq: number; volume: number; start: number; duration: number }[] = [];
	song.tracks.forEach((track, i) => {
		let beat = 0;
		for (const [freq, len] of track.steps) {
			if (freq > 0) notes.push({ out: trackOuts[i], wave: track.wave, freq, volume: track.volume, start: beat * spb, duration: len * spb });
			beat += len;
		}
	});
	notes.sort((a, b) => a.start - b.start);
	const total = song.seconds;
	let cycle = c.currentTime + 0.05;
	let index = 0;
	const tick = () => {
		if (current !== playing) return;
		const horizon = c.currentTime + AHEAD;
		for (;;) {
			if (index >= notes.length) {
				if (!song.loop || cycle + total > horizon) break;
				cycle += total;
				index = 0;
				continue;
			}
			const n = notes[index];
			const when = cycle + n.start;
			if (when > horizon) break;
			index++;
			const at = Math.max(when, c.currentTime + 0.01);
			const remaining = n.duration - (at - when);
			if (remaining <= 0) continue;
			if (n.wave === 'noise') scheduleNoise(c, n.out, n.volume, at, remaining, nodes);
			else scheduleTone(c, n.out, n.wave, n.freq, n.volume, at, remaining, nodes);
		}
		const pos = c.currentTime - cycle;
		if (!song.loop && pos >= total + 0.05) {
			playing.stop();
			return;
		}
		onTick(Math.min(Math.max(pos, 0), total));
	};
	setTimer(setInterval(tick, TICK_MS));
	tick();
	return {
		setMask(next) {
			trackOuts.forEach((g, i) => g.gain.setTargetAtTime(next[i] === false ? 0 : 1, c.currentTime, 0.01));
		}
	};
}

/** パックの音を1つ鳴らす。鳴り終わったら onStop */
export function playPackSound(pack: SfxPack, steps: SfxStep[], onStop: () => void) {
	const { c, out, nodes, playing, setTimer } = begin(onStop);
	let when = c.currentTime + 0.02;
	for (const [freq, len] of steps) {
		if (freq > 0) scheduleTone(c, out, pack.wave, freq, pack.volume, when, len, nodes);
		when += len;
	}
	const end = when;
	setTimer(
		setInterval(() => {
			if (current === playing && c.currentTime > end + 0.05) playing.stop();
		}, TICK_MS)
	);
}
