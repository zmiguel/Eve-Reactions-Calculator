import type { NavUser } from '#lib/components/AccountMenu.svelte';
import { defaultTabsOf } from '#lib/components/listing/links.js';
import { analyticsIdentity } from '#lib/server/analytics.js';
import { VIEWS_COOKIE } from '#lib/server/cookies.js';
import type { LayoutServerLoad } from './$types';

/**
 * Navbar identity: the session's login character and admin flag. Analytics identity: the account id
 * and Rybbit traits (`analyticsIdentity`). Plus the visitor's preferred reaction tabs that every
 * reaction link follows, and the raw cookie of the views they picked last (`remembered` reads it).
 */
export const load: LayoutServerLoad = async ({ locals, cookies }) => {
	const user = locals.user;
	const character = user?.characters.find((c) => c.characterId === user.characterId) ?? user?.characters[0];
	const navUser: NavUser | null =
		user && character
			? { characterId: character.characterId, name: character.name, isAdmin: user.isAdmin }
			: null;
	return {
		user: navUser,
		analytics: await analyticsIdentity(locals.env, user, locals.account, locals.settings),
		defaultTabs: defaultTabsOf(locals.settings),
		views: cookies.get(VIEWS_COOKIE) ?? ''
	};
};
