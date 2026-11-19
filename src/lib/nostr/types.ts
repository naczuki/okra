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
	nip05?: string;
	lud16?: string;
	/** kind:0 の emoji タグ（shortcode -> url） */
	emojis: Record<string, string>;
	created_at: number;
}

export interface CustomEmoji {
	shortcode: string;
	url: string;
	/** kind:30030 のアドレス（kind:pubkey:d） */
	address?: string;
}

export interface RelayConfig {
	url: string;
	read: boolean;
	write: boolean;
}
