// 検索をタブとして保存する（2026-12-04 にユーザーと決めた A・A 案）。
// ログインしていて署名方法が NIP-44 に対応していれば、アプリ専用データ（kind:30078、d = okra/saved-searches）に
// 自分宛てに暗号化して保存し、ほかの端末でも同じタブを出す（検索語はリレーやほかの人からは読めない）。
// 対応していない・ログインしていないときは、この端末だけ（localStorage）に保存する
import { fetchLatest, publish, replaceableCreatedAt } from './client';
import { decryptSelfText, encryptSelfText } from './privateItems';
import { isReadOnly } from '../stores/readOnly';
import {
	conditionKey,
	newSavedSearchId,
	parseSavedSearches,
	stringifySavedSearches,
	type SavedSearch
} from './savedSearch';
import type { NostrEvent } from './types';
import { t } from '../i18n';

export const SAVED_SEARCHES_D = 'okra/saved-searches';

/** 端末に覚えておく分（同期する分の写しと、この端末だけの分） */
interface Stored {
	synced: SavedSearch[];
	/** 写しの元のイベントの時刻（古いもので上書きしないため） */
	syncedAt: number;
	/** 写しの元のイベントの ID（同じ版をもう一度復号しないため。前の形式の保存には無い） */
	syncedId?: string;
	local: SavedSearch[];
}

class SavedSearches {
	/** 同期している分（復号できたもの） */
	synced = $state.raw<SavedSearch[]>([]);
	/** この端末だけの分 */
	local = $state.raw<SavedSearch[]>([]);
	/** 全部（同期している分 → この端末だけの分の順。タブはこの並びで足す） */
	get items(): SavedSearch[] {
		return [...this.synced, ...this.local];
	}
	#pubkey: string | null = null;
	#syncedAt = 0;
	#syncedId: string | undefined;
	/** 同期の分を読めなかった（復号できなかった）。上書きして消さないよう、保存を止める */
	#unreadable = false;

	get(id: string): SavedSearch | undefined {
		return this.items.find((s) => s.id === id);
	}

	/** 同じ条件のものがあれば、それ（except の見分けのものは除く） */
	findSame(s: SavedSearch, except?: string): SavedSearch | undefined {
		const key = conditionKey(s);
		return this.items.find((x) => x.id !== except && conditionKey(x) === key);
	}

	// ---- 端末に覚える ----

	#key(pubkey: string | null) {
		return `okra.savedSearches.v1:${pubkey ?? ''}`;
	}

	#store() {
		try {
			const data: Stored = {
				synced: this.synced,
				syncedAt: this.#syncedAt,
				syncedId: this.#syncedId,
				local: this.local
			};
			localStorage.setItem(this.#key(this.#pubkey), JSON.stringify(data));
		} catch {
			// 保存できなくても動作は続ける
		}
	}

	/** ログイン・ログアウトしたとき：その人（ログインしていなければ、ログインしていないとき）の分をすぐ出す */
	use(pubkey: string | null) {
		this.#pubkey = pubkey;
		this.#syncedAt = 0;
		this.#syncedId = undefined;
		this.#unreadable = false;
		let data: Partial<Stored> = {};
		try {
			const raw = localStorage.getItem(this.#key(pubkey));
			if (raw) data = JSON.parse(raw) as Partial<Stored>;
		} catch {
			data = {};
		}
		const parse = (list: unknown) => parseSavedSearches(JSON.stringify({ searches: list ?? [] }));
		this.synced = pubkey ? parse(data.synced) : [];
		this.#syncedAt = pubkey ? (data.syncedAt ?? 0) : 0;
		this.#syncedId = pubkey && typeof data.syncedId === 'string' ? data.syncedId : undefined;
		this.local = parse(data.local);
	}

	/**
	 * ログアウトしたとき：同期の分の写し（復号した平文）を端末から消す。
	 * この端末だけの分は端末にしか無い（消すと無くなる）ので残す。次にログインしたときに一度だけ復号を依頼する
	 */
	forgetSynced() {
		const pubkey = this.#pubkey;
		if (!pubkey) return;
		const key = this.#key(pubkey);
		try {
			const raw = localStorage.getItem(key);
			if (!raw) return;
			let local: unknown[] = [];
			try {
				const data = JSON.parse(raw) as Partial<Stored>;
				if (Array.isArray(data.local)) local = data.local;
			} catch {
				// 読めない保存は消す
			}
			if (local.length === 0) localStorage.removeItem(key);
			else localStorage.setItem(key, JSON.stringify({ synced: [], syncedAt: 0, local }));
		} catch {
			// localStorage が使えない環境では何もしない
		}
	}

	/** 取ってきた保存（kind:30078）を読む。復号は待たせない（呼ぶ側で待たない） */
	async load(pubkey: string, event: NostrEvent | undefined) {
		if (!event || event.created_at < this.#syncedAt) return;
		// 同じ版はもう読んで端末に覚えてある。復号を頼まない（ログインのたびに署名アプリの確認が出ないように）
		if (event.id === this.#syncedId && !this.#unreadable) return;
		try {
			const list = event.content ? parseSavedSearches(await decryptSelfText(event.content, pubkey)) : [];
			if (this.#pubkey !== pubkey) return;
			this.synced = list;
			this.#syncedAt = event.created_at;
			this.#syncedId = event.id;
			this.#unreadable = false;
			this.#store();
		} catch {
			// 読めなかったら、前に覚えていた分のまま出す（保存はしない）
			if (this.#pubkey === pubkey) this.#unreadable = true;
		}
	}

	// ---- 変える ----

	/** 同期できるか（ログインしていて、署名方法が NIP-44 の暗号化に対応している） */
	canSync(): boolean {
		// 見るだけでログインしているときは暗号化・署名できないので、この端末にだけ保存する
		return !!this.#pubkey && !!window.nostr?.nip44 && !isReadOnly();
	}

	/**
	 * 同期の分を、最新版を取り直してから変えて保存する（別の端末での変更を消さないため）。
	 * relays は自分のデータを探すリレー
	 */
	async #changeSynced(change: (cur: SavedSearch[]) => SavedSearch[], relays: { relays: string[]; withDefault: boolean }) {
		const pubkey = this.#pubkey;
		if (!pubkey) throw new Error(t.errors.notLoggedIn);
		const latest = await fetchLatest(
			{ kinds: [30078], authors: [pubkey], '#d': [SAVED_SEARCHES_D] },
			{ ...relays, timeout: 6000 }
		);
		if (!latest && this.synced.length > 0) throw new Error(t.errors.savedSearchesFailed);
		let cur: SavedSearch[] = [];
		if (latest?.content) {
			try {
				cur = parseSavedSearches(await decryptSelfText(latest.content, pubkey));
			} catch {
				throw new Error(t.errors.savedSearchesUnreadable);
			}
		} else if (this.#unreadable) {
			throw new Error(t.errors.savedSearchesUnreadable);
		}
		const next = change(cur);
		const content = await encryptSelfText(stringifySavedSearches(next), pubkey, t.errors.whatSaveSearch);
		const event = await publish({
			kind: 30078,
			content,
			tags: [['d', SAVED_SEARCHES_D]],
			created_at: replaceableCreatedAt(latest)
		});
		if (this.#pubkey !== pubkey) return;
		this.synced = next;
		this.#syncedAt = event.created_at;
		this.#syncedId = event.id;
		this.#unreadable = false;
		this.#store();
	}

	/**
	 * 保存する。同じ条件のものがあれば保存せずに false
	 */
	async add(
		s: Omit<SavedSearch, 'id'>,
		relays: { relays: string[]; withDefault: boolean }
	): Promise<boolean> {
		const item: SavedSearch = { ...s, id: newSavedSearchId() };
		if (this.findSame(item)) return false;
		if (this.canSync()) {
			let added = true;
			await this.#changeSynced((cur) => {
				// 別の端末で同じ条件を保存していたら、足さない
				const key = conditionKey(item);
				if (cur.some((x) => conditionKey(x) === key)) {
					added = false;
					return cur;
				}
				return [...cur, item];
			}, relays);
			return added;
		}
		this.local = [...this.local, item];
		this.#store();
		return true;
	}

	/**
	 * 条件（と名前）を今の検索に置きかえる（2026-12-04 にユーザーと決めた「タブを更新」）。
	 * ほかのタブと同じ条件になるなら更新せずに false
	 */
	async update(
		id: string,
		s: Omit<SavedSearch, 'id'>,
		relays: { relays: string[]; withDefault: boolean }
	): Promise<boolean> {
		const item: SavedSearch = { ...s, name: s.name.trim() || s.query.trim(), id };
		if (this.findSame(item, id)) return false;
		if (this.local.some((x) => x.id === id)) {
			this.local = this.local.map((x) => (x.id === id ? item : x));
			this.#store();
			return true;
		}
		let updated = true;
		await this.#changeSynced((cur) => {
			const key = conditionKey(item);
			// 別の端末で外していたら、更新しない
			if (!cur.some((x) => x.id === id)) throw new Error(t.search.toastTabGone);
			if (cur.some((x) => x.id !== id && conditionKey(x) === key)) {
				updated = false;
				return cur;
			}
			return cur.map((x) => (x.id === id ? item : x));
		}, relays);
		return updated;
	}

	/** 外す */
	async remove(id: string, relays: { relays: string[]; withDefault: boolean }) {
		if (this.local.some((s) => s.id === id)) {
			this.local = this.local.filter((s) => s.id !== id);
			this.#store();
			return;
		}
		await this.#changeSynced((cur) => cur.filter((s) => s.id !== id), relays);
	}

	/** 名前を変える */
	async rename(id: string, name: string, relays: { relays: string[]; withDefault: boolean }) {
		const n = name.trim();
		if (!n) return;
		if (this.local.some((s) => s.id === id)) {
			this.local = this.local.map((s) => (s.id === id ? { ...s, name: n } : s));
			this.#store();
			return;
		}
		await this.#changeSynced((cur) => cur.map((s) => (s.id === id ? { ...s, name: n } : s)), relays);
	}
}

export const savedSearches = new SavedSearches();
