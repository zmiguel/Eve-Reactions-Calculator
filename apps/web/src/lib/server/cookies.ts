import type { Cookies } from '@sveltejs/kit';
import { VIEWS_COOKIE } from '#lib/components/listing/views.js';

export const SETTINGS_COOKIE = 'rc_settings';
export const SESSION_COOKIE = 'rc_session';
export const OAUTH_COOKIE = 'rc_oauth';
export const THEME_COOKIE = 'rc_theme';
export { VIEWS_COOKIE };

export const SETTINGS_MAX_AGE = 31_536_000;
export const SESSION_MAX_AGE = 2_592_000;
export const OAUTH_MAX_AGE = 600;

const BASE = { path: '/', sameSite: 'lax', secure: true, httpOnly: true } as const;

export function setSettingsCookie(cookies: Cookies, value: string) {
	cookies.set(SETTINGS_COOKIE, value, { ...BASE, maxAge: SETTINGS_MAX_AGE });
}

export function setSessionCookie(cookies: Cookies, token: string) {
	cookies.set(SESSION_COOKIE, token, { ...BASE, maxAge: SESSION_MAX_AGE });
}

export function setOauthCookie(cookies: Cookies, value: string) {
	cookies.set(OAUTH_COOKIE, value, { ...BASE, maxAge: OAUTH_MAX_AGE });
}

/** Forgets the picked views and keeps the sorting; the page itself reads and writes this cookie. */
export function forgetViews(cookies: Cookies) {
	const sort = cookies
		.get(VIEWS_COOKIE)
		?.split('.')
		.find((part) => part.startsWith('sort:'));
	if (sort) cookies.set(VIEWS_COOKIE, sort, { ...BASE, httpOnly: false, maxAge: SETTINGS_MAX_AGE });
	else deleteCookie(cookies, VIEWS_COOKIE);
}

export function deleteCookie(cookies: Cookies, name: string) {
	cookies.delete(name, BASE);
}
