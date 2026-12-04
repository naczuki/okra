import { channels } from '../nostr/channels.svelte';
import { savedSearches } from '../nostr/savedSearches.svelte';
import { session } from '../nostr/session.svelte';
import { dTag, eventTitle } from '../nostr/tags';
import { settings } from './settings.svelte';
import { moveKey, orderTabs } from './tabOrder';
import { t } from '../i18n';

export interface TabDef {
	key: string;
	label: string;
	/**
	 * 頭に出す印。list＝ピン留めしたリスト（読み上げでは「リスト」と添える）、
	 * search＝検索を保存したタブ（読み上げでは「検索」と添える）
	 */
	mark?: 'list' | 'search';
}

/** 印のあるタブで、読み上げのときに名前の前に添える言葉（「リスト 」「検索 」） */
export function tabPrefix(tab: TabDef): string {
	if (tab.mark === 'list') return t.nav.tabListPrefix;
	if (tab.mark === 'search') return t.nav.tabSearchPrefix;
	return '';
}

/** 印のアイコン */
export function markIcon(mark: 'list' | 'search'): 'list' | 'search-feed' {
	return mark === 'search' ? 'search-feed' : 'list';
}

/** 読み上げ用のタブの名前 */
export function tabSpokenName(tab: TabDef): string {
	return tabPrefix(tab) + tab.label;
}

/** ピン留めしたリストのうち、今もあるもの（削除したリストのタブは出さない） */
export function pinnedListSets() {
	return session.pinnedLists.flatMap((d) => {
		const set = session.followSets.find((e) => dTag(e) === d);
		return set ? [set] : [];
	});
}

/**
 * もとのタブの並び：ホーム → 通知 → ピン留めチャンネル（1チャンネル1タブ）→ チャンネル一覧 → グローバル
 * → ピン留めリスト（1リスト1タブ）→ リスト → 保存した検索（1つ1タブ）
 */
function defaultTabs(): TabDef[] {
	return [
		{ key: 'home', label: t.nav.tabHome },
		{ key: 'notifications', label: t.nav.tabNotifications },
		...session.pinnedChannels.map((p) => ({
			key: `channel:${p.id}`,
			label: `#${channels.get(p.id)?.name ?? t.nav.tabChannelFallback}`
		})),
		{ key: 'channels', label: t.nav.tabChannels },
		{ key: 'global', label: t.nav.tabGlobal },
		...pinnedListSets().map((e) => ({ key: `list:${dTag(e)}`, label: eventTitle(e), mark: 'list' as const })),
		{ key: 'list', label: t.nav.tabList },
		...savedSearches.items.map((s) => ({ key: `search:${s.id}`, label: s.name, mark: 'search' as const }))
	];
}

/** 全部のタブ（設定で並べ替えていればその並び。この端末のみ） */
export function allTabs(): TabDef[] {
	return orderTabs(defaultTabs(), settings.tabOrder);
}

/** 設定の並びで from 番目のタブを to 番目へ動かす */
export function moveTab(from: number, to: number) {
	settings.tabOrder = moveKey(
		allTabs().map((t) => t.key),
		from,
		to
	);
}

/** もとの並びに戻す */
export function resetTabOrder() {
	settings.tabOrder = [];
}

/** 並べ替えているか */
export function tabOrderChanged(): boolean {
	const now = allTabs().map((t) => t.key);
	return defaultTabs().some((t, i) => t.key !== now[i]);
}

/** 表示するタブ（設定で隠したものは除く。全部隠れたときは先頭のタブだけ出す） */
export function visibleTabs(): TabDef[] {
	const all = allTabs();
	const hidden = new Set(settings.hiddenTabs);
	const shown = all.filter((t) => !hidden.has(t.key));
	return shown.length > 0 ? shown : all.slice(0, 1);
}

export function setTabVisible(key: string, visible: boolean) {
	const hidden = settings.hiddenTabs.filter((k) => k !== key);
	settings.hiddenTabs = visible ? hidden : [...hidden, key];
}

// ---- 開いていたタブを覚えておく（再読み込み・次に開いたときも同じタブから。端末ごと） ----

const ACTIVE_TAB_KEY = 'okra.activeTab.v1';

export function loadActiveTab(): string {
	try {
		if (typeof localStorage === 'undefined') return 'home';
		return localStorage.getItem(ACTIVE_TAB_KEY) || 'home';
	} catch {
		return 'home';
	}
}

export function saveActiveTab(key: string) {
	try {
		localStorage.setItem(ACTIVE_TAB_KEY, key);
	} catch {
		// 保存できなくても動作は続ける
	}
}
