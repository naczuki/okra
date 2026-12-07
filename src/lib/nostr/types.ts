export interface NostrEvent {
	id: string;
	pubkey: string;
	created_at: number;
	kind: number;
	tags: string[][];
	content: string;
	sig: string;
}

export interface EventParams {
	kind: number;
	content: string;
	tags: string[][];
	created_at?: number;
}

export interface Profile {
	pubkey: string;
	name?: string;
	display_name?: string;
	picture?: string;
	banner?: string;
	about?: string;
	/** kind:0 の website（http(s) の URL だけ） */
	website?: string;
	nip05?: string;
	lud16?: string;
	lud06?: string;
	/** 誕生日（NIP-24。年・月・日のどれも無いことがある） */
	birthday?: Birthday;
	/** bot（NIP-24）。文字列の "true" も bot と見る */
	bot?: boolean;
	/** kind:0 の emoji タグ（shortcode -> url） */
	emojis: Record<string, string>;
	/** kind:0 の emoji タグの絵文字セット（shortcode -> kind:30030 のアドレス。NIP-30 の4つ目の値があるものだけ） */
	emojiSets?: Record<string, string>;
	created_at: number;
}

/** NIP-24 の birthday（{ year, month, day }。どれも省けるが、全部無いものは持たない） */
export interface Birthday {
	year?: number;
	month?: number;
	day?: number;
}

export interface CustomEmoji {
	shortcode: string;
	url: string;
	/** kind:30030 のアドレス（kind:pubkey:d） */
	address?: string;
}

/** 送るリアクション（content と、カスタム絵文字ならその絵文字） */
export interface ReactionChoice {
	content: string;
	emoji?: CustomEmoji;
}

export interface RelayConfig {
	url: string;
	read: boolean;
	write: boolean;
}
