// 取り消せない操作（削除など）の前に出す確認ダイアログ
export const confirmState = $state({
	open: false,
	title: '',
	message: '',
	okLabel: 'OK',
	danger: false
});

let resolver: ((ok: boolean) => void) | undefined;

export function confirmAction(opts: {
	title: string;
	message?: string;
	okLabel?: string;
	danger?: boolean;
}): Promise<boolean> {
	resolver?.(false);
	confirmState.title = opts.title;
	confirmState.message = opts.message ?? '';
	confirmState.okLabel = opts.okLabel ?? 'OK';
	confirmState.danger = opts.danger ?? false;
	confirmState.open = true;
	return new Promise((resolve) => (resolver = resolve));
}

export function settleConfirm(ok: boolean) {
	confirmState.open = false;
	const r = resolver;
	resolver = undefined;
	r?.(ok);
}
