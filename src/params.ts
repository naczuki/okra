// URL のパラメータの判定（SvelteKit 3 の defineParams）。
// nip19：パスが NIP-19 の ID（npub・nprofile・note・nevent・naddr）か。/npub1… などで開けるようにする
// （中身が読めるかは開くときに確かめる。links.ts の ENTITY_SEGMENT と同じ形）
import { defineParams } from '@sveltejs/kit/params';

export const params = defineParams({
	nip19: (param: string) =>
		/^(?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]{6,}$/.test(param.toLowerCase()) ? param : undefined
});
