// 書きかけの記事（長文記事 kind:30023）の下書き。この端末（localStorage）にだけ残し、リレーには送らない
// （2026-12-03 にユーザーと決めた。NIP-23 の kind:30024 は非推奨で中身を誰でも読めるため使わない）。
// アカウントごとに分けて、新しい順に DRAFT_MAX 件まで覚える
import { emptyArticleForm, type ArticleForm } from '../nostr/articleEdit';
import { loadJson, saveJson } from './storage';

const KEY = 'okra.articleDrafts.v1';
/** アカウントごとに覚えておく数 */
export const DRAFT_MAX = 30;

export interface ArticleDraft {
	/** 下書きの見分け */
	id: string;
	/** 書き直している公開済みの記事（kind:pubkey:d）。新しい記事なら無し */
	address?: string;
	form: ArticleForm;
	/** 最後に残した時刻（ミリ秒） */
	updatedAt: number;
}

type Store = Record<string, ArticleDraft[]>;

function isDraft(v: unknown): v is ArticleDraft {
	if (!v || typeof v !== 'object') return false;
	const d = v as Record<string, unknown>;
	const f = d.form as Record<string, unknown> | undefined;
	return (
		typeof d.id === 'string' &&
		typeof d.updatedAt === 'number' &&
		(d.address === undefined || typeof d.address === 'string') &&
		!!f &&
		typeof f === 'object' &&
		Object.keys(emptyArticleForm()).every((k) => typeof f[k] === 'string')
	);
}

function load(): Store {
	const raw = loadJson<Store>(KEY, {});
	const out: Store = {};
	for (const [pk, list] of Object.entries(raw)) {
		if (Array.isArray(list)) out[pk] = list.filter(isDraft);
	}
	return out;
}

const store = $state<Store>(typeof localStorage === 'undefined' ? {} : load());

// ほかのタブで書いた下書きも一覧に出す
if (typeof window !== 'undefined') {
	window.addEventListener('storage', (e) => {
		if (e.key !== KEY) return;
		const next = load();
		for (const k of Object.keys(store)) if (!(k in next)) delete store[k];
		Object.assign(store, next);
	});
}

/** そのアカウントの下書き（新しい順） */
export function draftsOf(pubkey: string | undefined): ArticleDraft[] {
	if (!pubkey) return [];
	return [...(store[pubkey] ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function findDraft(pubkey: string, id: string): ArticleDraft | undefined {
	return store[pubkey]?.find((d) => d.id === id);
}

/** 公開済みの記事を書き直している下書き */
export function draftOfAddress(pubkey: string, address: string): ArticleDraft | undefined {
	return store[pubkey]?.find((d) => d.address === address);
}

export function newDraftId(): string {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 下書きを残す（同じ id のものは入れ替える）。多すぎる古いものは捨てる */
export function saveDraft(pubkey: string, draft: ArticleDraft) {
	const list = (store[pubkey] ?? []).filter((d) => d.id !== draft.id);
	store[pubkey] = [draft, ...list].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, DRAFT_MAX);
	saveJson(KEY, $state.snapshot(store));
}

export function removeDraft(pubkey: string, id: string) {
	const list = store[pubkey];
	if (!list) return;
	store[pubkey] = list.filter((d) => d.id !== id);
	saveJson(KEY, $state.snapshot(store));
}

/** 何も書いていない（残す意味が無い）入力欄か */
export function isBlankForm(form: ArticleForm): boolean {
	return !form.title.trim() && !form.content.trim() && !form.summary.trim() && !form.image.trim() && !form.topics.trim();
}
