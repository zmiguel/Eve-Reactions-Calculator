import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import { decryptToken, encryptToken } from './crypto.ts';
import {
	ERROR_INTERNAL,
	TOKEN_ERROR_APP_RETIRED,
	TOKEN_ERROR_REVOKED,
	TOKEN_ERROR_SSO_DOWN,
	tokenErrorHttp
} from './errors.ts';
import type { FetchFn } from './esi.ts';

export const SSO_AUTHORIZE_URL = 'https://login.eveonline.com/v2/oauth/authorize';
export const SSO_TOKEN_URL = 'https://login.eveonline.com/v2/oauth/token';
export const SSO_JWKS_URL = 'https://login.eveonline.com/oauth/jwks';
export const SSO_ISSUERS = ['https://login.eveonline.com', 'login.eveonline.com'];
export const SSO_AUDIENCE = 'EVE Online';

export function buildAuthorizeUrl(params: {
	clientId: string;
	redirectUri: string;
	scopes: readonly string[];
	state: string;
}): string {
	const query = new URLSearchParams({
		response_type: 'code',
		redirect_uri: params.redirectUri,
		client_id: params.clientId
	});
	if (params.scopes.length) query.set('scope', params.scopes.join(' '));
	query.set('state', params.state);
	return `${SSO_AUTHORIZE_URL}?${query}`;
}

export interface TokenResponse {
	accessToken: string;
	refreshToken: string;
	/** Seconds. */
	expiresIn: number;
	tokenType: string;
}

export class SsoError extends Error {
	readonly status: number;
	/** OAuth `error` value when the server sent one. */
	readonly code: string | null;
	constructor(status: number, code: string | null, message?: string) {
		super(message ?? `EVE SSO token request failed: ${status}${code ? ` ${code}` : ''}`);
		this.name = 'SsoError';
		this.status = status;
		this.code = code;
	}
}

/** The refresh token or authorization code is no longer valid (OAuth `invalid_grant`). */
export class SsoInvalidGrantError extends SsoError {
	constructor(status: number, message?: string) {
		super(status, 'invalid_grant', message);
		this.name = 'SsoInvalidGrantError';
	}
}

interface SsoCredentials {
	fetch: FetchFn;
	userAgent: string;
	clientId: string;
	clientSecret: string;
}

async function tokenRequest(credentials: SsoCredentials, body: URLSearchParams): Promise<TokenResponse> {
	const res = await credentials.fetch(SSO_TOKEN_URL, {
		method: 'POST',
		headers: {
			Authorization: `Basic ${btoa(`${credentials.clientId}:${credentials.clientSecret}`)}`,
			'Content-Type': 'application/x-www-form-urlencoded',
			'User-Agent': credentials.userAgent
		},
		body: body.toString()
	});
	const text = await res.text();
	let json: Record<string, unknown> = {};
	try {
		json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
	} catch {
		// non-JSON error body
	}
	if (!res.ok) {
		const code = typeof json.error === 'string' ? json.error : null;
		const description = typeof json.error_description === 'string' ? json.error_description : undefined;
		if (code === 'invalid_grant') throw new SsoInvalidGrantError(res.status, description);
		throw new SsoError(res.status, code, description);
	}
	if (typeof json.access_token !== 'string')
		throw new SsoError(res.status, null, 'SSO response has no access_token');
	return {
		accessToken: json.access_token,
		refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : '',
		expiresIn: typeof json.expires_in === 'number' ? json.expires_in : 0,
		tokenType: typeof json.token_type === 'string' ? json.token_type : 'Bearer'
	};
}

export function exchangeCode(credentials: SsoCredentials & { code: string }): Promise<TokenResponse> {
	return tokenRequest(
		credentials,
		new URLSearchParams({ grant_type: 'authorization_code', code: credentials.code })
	);
}

/** Refreshes an access token; EVE rotates the refresh token, so store `refreshToken` from the result. */
export function refreshAccessToken(
	credentials: SsoCredentials & { refreshToken: string }
): Promise<TokenResponse> {
	return tokenRequest(
		credentials,
		new URLSearchParams({ grant_type: 'refresh_token', refresh_token: credentials.refreshToken })
	);
}

/**
 * The user-facing `characters.last_error` of a failed {@link refreshAccessToken}: only `invalid_grant`
 * means the token can never be used again (`invalid`); other 4xx answers (a 401 `invalid_client` is a
 * bad app secret, not a bad token) name their status; 5xx, 429, malformed answers and network errors
 * are EVE not answering.
 */
export function tokenRefreshFailure(error: unknown): { invalid: boolean; message: string } {
	if (error instanceof SsoInvalidGrantError) return { invalid: true, message: TOKEN_ERROR_REVOKED };
	if (error instanceof SsoError && error.status >= 400 && error.status < 500 && error.status !== 429)
		return { invalid: false, message: tokenErrorHttp(error.status) };
	return { invalid: false, message: TOKEN_ERROR_SSO_DOWN };
}

/** The SSO apps a deployment holds credentials for (worker vars/secrets). */
export interface SsoAppsEnv {
	/** The app this deployment logs users in with (its tokens are stored with this client id). */
	EVE_SSO_CLIENT_ID?: string;
	EVE_SSO_CLIENT_SECRET?: string;
	/** Optional second app whose stored refresh tokens this deployment must also refresh. */
	EVE_SSO_EXTRA_CLIENT_ID?: string;
	EVE_SSO_EXTRA_CLIENT_SECRET?: string;
}

/** Log prefix of a token issued by an SSO app this deployment has no credentials for. */
export const SSO_APP_UNKNOWN = 'SSO_APP_UNKNOWN';

export type SsoAppCredentials =
	| { ok: true; clientId: string; clientSecret: string }
	/**
	 * `unconfigured`: the primary app's id or secret is missing (deployment misconfiguration; the token
	 * itself may be fine). `unknown`: the token's app is not the primary app and not a configured extra
	 * app (id unknown or its secret missing); the token cannot be refreshed here.
	 */
	| { ok: false; kind: 'unconfigured' | 'unknown'; message: string };

/**
 * Credentials of the SSO app that issued a stored refresh token; `clientId` is the stored
 * `sso_client_id` (`null` = the primary app). Refresh tokens can only be refreshed by their issuing app.
 */
export function ssoCredentialsFor(env: SsoAppsEnv, clientId: string | null): SsoAppCredentials {
	const primaryId = env.EVE_SSO_CLIENT_ID ?? '';
	if (clientId === null || clientId === primaryId) {
		if (!primaryId || !env.EVE_SSO_CLIENT_SECRET)
			return {
				ok: false,
				kind: 'unconfigured',
				message: 'Token refresh needs EVE_SSO_CLIENT_ID and EVE_SSO_CLIENT_SECRET'
			};
		return { ok: true, clientId: primaryId, clientSecret: env.EVE_SSO_CLIENT_SECRET };
	}
	if (clientId === env.EVE_SSO_EXTRA_CLIENT_ID && env.EVE_SSO_EXTRA_CLIENT_SECRET)
		return { ok: true, clientId, clientSecret: env.EVE_SSO_EXTRA_CLIENT_SECRET };
	return {
		ok: false,
		kind: 'unknown',
		message: `${SSO_APP_UNKNOWN}: token issued by EVE SSO app ${clientId}, which this deployment has no credentials for`
	};
}

/** The stored refresh token of a character (`characters` columns). */
export interface StoredRefreshToken {
	characterId: number;
	refreshTokenEnc: string | null;
	/** Client id of the SSO app that issued the token; `null` = the primary app. */
	ssoClientId: string | null;
}

/** The part of a D1 database {@link refreshStoredToken} writes with. */
export interface TokenStore {
	prepare(query: string): { bind(...values: unknown[]): { run(): Promise<{ meta: { changes: number } }> } };
}

export type StoredTokenRefresh =
	| { ok: true; accessToken: string; /** Seconds. */ expiresIn: number }
	/**
	 * `message`: the user-facing sentence stored in `characters.last_error` (`./errors.ts`). `invalid`: the
	 * token can never be refreshed again (`token_status = 'invalid'`).
	 */
	| { ok: false; invalid: boolean; message: string };

/**
 * Refreshes a character's stored refresh token with the SSO app that issued it and stores the rotated
 * token (encrypted with `TOKEN_ENCRYPTION_KEY`; `last_refreshed_at`, `last_error` cleared). A missing
 * key, primary app credentials or a token that does not decrypt with the key only record
 * `ERROR_INTERNAL`; no stored token, a token of an app without credentials (`SSO_APP_UNKNOWN`) and
 * `invalid_grant` mark the character `token_status = 'invalid'`; other SSO failures only record
 * `last_error`. Causes are logged.
 *
 * Every write only applies while the character still holds the token read (`refresh_token_enc IS` it):
 * a newer grant stored meanwhile (a login) is kept, and this call's access token is still returned.
 * EVE has rotated the token once SSO answered, so storing it goes through `retryWrite`; when that keeps
 * failing the error is logged and thrown.
 */
export async function refreshStoredToken(options: {
	db: TokenStore;
	env: SsoAppsEnv & { TOKEN_ENCRYPTION_KEY?: string };
	character: StoredRefreshToken;
	fetch: FetchFn;
	userAgent: string;
	retryWrite: <T>(write: () => Promise<T>) => Promise<T>;
	now?: number;
}): Promise<StoredTokenRefresh> {
	const { db, env, character } = options;
	const label = `Token refresh of character ${character.characterId}`;
	const fail = async (invalid: boolean, message: string, cause: unknown): Promise<StoredTokenRefresh> => {
		console.error(`${label} failed${invalid ? ' (token invalid)' : ''}`, cause);
		await db
			.prepare(
				`UPDATE characters SET last_error = ?${invalid ? ", token_status = 'invalid'" : ''}
				WHERE character_id = ? AND refresh_token_enc IS ?`
			)
			.bind(message, character.characterId, character.refreshTokenEnc)
			.run();
		return { ok: false, invalid, message };
	};

	const key = env.TOKEN_ENCRYPTION_KEY;
	if (!key) return fail(false, ERROR_INTERNAL, 'Token refresh needs TOKEN_ENCRYPTION_KEY');
	const app = ssoCredentialsFor(env, character.ssoClientId);
	if (!app.ok)
		return fail(
			app.kind === 'unknown',
			app.kind === 'unknown' ? TOKEN_ERROR_APP_RETIRED : ERROR_INTERNAL,
			app.message
		);
	if (character.refreshTokenEnc === null) return fail(true, TOKEN_ERROR_REVOKED, 'no stored refresh token');
	let refreshToken: string;
	try {
		refreshToken = await decryptToken(character.refreshTokenEnc, key);
	} catch (error) {
		// A wrong or malformed TOKEN_ENCRYPTION_KEY fails every token; that is not the tokens' fault.
		return fail(false, ERROR_INTERNAL, error);
	}
	let token: TokenResponse;
	try {
		token = await refreshAccessToken({
			fetch: options.fetch,
			userAgent: options.userAgent,
			clientId: app.clientId,
			clientSecret: app.clientSecret,
			refreshToken
		});
	} catch (error) {
		const failure = tokenRefreshFailure(error);
		return fail(failure.invalid, failure.message, error);
	}
	const refreshTokenEnc = await encryptToken(token.refreshToken || refreshToken, key);
	const now = options.now ?? Date.now();
	try {
		await options.retryWrite(() =>
			db
				.prepare(
					`UPDATE characters SET refresh_token_enc = ?, last_refreshed_at = ?, last_error = NULL
					WHERE character_id = ? AND refresh_token_enc IS ?`
				)
				.bind(refreshTokenEnc, now, character.characterId, character.refreshTokenEnc)
				.run()
		);
	} catch (error) {
		console.error(`${label}: rotated refresh token not stored`, error);
		throw error;
	}
	return { ok: true, accessToken: token.accessToken, expiresIn: token.expiresIn };
}

export interface VerifiedCharacter {
	characterId: number;
	name: string;
	scopes: string[];
	ownerHash: string;
}

/** Remote JWKS per User-Agent (one per worker in practice). */
const remoteJwks = new Map<string, JWTVerifyGetKey>();

function jwksFor(userAgent: string): JWTVerifyGetKey {
	let jwks = remoteJwks.get(userAgent);
	if (!jwks) {
		jwks = createRemoteJWKSet(new URL(SSO_JWKS_URL), { headers: { 'User-Agent': userAgent } });
		remoteJwks.set(userAgent, jwks);
	}
	return jwks;
}

/** Verifies an EVE SSO access token (signature, issuer, expiry, audience `clientId` + `EVE Online`). */
export async function verifyAccessToken(
	jwt: string,
	clientId: string,
	options: { userAgent: string; getKey?: JWTVerifyGetKey; currentDate?: Date }
): Promise<VerifiedCharacter> {
	const getKey = options.getKey ?? jwksFor(options.userAgent);
	const { payload } = await jwtVerify(jwt, getKey, {
		issuer: SSO_ISSUERS,
		currentDate: options.currentDate,
		requiredClaims: ['sub', 'exp']
	});
	const audience = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
	if (!audience.includes(clientId) || !audience.includes(SSO_AUDIENCE)) {
		throw new Error('EVE SSO token audience mismatch');
	}
	const match = /^CHARACTER:EVE:(\d+)$/.exec(payload.sub ?? '');
	if (!match) throw new Error('EVE SSO token subject is not a character');
	const scp = payload.scp;
	const scopes = Array.isArray(scp) ? scp.map(String) : typeof scp === 'string' ? [scp] : [];
	return {
		characterId: Number(match[1]),
		name: typeof payload.name === 'string' ? payload.name : '',
		scopes,
		ownerHash: typeof payload.owner === 'string' ? payload.owner : ''
	};
}
