// 検索リレーの初期値を変えたとき、前の初期値のまま保存している端末にも新しい初期値を届ける
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEARCH_RELAYS,
  upgradeSearchRelays,
  upgradedSearchRelays,
  type Settings,
} from "./settings.svelte";

describe("upgradeSearchRelays", () => {
  it("初期値に r.kojira.io が入っている", () => {
    expect(DEFAULT_SEARCH_RELAYS).toEqual([
      "wss://search.nos.today",
      "wss://nostr.wine",
      "wss://r.kojira.io",
    ]);
  });

  it("前の初期値のままなら今の初期値にする", () => {
    expect(
      upgradeSearchRelays(["wss://search.nos.today", "wss://nostr.wine"]),
    ).toEqual(DEFAULT_SEARCH_RELAYS);
  });

  it("自分で変えたものはそのまま（並びを変えた・減らした・足したものも）", () => {
    const custom = [
      ["wss://nostr.wine", "wss://search.nos.today"],
      ["wss://search.nos.today"],
      ["wss://search.nos.today", "wss://nostr.wine", "wss://relay.example"],
    ];
    for (const c of custom) expect(upgradeSearchRelays(c)).toBe(c);
  });
});

describe("upgradedSearchRelays", () => {
  const OLD = ["wss://search.nos.today", "wss://nostr.wine"];
  const saved = (v: Partial<Settings>) => v as Settings;

  it("版の無い（前の）保存なら置き換えて版を覚える", () => {
    expect(upgradedSearchRelays(saved({ searchRelays: OLD }))).toEqual({
      searchRelays: DEFAULT_SEARCH_RELAYS,
      searchRelaysRev: 2,
    });
  });

  it("置き換えたあとに自分で前と同じ並びに戻したものは、もう置き換えない", () => {
    expect(
      upgradedSearchRelays(saved({ searchRelays: OLD, searchRelaysRev: 2 }))
        .searchRelays,
    ).toEqual(OLD);
  });

  it("初めて開いた人は今の初期値", () => {
    expect(
      upgradedSearchRelays(saved({ searchRelays: DEFAULT_SEARCH_RELAYS }))
        .searchRelays,
    ).toEqual(DEFAULT_SEARCH_RELAYS);
  });
});
