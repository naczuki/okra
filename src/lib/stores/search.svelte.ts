import type { Feed } from '../nostr/feed.svelte';
import type { NostrEvent } from '../nostr/types';

/** 検索したときの入力・絞り込み */
export type Inputs = {
	query: string;
	mentions: Record<string, string>;
	from: string;
	to: string;
	scope: 'follows' | 'list' | 'all';
	list: string;
	kinds: number[];
	otherKindsText: string;
	sinceDate: string;
	sinceTime: string;
	untilDate: string;
	untilTime: string;
};

/** 検索1回分の入力・絞り込み・結果（「戻る」で前の検索に戻すときに出し直す） */
type Snapshot = Inputs & {
	results: NostrEvent[];
	feed: Feed | undefined;
	users: string[];
	searched: boolean;
	lastQuery: string;
	filtersOpen: boolean;
	error: string;
	runKey: string;
	resultKey: string;
	/** 検索の途中で離れた（戻った）。出し直すときは探し直す */
	unfinished: boolean;
	/** 結果のスクロール位置 */
	scrollTop: number;
};

/** 取っておく検索の数（古いものから捨てる。捨てた検索に戻ったときは、今の表示のまま） */
const KEEP_ENTRIES = 30;

/**
 * 検索画面の入力と結果。設定「直近の検索結果を保持」（既定はオフ）がオンなら、画面を閉じても残し、
 * また開いたときにそのまま出す（ページを読み込み直すまで。2026-12-02 にユーザーと決めた。「前回の」などとは書かず、ただ残す）。
 * オフなら開くたびに空から始める。「クリア」で最初の状態に戻す
 */
class SearchState {
	query = $state('');
	/** 検索欄で @ の候補から選んで入れたユーザー（欄の @名前 → 公開鍵）。欄から @名前 を消したら使わない */
	mentions = $state<Record<string, string>>({});
	/** 絞り込みの from で選んだユーザー（公開鍵） */
	from = $state('');
	/** 絞り込みの to で選んだユーザー（公開鍵）。そのユーザー宛ての投稿だけにする */
	to = $state('');
	scope = $state<'follows' | 'list' | 'all'>('follows');
	/** 範囲が「リスト」のときに選んでいるリスト（フォローセットの d） */
	list = $state('');
	kinds = $state<number[]>([1]);
	otherKindsText = $state('');
	sinceDate = $state('');
	/** 期間の時刻（HH:MM、空なら開始は 0:00・終了は 23:59。日付が空なら今日） */
	sinceTime = $state('');
	untilDate = $state('');
	untilTime = $state('');
	/** 結果（イベントは中まで見張らない） */
	results = $state.raw<NostrEvent[]>([]);
	/**
	 * キーワード無しでユーザーだけを指定したときの、その人たちの投稿（検索リレーではなくふだんの読み込み）。
	 * これがあるときは results の代わりにこれを出し、上に users のプロフィールを出す
	 */
	feed = $state.raw<Feed | undefined>();
	users = $state.raw<string[]>([]);
	searched = $state(false);
	/** 最後に検索したときの検索欄（見出しに出す） */
	lastQuery = $state('');
	/** 絞り込みを開いているか */
	filtersOpen = $state(false);
	searching = $state(false);
	error = $state('');
	/** 新しく検索したら（クリアしたら）、前の検索の結果が後から届いても使わない */
	runId = 0;
	/** 実行中の検索の条件（検索欄・範囲・絞り込みをまとめたもの）。検索中にこれと違う条件になったら、検索し直せる */
	runKey = $state('');
	/** 出している結果の検索の条件（ID を開いたときは変えない）。これと違う条件で検索したら、履歴に積む */
	resultKey = '';
	/** 実行中の検索は、前の検索を中止して始めたものか（読み上げで知らせる） */
	restarted = $state(false);
	/** 実行中の検索を止める（リレーへの購読を閉じる） */
	private controller: AbortController | undefined;

	/** 検索ごとの入力・結果（キーは履歴の entry）。ページを読み込み直すと消える */
	private saved = new Map<number, Snapshot>();
	private lastEntry = 0;

	/** 出している結果を検索したときの入力（そのあと欄を書き換えても、戻ったときはこれを出す） */
	private ranInputs = $state.raw<Inputs | undefined>();

	private inputs(): Inputs {
		return {
			query: this.query,
			mentions: { ...this.mentions },
			from: this.from,
			to: this.to,
			scope: this.scope,
			list: this.list,
			kinds: [...this.kinds],
			otherKindsText: this.otherKindsText,
			sinceDate: this.sinceDate,
			sinceTime: this.sinceTime,
			untilDate: this.untilDate,
			untilTime: this.untilTime
		};
	}

	/** 出している結果を検索したときの入力（タブとして保存するときに使う） */
	get ran(): Readonly<Inputs> | undefined {
		return this.ranInputs;
	}

	/** 検索を始めたときに呼ぶ（そのときの入力を覚えておく） */
	markRan() {
		this.ranInputs = this.inputs();
	}

	/** 新しい検索の見分け（履歴の entry） */
	newEntry(): number {
		return ++this.lastEntry;
	}

	/** 今の入力・結果を、検索 entry のものとして取っておく */
	save(entry: number, scrollTop: number) {
		this.saved.delete(entry);
		const inputs = this.ranInputs ?? this.inputs();
		this.saved.set(entry, {
			...inputs,
			mentions: { ...inputs.mentions },
			kinds: [...inputs.kinds],
			results: this.results,
			feed: this.feed,
			users: this.users,
			searched: this.searched,
			lastQuery: this.lastQuery,
			filtersOpen: this.filtersOpen,
			error: this.error,
			runKey: this.runKey,
			resultKey: this.resultKey,
			unfinished: this.searching,
			scrollTop
		});
		while (this.saved.size > KEEP_ENTRIES) this.saved.delete(this.saved.keys().next().value!);
	}

	/**
	 * 取っておいた検索 entry を出し直す（実行中の検索は止める）。取っておいたものが無ければ何もしない。
	 * 出し直したら、そのときのスクロール位置と、途中で離れた検索だったか（探し直すか）を返す
	 */
	restore(entry: number): { scrollTop: number; unfinished: boolean } | undefined {
		const snap = this.saved.get(entry);
		if (!snap) return undefined;
		this.cancel();
		this.runId++;
		this.searching = false;
		this.restarted = false;
		this.query = snap.query;
		this.mentions = { ...snap.mentions };
		this.from = snap.from;
		this.to = snap.to;
		this.scope = snap.scope;
		this.list = snap.list;
		this.kinds = [...snap.kinds];
		this.otherKindsText = snap.otherKindsText;
		this.sinceDate = snap.sinceDate;
		this.sinceTime = snap.sinceTime;
		this.untilDate = snap.untilDate;
		this.untilTime = snap.untilTime;
		this.results = snap.results;
		this.feed = snap.feed;
		this.users = snap.users;
		this.searched = snap.searched;
		this.lastQuery = snap.lastQuery;
		this.filtersOpen = snap.filtersOpen;
		this.error = snap.error;
		this.runKey = snap.runKey;
		this.resultKey = snap.resultKey;
		this.ranInputs = this.inputs();
		return { scrollTop: snap.scrollTop, unfinished: snap.unfinished };
	}

	/** 新しい検索を始める。実行中の検索があれば中止して、その結果は後から届いても使わない */
	begin(key: string): { id: number; signal: AbortSignal } {
		this.restarted = this.searching;
		this.cancel();
		this.controller = new AbortController();
		this.runKey = key;
		return { id: ++this.runId, signal: this.controller.signal };
	}

	/** 実行中の検索を中止する */
	cancel() {
		this.controller?.abort();
		this.controller = undefined;
	}

	/** 何か入っているか（「クリア」を出すか） */
	get dirty(): boolean {
		return (
			!!this.query ||
			!!this.from ||
			!!this.to ||
			this.scope !== 'follows' ||
			this.kinds.length !== 1 ||
			this.kinds[0] !== 1 ||
			!!this.otherKindsText ||
			!!this.sinceDate ||
			!!this.sinceTime ||
			!!this.untilDate ||
			!!this.untilTime ||
			this.searched ||
			this.results.length > 0 ||
			!!this.feed
		);
	}

	/** 「クリア」：入力・絞り込み・結果を全部最初に戻す */
	reset() {
		this.query = '';
		this.mentions = {};
		this.from = '';
		this.to = '';
		this.scope = 'follows';
		this.list = '';
		this.kinds = [1];
		this.otherKindsText = '';
		this.sinceDate = '';
		this.sinceTime = '';
		this.untilDate = '';
		this.untilTime = '';
		this.results = [];
		this.feed = undefined;
		this.users = [];
		this.searched = false;
		this.lastQuery = '';
		this.filtersOpen = false;
		this.searching = false;
		this.error = '';
		this.cancel();
		this.runKey = '';
		this.resultKey = '';
		this.ranInputs = undefined;
		this.restarted = false;
		this.runId++;
	}
}

export const searchState = new SearchState();
