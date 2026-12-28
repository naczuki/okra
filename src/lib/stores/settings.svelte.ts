import type { HomeNotificationGroup, NotificationScope } from "../nostr/notifications";
import { loadJson, saveJson } from "./storage";
import {
  DEFAULT_UPLOAD_SERVER,
  isHttpUrl,
  type UploadServer,
} from "../nostr/uploadServers";
import {
  clampFontSize,
  FONT_SIZE_DEFAULT,
  validWebFont,
  type WebFont,
} from "../fonts/webFonts";
import { validTheme, type Theme } from "../theme";
import { detail } from "../i18n/detail.svelte";

/** 検索リレーの初期値（仕様：search.nos.today・nostr.wine・r.kojira.io・cagliostr.compile-error.net） */
export const DEFAULT_SEARCH_RELAYS = [
  "wss://search.nos.today",
  "wss://nostr.wine",
  "wss://r.kojira.io",
  "wss://cagliostr.compile-error.net",
];

/**
 * 前の初期値（2026-12-02 に r.kojira.io を足す前と、同日に cagliostr.compile-error.net を足す前）。
 * 設定は開いたときに丸ごと端末に保存されるので、検索リレーを変えていない人の端末にもこの並びが残っている。
 */
const OLD_DEFAULT_SEARCH_RELAYS = [
  ["wss://search.nos.today", "wss://nostr.wine"],
  ["wss://search.nos.today", "wss://nostr.wine", "wss://r.kojira.io"],
];

/** 検索リレーの初期値の版。初期値を変えたら1つ上げ、OLD_DEFAULT_SEARCH_RELAYS に前の並びを足す */
const SEARCH_RELAYS_REV = 3;

/** 端末に残っている検索リレーが前の初期値のままなら、今の初期値に置き換える（自分で変えた人のものはそのまま） */
export function upgradeSearchRelays(saved: string[]): string[] {
  const same = (a: string[], b: string[]) =>
    a.length === b.length && a.every((r, i) => r === b[i]);
  return OLD_DEFAULT_SEARCH_RELAYS.some((old) => same(saved, old))
    ? [...DEFAULT_SEARCH_RELAYS]
    : saved;
}

/** kind:10002 が見つからないときに使うリレー（まとめたーの既定と同じ：日本向け＋グローバル） */
export const DEFAULT_FALLBACK_RELAYS = [
  "wss://yabu.me",
  "wss://r.kojira.io",
  "wss://nos.lol",
  "wss://relay.primal.net",
];

/** kind:0 / kind:3 / kind:10002 を探しに行くリレー */
export const DEFAULT_INDEX_RELAYS = [
  "wss://directory.yabu.me",
  "wss://purplepag.es",
];

/**
 * アニメーション画像（GIF・動く WebP や PNG・カスタム絵文字）の再生。
 * system＝端末の「動きを減らす」（prefers-reduced-motion）に従う、play＝常に再生、still＝静止画、数字＝その秒数だけ再生
 */
export const ANIMATION_MODES = ["system", "play", "still", "3", "5", "10", "15", "30"] as const;
export type AnimationMode = (typeof ANIMATION_MODES)[number];

export interface Settings {
  /** true＝モバイル用（通信量を抑える）、false＝FULL（全部表示） */
  dataSaver: boolean;
  /** モバイル用でもカスタム絵文字を表示する（false ならショートコードを文字で出す） */
  customEmojiInDataSaver: boolean;
  /** 表示しないタブ（タブの key。ピン留めチャンネルは channel:ID） */
  hiddenTabs: string[];
  /** タブの並び（タブの key。設定で並べ替えたときだけ入る。空ならもとの並び） */
  tabOrder?: string[];
  searchRelays: string[];
  /** 検索リレーの初期値の版（無ければ1。前の初期値のまま保存している人に新しい初期値を届けるため） */
  searchRelaysRev?: number;
  fallbackRelays: string[];
  indexRelays: string[];
  /** ホームTLに自分宛ての通知を混ぜる */
  mixNotificationsInHome: boolean;
  /** ホームTLに混ぜない通知のまとまり（空なら全部混ぜる） */
  homeNotificationsOff: HomeNotificationGroup[];
  /** 通知を受け取る範囲。範囲の外のユーザーからの通知は通知タブにもホームTLにも出さない（2026-12-03 にユーザーから。初期値は全員） */
  notificationScope: NotificationScope;
  /** 範囲の外からでも zap の通知は出す */
  notificationZapAlways: boolean;
  /** ホームTLにフォローしている人のチャンネル（NIP-28）の作成 kind:40 と書き込み kind:42 を出す */
  channelInHome: boolean;
  /** リストタブで選んでいるフォローセット（kind:30000 の d タグ） */
  selectedList: string;
  /** グローバルタブで見るリレー（空なら読み込みリレー全部） */
  globalRelays: string[];
  /** グローバルタブの候補に足したリレー（読み込みリレー以外） */
  globalExtraRelays: string[];
  /** グローバルタブで見ているもの。all は「リレーTL」（ふつうのグローバル）、japanese は「日本語TL」（/nozoku と同じ TL）。
   *  はじめは日本語TL（はじめての人がいきなり外国語やスパムの流れを見て驚かないように）。次に開いたときも前の選択のまま */
  globalView: "all" | "japanese";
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
  /** PC：タブバー（横のメニュー・下のタブ）の上でホイールを回すとタブを切り替える（2026-12-02 にユーザーから。初期値はオン） */
  wheelSwitchTabs: boolean;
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
  /** アニメーション画像の再生（ANIMATION_MODES） */
  animation: AnimationMode;
  /**
   * わかる人用モード（2026-12-05 にユーザーから）。オンのときだけ JSON・ブロードキャスト・16進数の ID のコピーを出し、
   * 「ID（nevent）をコピー」のように形まで書き、説明の文に NIP・kind の補足を添える。
   * 初期値は新しい端末ではオフ、前から okra を使っている端末（設定が保存済み）ではオン（今までの見た目のまま）
   */
  expertMode: boolean;
}

export type QualityLevel = "none" | "high" | "medium" | "low";
const QUALITY_LEVELS: QualityLevel[] = ["none", "high", "medium", "low"];

const KEY = "okra.settings.v1";

/**
 * アップロード先の初期値。前に eHagaki（Full）の設定で選んだ NIP-96 の URL が端末に残っていれば引き継ぐ
 * （eHagaki の Web Component は localStorage の `ehagaki.web-component.v1:` の下に保存していた）。
 * eHagaki が IndexedDB に持っていたアップロード先の一覧（Blossom を含む）は読まない
 */
function initialUploadServer(): UploadServer {
  try {
    const saved = localStorage
      .getItem("ehagaki.web-component.v1:uploadEndpoint")
      ?.trim();
    if (saved && isHttpUrl(saved)) return { protocol: "nip96", url: saved };
  } catch {
    // 読めなければ初期値
  }
  return { ...DEFAULT_UPLOAD_SERVER };
}

/** 圧縮の強さの初期値。前に eHagaki（Full）の設定で選んだものが端末に残っていれば引き継ぐ。無ければ eHagaki の初期値（中） */
function initialQuality(
  key: "imageQualityLevel" | "videoQualityLevel",
): QualityLevel {
  try {
    const saved = localStorage.getItem(`ehagaki.web-component.v1:${key}`);
    if (saved && (QUALITY_LEVELS as string[]).includes(saved))
      return saved as QualityLevel;
  } catch {
    // 読めなければ初期値
  }
  return "medium";
}

const defaults: Settings = {
  dataSaver: false,
  customEmojiInDataSaver: true,
  hiddenTabs: [],
  searchRelays: DEFAULT_SEARCH_RELAYS,
  fallbackRelays: DEFAULT_FALLBACK_RELAYS,
  indexRelays: DEFAULT_INDEX_RELAYS,
  mixNotificationsInHome: true,
  homeNotificationsOff: [],
  notificationScope: "all",
  notificationZapAlways: true,
  channelInHome: true,
  selectedList: "",
  globalRelays: [],
  globalExtraRelays: [],
  globalView: "japanese",
  openSettingsSections: [],
  showStatus: true,
  showStatusInDataSaver: false,
  showBirthday: true,
  keepSearch: false,
  wheelSwitchTabs: true,
  // eHagaki の初期値（付ける）に合わせる
  clientTag: true,
  uploadServer: DEFAULT_UPLOAD_SERVER,
  imageQuality: "medium",
  videoQuality: "medium",
  fontSize: FONT_SIZE_DEFAULT,
  appFont: null,
  theme: "system",
  animation: "system",
  expertMode: false,
};

/**
 * 初期値を変えたあと最初に開いたときだけ、検索リレーを置き換える。
 * 版を覚えておくので、そのあと自分で前と同じ並びに戻した人のものは置き換えない。
 */
export function upgradedSearchRelays(
  s: Settings,
): Pick<Settings, "searchRelays" | "searchRelaysRev"> {
  const relays = Array.isArray(s.searchRelays)
    ? s.searchRelays
    : DEFAULT_SEARCH_RELAYS;
  if ((s.searchRelaysRev ?? 1) >= SEARCH_RELAYS_REV)
    return { searchRelays: relays, searchRelaysRev: s.searchRelaysRev };
  return {
    searchRelays: upgradeSearchRelays(relays),
    searchRelaysRev: SEARCH_RELAYS_REV,
  };
}

/** 端末に保存していた設定のうち、画面にそのまま入れる値を確かめる */
function checked(s: Settings): Settings {
  return {
    ...s,
    ...upgradedSearchRelays(s),
    fontSize: clampFontSize(s.fontSize),
    appFont: validWebFont(s.appFont),
    theme: validTheme(s.theme),
    animation: ANIMATION_MODES.includes(s.animation) ? s.animation : "system",
    notificationScope: (["all", "fof", "follows"] as const).includes(s.notificationScope)
      ? s.notificationScope
      : "all",
  };
}

/** 前から okra を使っている端末か（わかる人用モードを足す前の設定が保存されている） */
function savedBeforeExpertMode(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    return !!raw && !("expertMode" in JSON.parse(raw));
  } catch {
    return false;
  }
}

export const settings = $state<Settings>(
  typeof localStorage === "undefined"
    ? defaults
    : checked(
        loadJson(KEY, {
          ...defaults,
          expertMode: savedBeforeExpertMode(),
          uploadServer: initialUploadServer(),
          imageQuality: initialQuality("imageQualityLevel"),
          videoQuality: initialQuality("videoQualityLevel"),
        }),
      ),
);

detail.on = settings.expertMode;

$effect.root(() => {
  $effect(() => {
    saveJson(KEY, $state.snapshot(settings));
  });
  $effect(() => {
    detail.on = settings.expertMode;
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
  return (
    settings.showStatus &&
    (!settings.dataSaver || settings.showStatusInDataSaver)
  );
}
