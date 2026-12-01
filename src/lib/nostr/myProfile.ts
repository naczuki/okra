// 自分のプロフィール（kind:0）を読み直して保存する（プロフィール編集の画面から使う）
import { fetchLatest, publish, replaceableCreatedAt, writeRelays } from './client';
import { profileEvent, putProfileEvent } from './cache.svelte';
import { applyProfileForm, changedFields, profileJson, type ProfileForm } from './profileEdit';
import { settings } from '../stores/settings.svelte';
import type { NostrEvent } from './types';

/** 自分の kind:0 の最新版（インデックスリレー・書き込みリレーと、手元に持っている版のうち新しい方） */
export async function fetchMyProfileEvent(pubkey: string): Promise<NostrEvent | undefined> {
	const fetched = await fetchLatest(
		{ kinds: [0], authors: [pubkey] },
		{ relays: [...new Set([...settings.indexRelays, ...writeRelays()])], withDefault: true, timeout: 6000 }
	);
	const cached = profileEvent(pubkey);
	if (!fetched) return cached;
	if (!cached) return fetched;
	return fetched.created_at >= cached.created_at ? fetched : cached;
}

/**
 * 開いたときの入力（initial）から変えた項目だけを、保存の直前に読み直した最新版に書いて送る。
 * タグ（カスタム絵文字など）は最新版のまま。書き込みリレーとインデックスリレーに送る
 */
export async function saveMyProfile(pubkey: string, initial: ProfileForm, form: ProfileForm): Promise<NostrEvent> {
	const latest = await fetchMyProfileEvent(pubkey);
	const json = applyProfileForm(profileJson(latest?.content), form, changedFields(initial, form));
	const event = await publish(
		{
			kind: 0,
			content: JSON.stringify(json),
			tags: latest?.tags ?? [],
			created_at: replaceableCreatedAt(latest)
		},
		{ relays: settings.indexRelays }
	);
	putProfileEvent(event);
	return event;
}
