/**
 * Readers, access tokens, failure sentences and JSON parameter chunks shared by the inventory and
 * tracking sync workflows.
 */
import { NonRetryableError } from 'cloudflare:workflows';
import { characters, getCoreDb, inventorySourceReaders } from '@reactions/db';
import {
	ERROR_INTERNAL,
	fetchAffiliations,
	hasFeature,
	TOKEN_ERROR_REVOKED,
	userFacingError
} from '@reactions/eve';
import { and, asc, eq, sql } from 'drizzle-orm';
import { writeAffiliations } from './cron/affiliations.ts';
import { esiClient } from './http.ts';
import { failInventorySync } from './inventory.ts';
import { errorMessage } from './jobs.ts';
import { refreshCharacterToken } from './tokens.ts';
import type { AccessTokenResult, StoredToken } from './tokens.ts';
import { failTrackingSync } from './tracking.ts';

/** `values` as JSON arrays of at most `size` values each, one per bound parameter (D1 caps one at 2 MB). */
export function jsonChunks(values: readonly unknown[], size: number): string[] {
	const chunks: string[] = [];
	for (let i = 0; i < values.length; i += size) chunks.push(JSON.stringify(values.slice(i, i + size)));
	return chunks;
}

/** The workflow a helper works for: its log prefix and the sync status an invalid token ends. */
export type SyncWorkflow = 'inventory' | 'tracking';

/** A character that may read a connection (`characters` columns of the token). */
export interface Reader extends StoredToken {
	name: string;
	scopes: string;
	tokenStatus: string;
}

export const READER_COLUMNS = {
	characterId: characters.characterId,
	name: characters.name,
	scopes: characters.scopes,
	refreshTokenEnc: characters.refreshTokenEnc,
	ssoClientId: characters.ssoClientId,
	tokenStatus: characters.tokenStatus
};

/** Character `characterId` of the connection's account; any other character stops the run. */
export async function loadReader(env: Env, source: { userId: string }, characterId: number): Promise<Reader> {
	const reader = await getCoreDb(env.DB)
		.select(READER_COLUMNS)
		.from(characters)
		.where(and(eq(characters.characterId, characterId), eq(characters.userId, source.userId)))
		.get();
	if (!reader) throw new NonRetryableError(`reading character ${characterId} was removed`);
	return reader;
}

/** User-facing failure of an ESI request a step gives up on (`what`: e.g. `assets page 2`). */
export const esiFailure = (status: number, what: string) =>
	`ESI answered HTTP ${status} for ${what}. The next sync tries again.`;

/** User-facing failure of a paged read whose later pages ESI answered from a newer snapshot than page 1. */
export const esiUpdated = (what: string) =>
	`ESI updated the ${what} during the sync. The next sync tries again.`;

/**
 * The user-facing sentences steps throw on purpose ({@link esiFailure}, {@link esiUpdated}, no reader
 * left, a token refresh EVE did not answer), found in an error message that may wrap them.
 */
const SYNC_FAILURE =
	/ESI answered HTTP \d{3} for [a-z0-9 ]+\. The next sync tries again\.|ESI updated the [a-z ]+ during the sync\. The next sync tries again\.|No character can read .+|EVE Online (?:did not answer|answered HTTP \d{3})\. It will be retried\./;

/** `last_error` of a failed sync or stream: a sentence a step threw on purpose, else a generic one (cause logged). */
export function syncFailureMessage(error: unknown, workflow: SyncWorkflow): string {
	const message = error instanceof Error ? error.message : String(error);
	const sentence = SYNC_FAILURE.exec(message)?.[0];
	if (sentence) return userFacingError(sentence);
	console.error(`[${workflow}] sync failed: ${errorMessage(error)}`);
	return ERROR_INTERNAL;
}

/** A fresh access token of `reader`; a character already `token_status <> 'ok'` is invalid without asking SSO. */
export function readerToken(env: Env, reader: Reader, runId: string): Promise<AccessTokenResult> {
	if (reader.tokenStatus === 'ok') return refreshCharacterToken(env, reader, runId);
	return Promise.resolve({ ok: false, invalid: true, message: TOKEN_ERROR_REVOKED });
}

/**
 * A fresh access token of the reading character. A token that can no longer be refreshed ends the
 * `workflow`'s sync as `error` with the token sentence (`NonRetryableError`); other refresh failures
 * throw so the step retries.
 */
export async function accessToken(
	env: Env,
	source: { sourceId: number },
	reader: Reader,
	runId: string,
	workflow: SyncWorkflow
): Promise<string> {
	const token = await readerToken(env, reader, runId);
	if (token.ok) return token.accessToken;
	if (!token.invalid) throw new Error(token.message);
	const message = `${reader.name}: ${token.message}`;
	const fail = workflow === 'inventory' ? failInventorySync : failTrackingSync;
	await fail(env, source.sourceId, runId, message);
	throw new NonRetryableError(message);
}

/**
 * `tracking_streams` row of a connection keeping the `Expires` of its readers' `/characters/affiliation`
 * lookup (never a stream line, never makes a connection due); shared by the inventory and tracking syncs.
 */
export const AFFILIATIONS_REQUEST = 'affiliations';

/** Stores the `Expires` of request row `name` of the connection (see `AFFILIATIONS_REQUEST`). */
export async function storeRequestExpiry(
	env: Env,
	source: { sourceId: number; userId: string },
	name: string,
	expiresAt: number | null,
	now: number
): Promise<void> {
	await env.DB.prepare(
		`INSERT INTO tracking_streams (source_id, stream, user_id, status, expires_at, last_synced_at)
		VALUES (?1, ?2, ?3, 'ok', ?4, ?5)
		ON CONFLICT (source_id, stream) DO UPDATE SET expires_at = excluded.expires_at,
			last_synced_at = excluded.last_synced_at`
	)
		.bind(source.sourceId, name, source.userId, expiresAt, now)
		.run();
}

/** True while request row `name` of the connection has an `Expires` after `now`. */
export async function requestFresh(env: Env, sourceId: number, name: string, now: number): Promise<boolean> {
	const row = await env.DB.prepare(
		'SELECT expires_at FROM tracking_streams WHERE source_id = ? AND stream = ?'
	)
		.bind(sourceId, name)
		.first<{ expires_at: number | null }>();
	return row?.expires_at != null && row.expires_at > now;
}

/**
 * A corporation connection's readers: its pool (`inventory_source_readers`, only characters of the
 * connection's account), the preferred reader (`characterId`) first, then in the order they were added;
 * `readers` are those with `feature`, `members` the pool members in the corporation, `notes` why pool
 * members are left out. Membership comes from one bulk affiliation lookup of the pool (stored on
 * `characters`), not asked again before its `Expires` (the `AFFILIATIONS_REQUEST` row): until then the
 * stored `characters.corporation_id` is used.
 */
export async function corporationReaders(
	env: Env,
	source: { sourceId: number; userId: string; ownerId: number; ownerName: string; characterId: number },
	feature: 'corp_assets' | 'corp_tracking',
	now: number
): Promise<{ readers: Reader[]; members: Set<number>; notes: string[] }> {
	const pool = await getCoreDb(env.DB)
		.select({ ...READER_COLUMNS, corporationId: characters.corporationId })
		.from(inventorySourceReaders)
		.innerJoin(characters, eq(characters.characterId, inventorySourceReaders.characterId))
		.where(and(eq(inventorySourceReaders.sourceId, source.sourceId), eq(characters.userId, source.userId)))
		.orderBy(
			sql`${characters.characterId} = ${source.characterId} DESC`,
			asc(inventorySourceReaders.createdAt),
			asc(characters.characterId)
		)
		.all();
	const notes: string[] = [];
	if (pool.length === 0) notes.push('no character is set to read it');
	const label = feature === 'corp_assets' ? 'Corporation assets' : 'Corporation profit tracking';
	const readers = pool.filter((c) => {
		if (hasFeature(c.scopes, feature)) return true;
		notes.push(`${c.name} has not allowed ${label}`);
		return false;
	});
	const members = new Set<number>();
	if (readers.length === 0) return { readers, members, notes };
	if (await requestFresh(env, source.sourceId, AFFILIATIONS_REQUEST, now)) {
		for (const c of pool) if (c.corporationId === source.ownerId) members.add(c.characterId);
		return { readers, members, notes };
	}
	const affiliations = await fetchAffiliations(
		esiClient(env),
		pool.map((c) => c.characterId)
	);
	const refused = affiliations.failedChunks[0];
	if (refused) throw new Error(esiFailure(refused.status, 'the corporation lookup'));
	await writeAffiliations(
		env,
		affiliations.items.map((a) => ({
			id: a.characterId,
			c: a.corporationId,
			cn: a.corporationId === source.ownerId ? source.ownerName : null,
			a: a.allianceId,
			an: null
		})),
		now
	);
	await storeRequestExpiry(env, source, AFFILIATIONS_REQUEST, affiliations.expiresAt, now);
	for (const a of affiliations.items) if (a.corporationId === source.ownerId) members.add(a.characterId);
	return { readers, members, notes };
}
