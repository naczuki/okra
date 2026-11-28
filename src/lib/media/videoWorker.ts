/// <reference lib="webworker" />
/**
 * 動画の圧縮（Mediabunny）を画面と別のスレッドで動かす。作り方は eHagaki に合わせる（videoCore.ts）。
 * 縮めないとき・縮められなかったときは skip を返し、画面側が元のファイルをそのまま使う
 */
import {
	ALL_FORMATS,
	BlobSource,
	BufferTarget,
	Conversion,
	Input,
	Mp4OutputFormat,
	Output,
	QUALITY_HIGH,
	QUALITY_LOW,
	QUALITY_MEDIUM,
	canEncodeAudio,
	canEncodeVideo,
	type InputAudioTrack,
	type InputVideoTrack,
	type Quality
} from 'mediabunny';
import { VIDEO_PRESETS, videoResize, type VideoLevel } from './videoCore';

type Request = { type: 'convert'; file: File; level: VideoLevel };
type Reply =
	| { type: 'progress'; value: number }
	| { type: 'done'; buffer: ArrayBuffer }
	| { type: 'skip'; reason: string }
	| { type: 'error'; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (reply: Reply, transfer: Transferable[] = []) => scope.postMessage(reply, transfer);

const QUALITY: Record<VideoLevel, Quality> = { high: QUALITY_HIGH, medium: QUALITY_MEDIUM, low: QUALITY_LOW };

/** ブラウザが AAC を書き出せないときは、AAC のエンコーダ（wasm）を足す（eHagaki と同じ） */
let aacReady: Promise<void> | null = null;
function ensureAacEncoder(): Promise<void> {
	aacReady ??= import('@mediabunny/aac-encoder').then(({ registerAacEncoder }) => registerAacEncoder());
	return aacReady;
}

async function videoOptions(track: InputVideoTrack, level: VideoLevel) {
	const width = await track.getDisplayWidth();
	const height = await track.getDisplayHeight();
	const { options, size } = videoResize(width, height, VIDEO_PRESETS[level].maxSize);
	return { options: { codec: 'avc' as const, forceTranscode: true, quality: QUALITY[level], ...options }, size };
}

async function audioOptions(track: InputAudioTrack, level: VideoLevel) {
	// 読めない音声は Mediabunny に任せる（そのまま入れられなければ、その音声は捨てられ、下で元のファイルを使う）
	if (!track.codec || !(await track.canDecode())) return {};
	const preset = VIDEO_PRESETS[level];
	const opts = {
		numberOfChannels: preset.audioChannels ?? track.numberOfChannels,
		sampleRate: preset.audioSampleRate ?? track.sampleRate,
		quality: QUALITY[level]
	};
	if (!(await canEncodeAudio('aac', opts))) await ensureAacEncoder();
	return (await canEncodeAudio('aac', opts)) ? { codec: 'aac' as const, forceTranscode: true, ...opts } : {};
}

async function audioTrackCount(blob: Blob): Promise<number> {
	const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
	try {
		return (await input.getAudioTracks()).length;
	} finally {
		input.dispose();
	}
}

async function convert(file: File, level: VideoLevel): Promise<Reply> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const videoTracks = await input.getVideoTracks();
		const audioTracks = await input.getAudioTracks();
		const main = videoTracks[0];
		if (!main) return { type: 'skip', reason: '映像がありません' };
		const mainOptions = await videoOptions(main, level);
		if (!(await main.canDecode()) || !(await canEncodeVideo('avc', { ...mainOptions.size, quality: QUALITY[level] }))) {
			return { type: 'skip', reason: 'この端末では H.264 に書き出せません' };
		}
		const target = new BufferTarget();
		const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
		const conversion = await Conversion.init({
			input,
			output,
			video: async (track) => (track === main ? mainOptions.options : (await videoOptions(track, level)).options),
			audio: (track) => audioOptions(track, level),
			showWarnings: false
		});
		// 映像か音声が捨てられるなら、縮めない（音が消えたりしないように）
		if (!conversion.isValid || conversion.discardedTracks.some(({ track }) => track.isVideoTrack() || track.isAudioTrack())) {
			return { type: 'skip', reason: '書き出せない映像・音声があります' };
		}
		conversion.onProgress = (value) => post({ type: 'progress', value });
		await conversion.execute();
		const buffer = target.buffer;
		if (!buffer) throw new Error('書き出した動画がありません');
		if (buffer.byteLength >= file.size) return { type: 'skip', reason: '縮小してもファイルサイズが小さくなりません' };
		if (audioTracks.length > 0 && (await audioTrackCount(new Blob([buffer]))) < audioTracks.length) {
			return { type: 'skip', reason: '縮小すると音声が消えます' };
		}
		return { type: 'done', buffer };
	} finally {
		input.dispose();
	}
}

scope.onmessage = async (e: MessageEvent<Request>) => {
	if (e.data?.type !== 'convert') return;
	try {
		const reply = await convert(e.data.file, e.data.level);
		post(reply, reply.type === 'done' ? [reply.buffer] : []);
	} catch (err) {
		post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
	}
};
