import type { Reactor } from '@reactions/engine';
import { REACTOR_LABEL } from '#lib/site.js';

export interface BackLink {
	href: string;
	/** What stands after "Back to". */
	label: string;
}

const PAGES: Record<string, string> = {
	'': 'the home page',
	planner: 'the planner',
	profits: 'Profits',
	account: 'your account'
};

/**
 * Link to the page the visitor came to the settings from, with its query (tab, sorting, plan). Null
 * without such a page, and for the settings page itself: a save navigates from /settings to /settings.
 */
export function backLink(from: URL | null | undefined): BackLink | null {
	if (!from || from.pathname === '/settings') return null;
	// An address may be any text: one slash in front keeps `//example.com` on this site, and `hasOwn`
	// leaves out names like `constructor`.
	const path = from.pathname.replace(/^\/+/, '/');
	const [section, sub] = path.split('/').slice(1);
	const label = Object.hasOwn(REACTOR_LABEL, section)
		? sub
			? 'the reaction'
			: `${REACTOR_LABEL[section as Reactor]} reactions`
		: Object.hasOwn(PAGES, section)
			? PAGES[section]
			: 'the previous page';
	return { href: path + from.search, label };
}
