/**
 * Test shim for `$app/navigation` (web-components project). Navigations are recorded instead of
 * performed; tests import `gotoCalls`/`shallowUrls`/`refreshAllCalls`/`resetNavigation` from this
 * file by relative path.
 */
import { page } from './state.js';

export interface GotoCall {
	url: string;
	opts?: Record<string, unknown>;
}

/** `goto` navigations (not shallow). */
export const gotoCalls: GotoCall[] = [];
/** URLs passed to `goto(url, { shallow: true })` (shallow routing). */
export const shallowUrls: string[] = [];
/** One entry (the fake-able `Date.now()`) per `refreshAll()` call. */
export const refreshAllCalls: number[] = [];

export function resetNavigation() {
	gotoCalls.length = 0;
	shallowUrls.length = 0;
	refreshAllCalls.length = 0;
	beforeNavigateHooks.length = 0;
}

export async function goto(url: string | URL, opts?: Record<string, unknown>): Promise<void> {
	if (opts?.shallow) {
		shallowUrls.push(String(url));
		page.shallow = { url: new URL(url, page.url) };
		page.state = opts.state ?? {};
	} else gotoCalls.push({ url: String(url), opts });
}

export async function refreshAll(): Promise<void> {
	refreshAllCalls.push(Date.now());
}

type Hook = (navigation: Record<string, unknown>) => unknown;
/** `beforeNavigate` callbacks of the rendered components. */
export const beforeNavigateHooks: Hook[] = [];
export const beforeNavigate = (callback: Hook) => void beforeNavigateHooks.push(callback);
/** Nothing navigates here, so the callbacks never run. */
export const afterNavigate = () => {};
export const snapshot = () => {};
