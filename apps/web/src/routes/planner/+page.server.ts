import { loadPlanner } from '#lib/server/planner.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url, setHeaders }) => {
	// The browser's Back button must not bring back a cached page with older versions of the saved plans.
	if (locals.user) setHeaders({ 'cache-control': 'private, no-store' });
	return loadPlanner(locals.env, locals, url);
};
