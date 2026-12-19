import { retryWrite } from '@reactions/db';
import { refreshStoredToken } from '@reactions/eve';
import type { StoredRefreshToken } from '@reactions/eve';
import { httpFetch, userAgent } from './http.ts';

/** The stored refresh token of a character (`characters` columns). */
export type StoredToken = StoredRefreshToken;

export type AccessTokenResult =
	| { ok: true; accessToken: string }
	/**
	 * `message` is the user-facing sentence stored in `characters.last_error` (`@reactions/eve/errors`);
	 * `invalid` means the character is now `token_status = 'invalid'` and the token can never be
	 * refreshed again.
	 */
	| { ok: false; invalid: boolean; message: string };

/** A cached access token is reused only while it stays valid this much longer. */
const TOKEN_REUSE_MARGIN_MS = 60_000;

/** Access tokens of the workflow runs in progress in this isolate, by run id, then character id. */
const runTokens = new Map<string, Map<number, { accessToken: string; expiresAt: number }>>();

/**
 * Runs a workflow `run()` body with an in-memory access token cache for `runId`: every step refreshing
 * a character's token through `refreshCharacterToken(…, runId)` reuses the token of an earlier step
 * while it is valid for `TOKEN_REUSE_MARGIN_MS` more, so a sync stores the rotated refresh token once
 * instead of once per step. Memory only: a replayed instance (new isolate) refreshes again.
 */
export async function withRunTokens<T>(runId: string, body: () => Promise<T>): Promise<T> {
	runTokens.set(runId, new Map());
	try {
		return await body();
	} finally {
		runTokens.delete(runId);
	}
}

/**
 * Refreshes a character's access token and stores the rotated refresh token (`refreshStoredToken`: the
 * issuing SSO app, failures recorded as user-facing sentences in `last_error`, a newer grant stored
 * meanwhile kept). A rotated token that cannot be stored throws (the workflow step retries).
 *
 * With `runId` inside `withRunTokens`, a token refreshed earlier in that run is reused while valid
 * (nothing is asked or written).
 */
export async function refreshCharacterToken(
	env: Env,
	character: StoredToken,
	runId?: string
): Promise<AccessTokenResult> {
	const cache = runId === undefined ? undefined : runTokens.get(runId);
	const cached = cache?.get(character.characterId);
	if (cached && cached.expiresAt - TOKEN_REUSE_MARGIN_MS > Date.now())
		return { ok: true, accessToken: cached.accessToken };
	const token = await refreshStoredToken({
		db: env.DB,
		env,
		character,
		fetch: httpFetch,
		userAgent: userAgent(env),
		retryWrite
	});
	if (!token.ok) return token;
	if (cache && token.expiresIn > 0)
		cache.set(character.characterId, {
			accessToken: token.accessToken,
			expiresAt: Date.now() + token.expiresIn * 1000
		});
	return { ok: true, accessToken: token.accessToken };
}
