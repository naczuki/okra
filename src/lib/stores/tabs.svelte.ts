import { channels } from '../nostr/channels.svelte';
import { session } from '../nostr/session.svelte';
import { settings } from './settings.svelte';

export interface TabDef {
	key: string;
	label: string;
}

/** タブの並び：ホーム → 通知 → ピン留めチャンネル（1チャンネル1タブ）→ チャンネル一覧 → グローバル → リスト */
export function allTabs(): TabDef[] {
	return [
		{ key: 'home', label: 'ホーム' },
		{ key: 'notifications', label: '通知' },
		...session.pinnedChannels.map((p) => ({
			key: `channel:${p.id}`,
			label: `#${channels.get(p.id)?.name ?? 'チャンネル'}`
		})),
		{ key: 'channels', label: 'チャンネル' },
		{ key: 'global', label: 'グローバル' },
		{ key: 'list', label: 'リスト' }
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

const ACTIVE_TAB_KEY = 'nosmado.activeTab.v1';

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
