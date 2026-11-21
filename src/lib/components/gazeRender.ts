// DiceBear の Gaze（CC0 1.0、https://www.dicebear.com/styles/gaze/）で絵を作る。
// 大きい（gzip で 30KB ほど）ので、gazeAvatar.svelte.ts から後で読み込む
import { Avatar, Style } from '@dicebear/core';
import definition from '@dicebear/styles/gaze.json' with { type: 'json' };

const style = new Style(definition);

/** seed から作った Gaze の絵（data:image/svg+xml の URI）。既定ではアニメーションしない */
export function renderGaze(seed: string): string {
	return new Avatar(style, { seed }).toDataUri();
}
