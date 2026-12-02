import { channels } from '../nostr/channels.svelte';
import { session } from '../nostr/session.svelte';
import { settings } from './settings.svelte';
import { t } from '../i18n';

export interface TabDef {
	key: string;
	label: string;
}

/** タブの並び：ホーム → 通知 → ピン留めチャンネル（1チャンネル1タブ）→ チャンネル一覧 → グローバル → リスト */
export function allTabs(): TabDef[] {
	return [
		{ key: 'home', label: t.nav.tabHome },
		{ key: 'notifications', label: t.nav.tabNotifications },
		...session.pinnedChannels.map((p) => ({
			key: `channel:${p.id}`,
			label: `#${channels.get(p.id)?.name ?? t.nav.tabChannelFallback}`
		})),
		{ key: 'channels', label: t.nav.tabChannels },
		{ key: 'global', label: t.nav.tabGlobal },
		{ key: 'list', label: t.nav.tabList }
	];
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
