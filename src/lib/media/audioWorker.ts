/// <reference lib="webworker" />
/**
 * 音声を mp3 に直す（Mediabunny）。アップロード先が mp3 しか受け付けないとき（share.yabu.me など）に、
 * m4a・wav・ogg などを画面と別のスレッドで直す。ブラウザは mp3 を書き出せないので LAME（wasm）を足す
 */
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp3OutputFormat, Output } from 'mediabunny';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import { MP3_BITRATE } from './audioCore';

type Request = { type: 'convert'; file: File };
type Reply = { type: 'progress'; value: number } | { type: 'done'; buffer: ArrayBuffer } | { type: 'error'; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (reply: Reply, transfer: Transferable[] = []) => scope.postMessage(reply, transfer);

// LAME（mp3 のエンコーダ）は、Worker の入口と同じファイルに入れて、ブラウザの答えによらずいつも足す。
// 前は必要なときだけ import() で読んでいたが、ビルドすると LAME の部分が別のファイルになり、そこから Worker の入口のファイルを
// import し直す形になる。iPadOS 27.2.1 の Safari では、その import で Mediabunny がもう1つ読み込まれ、LAME がそちらに登録されて
// 「mp3 に直せません（no_encodable_target_codec）」になった（12-08。Chromium は同じファイルを1つとして扱うので起きない）。
// Worker は音声を直すときだけ作るので、いっしょに読んでも普段の読み込みは重くならない
let mp3Ready = false;
function ensureMp3Encoder() {
	if (mp3Ready) return;
	registerMp3Encoder();
	mp3Ready = true;
}

async function convert(file: File): Promise<Reply> {
	ensureMp3Encoder();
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
		if (!conversion.isValid) {
			// 何が理由で直せないかを開発者ツールに残す（undecodable_source_codec・no_encodable_target_codec など）
			const reasons = conversion.discardedTracks.map((d) => d.reason).join(', ');
			console.warn('[audioWorker] mp3 に直せません：', reasons);
			return { type: 'error', message: `この音声は mp3 に直せません（${reasons}）` };
		}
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
