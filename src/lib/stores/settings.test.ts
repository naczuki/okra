// 検索リレーの初期値を変えたとき、前の初期値のまま保存している端末にも新しい初期値を届ける
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEARCH_RELAYS,
  upgradeSearchRelays,
  upgradedSearchRelays,
  type Settings,
} from "./settings.svelte";

describe("upgradeSearchRelays", () => {
  it("初期値に r.kojira.io と cagliostr が入っている", () => {
    expect(DEFAULT_SEARCH_RELAYS).toEqual([
      "wss://search.nos.today",
      "wss://nostr.wine",
      "wss://r.kojira.io",
      "wss://cagliostr.compile-error.net",
    ]);
  });

  it("前の初期値のままなら今の初期値にする（どの版の初期値でも）", () => {
    expect(
      upgradeSearchRelays(["wss://search.nos.today", "wss://nostr.wine"]),
    ).toEqual(DEFAULT_SEARCH_RELAYS);
    expect(
      upgradeSearchRelays([
        "wss://search.nos.today",
        "wss://nostr.wine",
        "wss://r.kojira.io",
      ]),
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
      searchRelaysRev: 3,
    });
  });

  it("版2で r.kojira.io までの初期値のままなら、cagliostr を足した初期値にする", () => {
    const v2 = ["wss://search.nos.today", "wss://nostr.wine", "wss://r.kojira.io"];
    expect(
      upgradedSearchRelays(saved({ searchRelays: v2, searchRelaysRev: 2 })),
    ).toEqual({ searchRelays: DEFAULT_SEARCH_RELAYS, searchRelaysRev: 3 });
  });

  it("置き換えたあとに自分で前と同じ並びに戻したものは、もう置き換えない", () => {
    expect(
      upgradedSearchRelays(saved({ searchRelays: OLD, searchRelaysRev: 3 }))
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
