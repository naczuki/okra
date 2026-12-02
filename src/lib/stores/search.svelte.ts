import type { NostrEvent } from '../nostr/types';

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
	scope = $state<'follows' | 'list' | 'all'>('follows');
	/** 範囲が「リスト」のときに選んでいるリスト（フォローセットの d） */
	list = $state('');
	kinds = $state<number[]>([1]);
	otherKindsText = $state('');
	sinceDate = $state('');
	untilDate = $state('');
	/** 結果（イベントは中まで見張らない） */
	results = $state.raw<NostrEvent[]>([]);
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
	/** 実行中の検索は、前の検索を中止して始めたものか（読み上げで知らせる） */
	restarted = $state(false);
	/** 実行中の検索を止める（リレーへの購読を閉じる） */
	private controller: AbortController | undefined;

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
			this.scope !== 'follows' ||
			this.kinds.length !== 1 ||
			this.kinds[0] !== 1 ||
			!!this.otherKindsText ||
			!!this.sinceDate ||
			!!this.untilDate ||
			this.searched ||
			this.results.length > 0
		);
	}

	/** 「クリア」：入力・絞り込み・結果を全部最初に戻す */
	reset() {
		this.query = '';
		this.mentions = {};
		this.from = '';
		this.scope = 'follows';
		this.list = '';
		this.kinds = [1];
		this.otherKindsText = '';
		this.sinceDate = '';
		this.untilDate = '';
		this.results = [];
		this.searched = false;
		this.lastQuery = '';
		this.filtersOpen = false;
		this.searching = false;
		this.error = '';
		this.cancel();
		this.runKey = '';
		this.restarted = false;
		this.runId++;
	}
}

export const searchState = new SearchState();
