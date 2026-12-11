/**
 * 後ろのタブ（ホーム・通知など）の読み込みを後回しにする。
 * /npub1… などをリロードしてプロフィールを開いたとき、後ろのホームが数百人分の投稿と通知を同時に頼むと、
 * リレーの返事がそちらで混んでプロフィールの投稿が出るのが遅れる（測って約1秒。2026-12-11 にユーザーと決めた）。
 * プロフィールの最初の投稿が出るまで（か、閉じるまで・時間切れまで）、後ろのタブを作らない
 */
export const background = $state({ held: false });

/** これより長くは待たせない（プロフィールの読み込みが止まっても、ホームは読めるように） */
const MAX_HOLD_MS = 6000;
let timer: ReturnType<typeof setTimeout> | undefined;

export function holdBackground() {
	background.held = true;
	clearTimeout(timer);
	timer = setTimeout(releaseBackground, MAX_HOLD_MS);
}

export function releaseBackground() {
	clearTimeout(timer);
	timer = undefined;
	background.held = false;
}
