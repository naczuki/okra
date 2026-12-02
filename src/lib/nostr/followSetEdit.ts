import { t } from '../i18n';
// フォローセット（NIP-51 kind:30000）の書き換え。公開の項目（タグ）と、復号した非公開の項目を受け取り、
// 名前・ユーザーの足し外し・入れ方（公開／非公開）の変更を当てる。ほかのタグや、p 以外の非公開の項目はそのまま残す
const HEX64 = /^[0-9a-f]{64}$/;

/** リストの入れ方。公開と非公開が混ざっているもの（ほかのクライアントで作ったもの）は mixed */
export type FollowSetMode = 'public' | 'private' | 'mixed';

export interface FollowSetChange {
	/** 新しい名前（title タグ）。undefined なら変えない */
	title?: string;
	add?: string[];
	remove?: string[];
	/** 入れ方をそろえる（全員をそちらに移す）。undefined なら今のまま */
	mode?: 'public' | 'private';
}

const isUser = (t: string[]) => t[0] === 'p' && HEX64.test(t[1] ?? '');

/** 公開・非公開それぞれにユーザーがいるかで入れ方を決める。誰もいなければ、非公開の入れ物（暗号文）があるかで決める */
export function modeOf(publicTags: string[][], privateTags: string[][], hasPrivateContainer: boolean): FollowSetMode {
	const pub = publicTags.some(isUser);
	const priv = privateTags.some(isUser);
	if (pub && priv) return 'mixed';
	if (priv) return 'private';
	if (pub) return 'public';
	return hasPrivateContainer ? 'private' : 'public';
}

export function applyFollowSetChange(
	publicTags: string[][],
	privateTags: string[][],
	change: FollowSetChange,
	hasPrivateContainer: boolean
): {
	publicTags: string[][];
	privateTags: string[][];
	publicChanged: boolean;
	privateChanged: boolean;
	/** content に暗号文を置くか（非公開のリストは、誰もいなくても空の暗号文を置いて非公開だと分かるようにする） */
	privateContainer: boolean;
} {
	let pub = publicTags.map((t) => [...t]);
	let priv = privateTags.map((t) => [...t]);
	const current = modeOf(pub, priv, hasPrivateContainer);

	const remove = new Set(change.remove ?? []);
	if (remove.size > 0) {
		pub = pub.filter((t) => !(isUser(t) && remove.has(t[1])));
		priv = priv.filter((t) => !(isUser(t) && remove.has(t[1])));
	}

	// 入れ方をそろえる：もう一方にいるユーザーを移す（重なっていれば1つにする）
	if (change.mode === 'private') {
		const have = new Set(priv.filter(isUser).map((t) => t[1]));
		for (const t of pub.filter(isUser)) if (!have.has(t[1])) (have.add(t[1]), priv.push(t));
		pub = pub.filter((t) => !isUser(t));
	} else if (change.mode === 'public') {
		const have = new Set(pub.filter(isUser).map((t) => t[1]));
		for (const t of priv.filter(isUser)) if (!have.has(t[1])) (have.add(t[1]), pub.push(t));
		priv = priv.filter((t) => !isUser(t));
	}

	// 足すのは、そろえた先か今の入れ方のほう（混ざっているときは公開）
	const target = change.mode ?? (current === 'private' ? 'private' : 'public');
	const present = new Set([...pub, ...priv].filter(isUser).map((t) => t[1]));
	for (const pk of change.add ?? []) {
		const v = pk.toLowerCase();
		if (!HEX64.test(v)) throw new Error(t.errors.badPubkey);
		if (present.has(v)) continue;
		present.add(v);
		(target === 'private' ? priv : pub).push(['p', v]);
	}

	if (change.title !== undefined) {
		const title = change.title.trim();
		if (!title) throw new Error(t.errors.needListName);
		const i = pub.findIndex((t) => t[0] === 'title');
		if (i >= 0) pub[i] = ['title', title];
		else {
			const d = pub.findIndex((t) => t[0] === 'd');
			pub.splice(d + 1, 0, ['title', title]);
		}
	}

	return {
		publicTags: pub,
		privateTags: priv,
		publicChanged: JSON.stringify(pub) !== JSON.stringify(publicTags),
		privateChanged: JSON.stringify(priv) !== JSON.stringify(privateTags),
		privateContainer: priv.length > 0 || (change.mode ?? current) === 'private'
	};
}
