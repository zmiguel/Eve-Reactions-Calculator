import { error, redirect, type RequestEvent } from '@sveltejs/kit';

export const NOT_YOURS = 'That connection is not on your list.';

/** The signed-in account, else a 303 to the login page coming back to this path. */
export function requireAccount({ locals, url }: Pick<RequestEvent, 'locals' | 'url'>) {
	if (!locals.user) {
		redirect(303, `/auth/login?purpose=login&returnTo=${encodeURIComponent(url.pathname)}`);
	}
	return { env: locals.env, user: locals.user };
}

/** Admins only (a character in `ADMIN_CHARACTER_IDS`); everyone else gets a plain 404. */
export function requireAdmin({ locals }: Pick<RequestEvent, 'locals'>) {
	if (!locals.user?.isAdmin) error(404, 'Not Found');
	return { env: locals.env, user: locals.user };
}

/** A posted positive safe integer, else null. */
export const positiveInt = (value: FormDataEntryValue | null) => {
	const n = Number(value);
	return Number.isSafeInteger(n) && n > 0 ? n : null;
};
