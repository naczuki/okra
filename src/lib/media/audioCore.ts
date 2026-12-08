// 音声の添付で使う小さな決まりごと（Worker・画面・テストから使うので、ほかの部品を import しない）

/** 音声ファイルの拡張子（MIME タイプが空のときに見る。nostter・lumilumi と同じ並び） */
export const AUDIO_FILE_EXT = /\.(?:mp3|m4a|wav|ogg|oga|opus|aac|flac|weba)$/i;

/** 音声ファイルか（MIME タイプが audio/…、または空で拡張子が音声） */
export function isAudioFile(file: { type: string; name: string }): boolean {
	if (file.type) return file.type.startsWith('audio/');
	return AUDIO_FILE_EXT.test(file.name);
}

/** mp3 か（そのまま送れば、どのアップロード先・どの端末でも扱える） */
export function isMp3(type: string): boolean {
	return /^audio\/(?:mpeg|mp3|mpeg3|mpg)$/i.test(type.split(';')[0].trim());
}

/** mp3 に直したファイルの名前（「元の名前.mp3」） */
export function mp3Name(name: string): string {
	return `${name.replace(/\.[^.]+$/, '') || 'audio'}.mp3`;
}

/** mp3 に直すときのビットレート（声も音楽も十分に聞ける 128kbps） */
export const MP3_BITRATE = 128_000;
