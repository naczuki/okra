/// <reference lib="webworker" />
/**
 * 音声を mp3 に直す（Mediabunny）。アップロード先が mp3 しか受け付けないとき（share.yabu.me など）に、
 * m4a・wav・ogg などを画面と別のスレッドで直す。ブラウザは mp3 を書き出せないので LAME（wasm）を足す
 */
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp3OutputFormat, Output, canEncodeAudio } from 'mediabunny';
import { MP3_BITRATE } from './audioCore';

type Request = { type: 'convert'; file: File };
type Reply = { type: 'progress'; value: number } | { type: 'done'; buffer: ArrayBuffer } | { type: 'error'; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (reply: Reply, transfer: Transferable[] = []) => scope.postMessage(reply, transfer);

let mp3Ready: Promise<void> | null = null;
async function ensureMp3Encoder(): Promise<void> {
	if (await canEncodeAudio('mp3')) return;
	mp3Ready ??= import('@mediabunny/mp3-encoder').then(({ registerMp3Encoder }) => registerMp3Encoder());
	return mp3Ready;
}

async function convert(file: File): Promise<Reply> {
	await ensureMp3Encoder();
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		if ((await input.getAudioTracks()).length === 0) return { type: 'error', message: '音声がありません' };
		const target = new BufferTarget();
		const output = new Output({ target, format: new Mp3OutputFormat() });
		const conversion = await Conversion.init({
			input,
			output,
			video: { discard: true },
			audio: { codec: 'mp3', bitrate: MP3_BITRATE },
			showWarnings: false
		});
		if (!conversion.isValid) return { type: 'error', message: 'この音声は mp3 に直せません' };
		conversion.onProgress = (value) => post({ type: 'progress', value });
		await conversion.execute();
		const buffer = target.buffer;
		if (!buffer || buffer.byteLength === 0) return { type: 'error', message: '書き出した音声がありません' };
		return { type: 'done', buffer };
	} finally {
		input.dispose();
	}
}

scope.onmessage = async (e: MessageEvent<Request>) => {
	if (e.data?.type !== 'convert') return;
	try {
		const reply = await convert(e.data.file);
		post(reply, reply.type === 'done' ? [reply.buffer] : []);
	} catch (err) {
		post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
	}
};
