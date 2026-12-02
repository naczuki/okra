/**
 * ホイールでタブを切り替える（横のメニュー SideMenu.svelte と、下のタブの見出し SwipeTabs.svelte で使う）。
 * トラックパッドは細かく何度も届くので、ためてから1つ進め、切り替えたら少し間を置く。端のタブでは止まる（ループしない）
 */
const WHEEL_STEP = 60;
const WHEEL_GAP_MS = 180;

export function wheelStepper(step: (dir: 1 | -1) => void) {
	let sum = 0;
	let last = 0;
	/** 縦のホイールの量を渡す。1つ進めたら true */
	return (e: WheelEvent): boolean => {
		const dy = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
		if (Math.sign(dy) !== Math.sign(sum)) sum = 0;
		sum += dy;
		const now = performance.now();
		if (Math.abs(sum) < WHEEL_STEP || now - last < WHEEL_GAP_MS) return false;
		step(sum > 0 ? 1 : -1);
		sum = 0;
		last = now;
		return true;
	};
}
