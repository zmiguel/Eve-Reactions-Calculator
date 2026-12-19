import { retryWrite } from '@reactions/db';
import { refreshStoredToken, type FetchFn } from '@reactions/eve';
import type { CharacterRow } from './accounts.ts';
import { userAgent } from '../user-agent.ts';

export type AccessTokenResult =
	| { ok: true; accessToken: string }
	/** `invalid`: the stored token can no longer be used (`token_status` is now `invalid`). */
	| { ok: false; invalid: boolean; message: string };

export const TOKEN_INVALID = 'The login of this character expired. Enable structure markets for it again.';
export const TOKEN_UNAVAILABLE = 'EVE Online did not answer. Try again in a minute.';

/**
 * A fresh ESI access token for a character with a working stored refresh token (`refreshStoredToken`,
 * shared with the updater: the issuing SSO app, the rotated token stored unless a newer grant replaced
 * it meanwhile, failures recorded in `last_error`). A rotated token that cannot be stored throws.
 */
export async function getAccessToken(
	env: Env,
	character: Pick<CharacterRow, 'characterId' | 'refreshTokenEnc' | 'tokenStatus' | 'ssoClientId'>,
	fetch: FetchFn,
	now = Date.now()
): Promise<AccessTokenResult> {
	if (character.tokenStatus !== 'ok' || !character.refreshTokenEnc) {
		return { ok: false, invalid: true, message: TOKEN_INVALID };
	}
	const token = await refreshStoredToken({
		db: env.DB,
		env,
		character,
		fetch,
		userAgent: userAgent(env),
		retryWrite,
		now
	});
	if (token.ok) return { ok: true, accessToken: token.accessToken };
	return token.invalid
		? { ok: false, invalid: true, message: TOKEN_INVALID }
		: { ok: false, invalid: false, message: TOKEN_UNAVAILABLE };
}
