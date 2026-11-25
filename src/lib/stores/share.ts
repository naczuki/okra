/**
 * ほかのアプリの「共有」で受け取ったもの（Web Share Target。manifest の share_target で / に title・text・url が付いて開く）を、
 * 投稿の本文にする。text に url や title が入っている（Android の Chrome など）ときは重ねて入れない
 */
export function sharedText(params: { get(name: string): string | null }): string {
	const title = params.get('title')?.trim() ?? '';
	const text = params.get('text')?.trim() ?? '';
	const url = params.get('url')?.trim() ?? '';
	const parts: string[] = [];
	if (title && !text.includes(title) && !url.includes(title)) parts.push(title);
	if (text) parts.push(text);
	if (url && !text.includes(url)) parts.push(url);
	return parts.join('\n');
}
