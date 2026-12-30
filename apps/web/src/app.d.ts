// See https://svelte.dev/docs/kit/types#app.d.ts
import type { Settings } from '@reactions/engine';
import type { Paged } from '#lib/paging.js';
import type { AccountFacts, SessionUser } from '#lib/server/session.js';

// `Env` (the Worker bindings) is generated from cloudflare.config.ts into .cloudflare/types.
declare global {
	namespace App {
		interface Locals {
			settings: Settings;
			theme: 'dark' | 'light';
			user: SessionUser | null;
			/** Analytics facts of the session's account (null when anonymous). */
			account: AccountFacts | null;
			/** The Worker bindings, set by the `handle` hook on every request. */
			env: Env;
		}
		interface PageState {
			/** Pages the profits tables loaded in place, by query parameter. */
			tables?: Record<string, Paged<unknown>>;
		}
	}
}

export {};
