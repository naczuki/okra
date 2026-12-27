// 保存した検索の条件を短い文にする（タブの上の帯・保存するときに出す）
import { displayName } from './cache.svelte';
import { eventTitle, dTag } from './tags';
import { planOf, type SavedSearch } from './savedSearch';
import { SEARCH_KINDS } from './search';
import { session } from './session.svelte';
import { t } from '../i18n';

/** 例：「フォロー内／投稿・長文記事」「from みどり／投稿」「全体／to みどり／投稿」「リスト 絵描きさん／投稿」 */
export function savedSearchSummary(s: SavedSearch): string {
	const plan = planOf(s);
	const users = plan ? [...plan.authors, ...plan.users] : [];
	let scope: string;
	if (users.length) scope = t.search.scopeSummaryFrom(users.map((pk) => displayName(pk)).join('、'));
	else if (s.scope === 'list') {
		const set = session.followSets.find((e) => dTag(e) === s.list);
		scope = set ? t.search.scopeSummaryList(eventTitle(set)) : t.search.scopeSummaryListMissing;
	} else scope = s.scope === 'all' ? t.search.scopeAll : t.search.scopeFollows;
	const names = [
		...SEARCH_KINDS.filter((k) => s.kinds.includes(k.kind)).map((k) => k.label),
		...s.kinds.filter((k) => !SEARCH_KINDS.some((x) => x.kind === k)).map((k) => `kind:${k}`)
	];
	const to = s.to ? `${t.search.summaryTo(displayName(s.to))}／` : '';
	return `${scope}／${to}${names.join('・')}`;
}
