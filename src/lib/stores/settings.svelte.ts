import { loadJson, saveJson } from './storage';
import { DEFAULT_UPLOAD_SERVER, isHttpUrl, type UploadServer } from '../nostr/uploadServers';
import { clampFontSize, FONT_SIZE_DEFAULT, validWebFont, type WebFont } from '../fonts/webFonts';
import { validTheme, type Theme } from '../theme';

/** 検索リレーの初期値（仕様：search.nos.today と nostr.wine） */
export const DEFAULT_SEARCH_RELAYS = ['wss://search.nos.today', 'wss://nostr.wine'];

/** kind:10002 が見つからないときに使うリレー（まとめたーの既定と同じ：日本向け＋グローバル） */
export const DEFAULT_FALLBACK_RELAYS = [
	'wss://yabu.me',
	'wss://r.kojira.io',
	'wss://nos.lol',
	'wss://relay.primal.net'
];

/** kind:0 / kind:3 / kind:10002 を探しに行くリレー */
export const DEFAULT_INDEX_RELAYS = ['wss://directory.yabu.me', 'wss://purplepag.es'];

export interface Settings {
	/** true＝モバイル用（通信量を抑える）、false＝FULL（全部表示） */
	dataSaver: boolean;
	/** モバイル用でもカスタム絵文字を表示する（false ならショートコードを文字で出す） */
	customEmojiInDataSaver: boolean;
	/** 表示しないタブ（タブの key。ピン留めチャンネルは channel:ID） */
	hiddenTabs: string[];
	searchRelays: string[];
	fallbackRelays: string[];
	indexRelays: string[];
	/** ホームTLに自分宛ての通知を混ぜる */
	mixNotificationsInHome: boolean;
	/** リストタブで選んでいるフォローセット（kind:30000 の d タグ） */
	selectedList: string;
	/** グローバルタブで見るリレー（空なら読み込みリレー全部） */
	globalRelays: string[];
	/** グローバルタブの候補に足したリレー（読み込みリレー以外） */
	globalExtraRelays: string[];
	/** 設定画面で開いている項目（それ以外は折りたたむ） */
	openSettingsSections: string[];
	/** タイムラインの名前の下にステータス（NIP-38）を出す */
	showStatus: boolean;
	/** モバイル用でもステータスを出す */
	showStatusInDataSaver: boolean;
	/** 検索画面を閉じても、直近の検索（入力・絞り込み・結果）を残す。オフなら開くたびに空から */
	keepSearch: boolean;
	/** 今日が誕生日（NIP-24）のユーザーのアイコンにケーキを重ねる（プロフィール画面の大きいアイコンはこの設定にかかわらず出す） */
	showBirthday: boolean;
	/** 自分が送るもの（投稿・リポスト・リアクション）にクライアント名（NIP-89 の client タグ）「okra」を付ける */
	clientTag: boolean;
	/** 画像・動画のアップロード先（NIP-96 か Blossom） */
	uploadServer: UploadServer;
	/** 投稿画面での画像・動画の圧縮の強さ。none は圧縮しない（オリジナル） */
	imageQuality: QualityLevel;
	videoQuality: QualityLevel;
	/** アプリの文字の大きさ（px） */
	fontSize: number;
	/** アプリの書体。null は端末の標準。モバイル用（節約）の間は標準で出す */
	appFont: WebFont | null;
	/** テーマ。system は端末の明暗に合わせる */
	theme: Theme;
}

export type QualityLevel = 'none' | 'high' | 'medium' | 'low';
const QUALITY_LEVELS: QualityLevel[] = ['none', 'high', 'medium', 'low'];

const KEY = 'okra.settings.v1';

/**
 * アップロード先の初期値。前に eHagaki（Full）の設定で選んだ NIP-96 の URL が端末に残っていれば引き継ぐ
 * （eHagaki の Web Component は localStorage の `ehagaki.web-component.v1:` の下に保存していた）。
 * eHagaki が IndexedDB に持っていたアップロード先の一覧（Blossom を含む）は読まない
 */
function initialUploadServer(): UploadServer {
	try {
		const saved = localStorage.getItem('ehagaki.web-component.v1:uploadEndpoint')?.trim();
		if (saved && isHttpUrl(saved)) return { protocol: 'nip96', url: saved };
	} catch {
		// 読めなければ初期値
	}
	return { ...DEFAULT_UPLOAD_SERVER };
}

/** 圧縮の強さの初期値。前に eHagaki（Full）の設定で選んだものが端末に残っていれば引き継ぐ。無ければ eHagaki の初期値（中） */
function initialQuality(key: 'imageQualityLevel' | 'videoQualityLevel'): QualityLevel {
	try {
		const saved = localStorage.getItem(`ehagaki.web-component.v1:${key}`);
		if (saved && (QUALITY_LEVELS as string[]).includes(saved)) return saved as QualityLevel;
	} catch {
		// 読めなければ初期値
	}
	return 'medium';
}

const defaults: Settings = {
	dataSaver: false,
	customEmojiInDataSaver: true,
	hiddenTabs: [],
	searchRelays: DEFAULT_SEARCH_RELAYS,
	fallbackRelays: DEFAULT_FALLBACK_RELAYS,
	indexRelays: DEFAULT_INDEX_RELAYS,
	mixNotificationsInHome: true,
	selectedList: '',
	globalRelays: [],
	globalExtraRelays: [],
	openSettingsSections: [],
	showStatus: true,
	showStatusInDataSaver: false,
	showBirthday: true,
	keepSearch: false,
	// eHagaki の初期値（付ける）に合わせる
	clientTag: true,
	uploadServer: DEFAULT_UPLOAD_SERVER,
	imageQuality: 'medium',
	videoQuality: 'medium',
	fontSize: FONT_SIZE_DEFAULT,
	appFont: null,
	theme: 'system'
};

/** 端末に保存していた設定のうち、画面にそのまま入れる値を確かめる */
function checked(s: Settings): Settings {
	return {
		...s,
		fontSize: clampFontSize(s.fontSize),
		appFont: validWebFont(s.appFont),
		theme: validTheme(s.theme)
	};
}

export const settings = $state<Settings>(
	typeof localStorage === 'undefined'
		? defaults
		: checked(
				loadJson(KEY, {
					...defaults,
					uploadServer: initialUploadServer(),
					imageQuality: initialQuality('imageQualityLevel'),
					videoQuality: initialQuality('videoQualityLevel')
				})
			)
);

$effect.root(() => {
	$effect(() => {
		saveJson(KEY, $state.snapshot(settings));
	});
});

export function toggleDataSaver() {
	settings.dataSaver = !settings.dataSaver;
}

/** カスタム絵文字を画像で出すか（モバイル用で止めているときは、ショートコードを文字で出す） */
export function showCustomEmoji(): boolean {
	return !settings.dataSaver || settings.customEmojiInDataSaver;
}

/** タイムラインにステータス（NIP-38）を出すか（出さないときは取得もしない） */
export function showStatuses(): boolean {
	return settings.showStatus && (!settings.dataSaver || settings.showStatusInDataSaver);
}
