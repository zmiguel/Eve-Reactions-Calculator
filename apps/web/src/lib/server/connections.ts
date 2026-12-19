import {
	characters,
	getCoreDb,
	inventorySourceReaders,
	inventorySources,
	type InventorySourceRow
} from '@reactions/db';
import { hasFeature, type FetchFn } from '@reactions/eve';
import { and, asc, eq, inArray, isNull, lte, or } from 'drizzle-orm';
import { formatUtc } from '#lib/format.js';
import type {
	ConnectionFeature,
	InventoryAddGroup,
	InventoryAddOption,
	InventoryAllowLink
} from '#lib/inventory/types.js';
import type { CharacterRow } from './auth/accounts.ts';
import { handOverPreferredReader } from './auth/accounts.ts';
import { LOGIN_AFFILIATION_TIMEOUT_MS, lookUpAffiliations } from './affiliations.ts';
import type { UpdaterApi, UpdaterNotice } from './updater.ts';

/** Connections one account may add. */
export const INVENTORY_SOURCE_LIMIT = 10;
/** A `running` sync older than this did not finish (the updater's `INVENTORY_RUN_STALE_MINUTES`). */
export const INVENTORY_RUN_STALE_MINUTES = 15;
/** A `running` tracking sync older than this did not finish (the updater's `TRACKING_RUN_STALE_MINUTES`). */
export const TRACKING_RUN_STALE_MINUTES = 15;
/** `last_error` of a sync that stayed `running` too long (the updater's `STALE_SYNC_ERROR`). */
export const STALE_SYNC_ERROR = 'sync did not finish';

export type InventorySourceKind = 'character' | 'corporation';
/** A connection's two switches. */
export type ConnectionSwitch = 'inventory' | 'tracking';

/** The feature a switch needs, per connection kind. */
export const SWITCH_FEATURES: Record<ConnectionSwitch, Record<InventorySourceKind, ConnectionFeature>> = {
	inventory: { character: 'assets', corporation: 'corp_assets' },
	tracking: { character: 'tracking', corporation: 'corp_tracking' }
};

/** A character can use `feature`: a working token with the feature's scopes. */
export function canRead(
	character: Pick<CharacterRow, 'scopes' | 'tokenStatus'>,
	feature: ConnectionFeature
): boolean {
	return character.tokenStatus === 'ok' && hasFeature(character.scopes, feature);
}

/** A character can read a connection of `kind` with at least one of its switches. */
function canConnect(
	character: Pick<CharacterRow, 'scopes' | 'tokenStatus'>,
	kind: InventorySourceKind
): boolean {
	return (
		canRead(character, SWITCH_FEATURES.inventory[kind]) || canRead(character, SWITCH_FEATURES.tracking[kind])
	);
}

/** "Allow" link granting `feature` to `character`, back to `/account/connections`. */
export function connectionAllowLink(
	character: Pick<CharacterRow, 'characterId' | 'name'>,
	feature: ConnectionFeature
): InventoryAllowLink {
	return {
		characterId: character.characterId,
		characterName: character.name,
		feature,
		href: `/auth/login?purpose=feature&feature=${feature}&characterId=${character.characterId}&returnTo=%2Faccount%2Fconnections`
	};
}

export type InventorySourceListing = InventorySourceRow & { characterName: string };

/**
 * The account's connections (oldest first) with the name of the character reading them. An inventory
 * or tracking sync `running` for more than `INVENTORY_RUN_STALE_MINUTES` / `TRACKING_RUN_STALE_MINUTES`
 * is marked `error` ("sync did not finish") first, the rule the updater applies.
 */
export async function listSources(
	env: Env,
	userId: string,
	now = Date.now()
): Promise<InventorySourceListing[]> {
	const db = getCoreDb(env.DB);
	const rows = await db
		.select({ source: inventorySources, characterName: characters.name })
		.from(inventorySources)
		.innerJoin(characters, eq(characters.characterId, inventorySources.characterId))
		.where(eq(inventorySources.userId, userId))
		.orderBy(asc(inventorySources.createdAt), asc(inventorySources.sourceId));
	const sources = rows.map((r) => r.source);
	const staleBefore = now - INVENTORY_RUN_STALE_MINUTES * 60_000;
	const stale = sources.filter(
		(s) => s.status === 'running' && (s.syncStartedAt === null || s.syncStartedAt <= staleBefore)
	);
	if (stale.length > 0) {
		await db
			.update(inventorySources)
			.set({ status: 'error', lastError: STALE_SYNC_ERROR })
			.where(
				and(
					inArray(
						inventorySources.sourceId,
						stale.map((s) => s.sourceId)
					),
					eq(inventorySources.status, 'running'),
					or(isNull(inventorySources.syncStartedAt), lte(inventorySources.syncStartedAt, staleBefore))
				)
			);
		for (const source of stale) Object.assign(source, { status: 'error', lastError: STALE_SYNC_ERROR });
	}
	const trackingStaleBefore = now - TRACKING_RUN_STALE_MINUTES * 60_000;
	const staleTracking = sources.filter(
		(s) =>
			s.trackingStatus === 'running' &&
			(s.trackingStartedAt === null || s.trackingStartedAt <= trackingStaleBefore)
	);
	if (staleTracking.length > 0) {
		await db
			.update(inventorySources)
			.set({ trackingStatus: 'error', trackingLastError: STALE_SYNC_ERROR })
			.where(
				and(
					inArray(
						inventorySources.sourceId,
						staleTracking.map((s) => s.sourceId)
					),
					eq(inventorySources.trackingStatus, 'running'),
					or(
						isNull(inventorySources.trackingStartedAt),
						lte(inventorySources.trackingStartedAt, trackingStaleBefore)
					)
				)
			);
		for (const source of staleTracking) {
			Object.assign(source, { trackingStatus: 'error', trackingLastError: STALE_SYNC_ERROR });
		}
	}
	return rows.map((r) => ({ ...r.source, characterName: r.characterName }));
}

/** The account's source `sourceId`, or undefined when it has no such source. */
export async function getSource(
	env: Env,
	userId: string,
	sourceId: number
): Promise<InventorySourceRow | undefined> {
	const [row] = await getCoreDb(env.DB)
		.select()
		.from(inventorySources)
		.where(and(eq(inventorySources.sourceId, sourceId), eq(inventorySources.userId, userId)));
	return row;
}

const esiUnavailable = 'EVE Online did not answer. Try again later.';

/** The character's corporation id and name are known. */
const hasCorporation = (
	c: CharacterRow
): c is CharacterRow & { corporationId: number; corporationName: string } =>
	c.corporationId !== null && Boolean(c.corporationName);

/**
 * `rows` with the corporation (and alliance) of those that can read a corporation connection but have
 * no corporation name filled in by {@link lookUpAffiliations} (stored on `characters`). Characters ESI
 * does not answer for (all of them when ESI fails) stay without a corporation.
 */
export async function resolveCorporations(
	env: Env,
	fetch: FetchFn,
	rows: readonly CharacterRow[],
	now: number
): Promise<CharacterRow[]> {
	const missing = rows.filter((c) => canConnect(c, 'corporation') && !hasCorporation(c));
	if (missing.length === 0) return [...rows];
	const found = await lookUpAffiliations(
		env,
		fetch,
		missing.map((c) => c.characterId),
		now,
		// Same bound as login: an ESI Retry-After must not hold up the page load.
		{ timeoutMs: LOGIN_AFFILIATION_TIMEOUT_MS }
	);
	return rows.map((c) => ({ ...c, ...found.get(c.characterId) }));
}

/**
 * Adds character `?3` of account `?1` to the reader pool of the account's source of corporation `?2`
 * (no row when either is not the account's, or it is in the pool already).
 */
const JOIN_POOL_SQL = `
	INSERT INTO inventory_source_readers (source_id, character_id, created_at)
	SELECT s.source_id, c.character_id, ?4
	FROM inventory_sources s JOIN characters c ON c.user_id = s.user_id
	WHERE s.user_id = ?1 AND s.kind = 'corporation' AND s.owner_id = ?2 AND c.character_id = ?3
	ON CONFLICT DO NOTHING`;

export type AddSourceOutcome =
	| {
			ok: true;
			joined?: undefined;
			sourceId: number;
			ownerName: string;
			/** The switches the new connection starts with: each one whose feature the reader has. */
			inventory: boolean;
			tracking: boolean;
	  }
	/** The corporation is already a connection: the character joined its reader pool (no sync started). */
	| { ok: true; joined: true; message: string }
	| { ok: false; joined?: undefined; message: string; allow?: InventoryAllowLink };

/**
 * Adds the character (`character`) or the corporation of `character` as a connection: Inventory on when
 * the character has the (corporation) assets feature, Profit tracking on when it has the (corporation)
 * tracking feature, each sync `pending`; at least one of them is needed. Stays within
 * `INVENTORY_SOURCE_LIMIT`; a personal owner already on the account is refused. A corporation comes from
 * the character's affiliation columns, else from public ESI; the new connection's reader pool starts
 * with `character`. A corporation the account already has (only this account's connections count) gets
 * `character` added to its pool instead.
 */
export async function addSource(
	env: Env,
	fetch: FetchFn,
	userId: string,
	character: CharacterRow,
	kind: InventorySourceKind,
	now = Date.now()
): Promise<AddSourceOutcome> {
	if (character.userId !== userId) return { ok: false, message: 'Pick one of your characters.' };
	const inventory = canRead(character, SWITCH_FEATURES.inventory[kind]);
	const tracking = canRead(character, SWITCH_FEATURES.tracking[kind]);
	if (!inventory && !tracking) {
		return {
			ok: false,
			message:
				kind === 'character'
					? `Allow personal assets or profit tracking for ${character.name} first.`
					: `Allow corporation assets or corporation profit tracking for ${character.name} first.`,
			allow: connectionAllowLink(character, SWITCH_FEATURES.inventory[kind])
		};
	}
	const db = getCoreDb(env.DB);
	let owner = { id: character.characterId, name: character.name };
	let existing = false;
	if (kind === 'corporation') {
		const [resolved] = await resolveCorporations(env, fetch, [character], now);
		if (!hasCorporation(resolved)) return { ok: false, message: esiUnavailable };
		owner = { id: resolved.corporationId, name: resolved.corporationName };
		const [source] = await db
			.select({ sourceId: inventorySources.sourceId })
			.from(inventorySources)
			.where(
				and(
					eq(inventorySources.userId, userId),
					eq(inventorySources.kind, 'corporation'),
					eq(inventorySources.ownerId, owner.id)
				)
			);
		existing = source !== undefined;
	}

	// The limit is checked in the insert itself, so two adds at once cannot pass it together; `full`
	// (same transaction) tells a refusal by the limit from one by the unique owner.
	const insert = env.DB.prepare(
		`INSERT INTO inventory_sources (user_id, character_id, kind, owner_id, owner_name, status, created_at,
			inventory_enabled, tracking_enabled, tracking_status)
		SELECT ?1, ?2, ?3, ?4, ?5, 'pending', ?6, ?7, ?8, CASE WHEN ?8 = 1 THEN 'pending' END
		WHERE (SELECT COUNT(*) FROM inventory_sources WHERE user_id = ?1) < ?9
		ON CONFLICT DO NOTHING RETURNING source_id`
	).bind(
		userId,
		character.characterId,
		kind,
		owner.id,
		owner.name,
		now,
		Number(inventory),
		Number(tracking),
		INVENTORY_SOURCE_LIMIT
	);
	const full = env.DB.prepare('SELECT COUNT(*) >= ?2 AS full FROM inventory_sources WHERE user_id = ?1').bind(
		userId,
		INVENTORY_SOURCE_LIMIT
	);
	const joinedPool = {
		ok: true,
		joined: true,
		message: `${character.name} will also be used to read ${owner.name}.`
	} as const;
	const readsAlready = { ok: false, message: `${character.name} already reads ${owner.name}.` } as const;
	// A corporation's source (unless the account has it already) and its pool row in one transaction.
	const join = env.DB.prepare(JOIN_POOL_SQL).bind(userId, owner.id, character.characterId, now);
	if (existing) return (await join.run()).meta.changes > 0 ? joinedPool : readsAlready;
	const [inserted, counted, joined] = await env.DB.batch(
		kind === 'character' ? [insert, full] : [insert, full, join]
	);
	const row = inserted?.results[0] as { source_id: number } | undefined;
	if (row) return { ok: true, sourceId: row.source_id, ownerName: owner.name, inventory, tracking };
	if (joined?.meta.changes) return joinedPool;
	if ((counted?.results[0] as { full: number } | undefined)?.full) {
		return { ok: false, message: `You can add up to ${INVENTORY_SOURCE_LIMIT} connections.` };
	}
	return kind === 'character'
		? { ok: false, message: 'This connection is already on your list.' }
		: readsAlready;
}

export type RemoveReaderOutcome =
	{ ok: true; message: string } | { ok: false; status: 400 | 404; message: string };

/**
 * Takes character `characterId` out of the reader pool of the account's corporation source `sourceId`.
 * The last pool member stays (the user removes the source instead); removing the preferred reader hands
 * the source to another pool member first (`handOverPreferredReader`).
 */
export async function removeReader(
	env: Env,
	userId: string,
	sourceId: number,
	characterId: number
): Promise<RemoveReaderOutcome> {
	const source = await getSource(env, userId, sourceId);
	if (!source || source.kind !== 'corporation') {
		return { ok: false, status: 404, message: 'That connection is not on your list.' };
	}
	const pool = await poolsOf(env, userId, [sourceId]);
	const reader = pool.find((r) => r.characterId === characterId);
	if (!reader)
		return { ok: false, status: 400, message: `That character does not read ${source.ownerName}.` };
	if (pool.length === 1) {
		return {
			ok: false,
			status: 400,
			message: `${reader.name} is the only character reading ${source.ownerName}. Remove the connection instead.`
		};
	}
	// Hand-over and delete in one transaction; the delete keeps the last member and the preferred reader.
	const [, removed] = await env.DB.batch([
		handOverPreferredReader(env, userId, characterId, sourceId),
		env.DB.prepare(
			`DELETE FROM inventory_source_readers
			WHERE source_id = ?1 AND character_id = ?2
				AND EXISTS (SELECT 1 FROM inventory_sources s
					WHERE s.source_id = ?1 AND s.user_id = ?3 AND s.character_id <> ?2)
				AND (SELECT count(*) FROM inventory_source_readers WHERE source_id = ?1) > 1`
		).bind(sourceId, characterId, userId)
	]);
	if ((removed.meta.changes ?? 0) === 0) {
		return { ok: false, status: 400, message: `${reader.name} is still needed to read ${source.ownerName}.` };
	}
	return { ok: true, message: `${reader.name} no longer reads ${source.ownerName}.` };
}

export interface PoolMember {
	sourceId: number;
	characterId: number;
	name: string;
}

/** Reader pools of the account's sources `sourceIds` (only its own characters), in the order added. */
export function poolsOf(env: Env, userId: string, sourceIds: number[]): Promise<PoolMember[]> {
	return getCoreDb(env.DB)
		.select({
			sourceId: inventorySourceReaders.sourceId,
			characterId: inventorySourceReaders.characterId,
			name: characters.name
		})
		.from(inventorySourceReaders)
		.innerJoin(inventorySources, eq(inventorySources.sourceId, inventorySourceReaders.sourceId))
		.innerJoin(characters, eq(characters.characterId, inventorySourceReaders.characterId))
		.where(
			and(
				inArray(inventorySourceReaders.sourceId, sourceIds),
				eq(inventorySources.userId, userId),
				eq(characters.userId, userId)
			)
		)
		.orderBy(asc(inventorySourceReaders.createdAt), asc(inventorySourceReaders.characterId));
}

/** Deletes the account's source with its places, items and selection. `false` when there is no such source. */
export async function removeSource(env: Env, userId: string, sourceId: number): Promise<boolean> {
	const deleted = await getCoreDb(env.DB)
		.delete(inventorySources)
		.where(and(eq(inventorySources.sourceId, sourceId), eq(inventorySources.userId, userId)))
		.returning({ sourceId: inventorySources.sourceId });
	return deleted.length > 0;
}

export interface SyncRequest {
	started: boolean;
	notice: UpdaterNotice;
}

export const SYNC_UNAVAILABLE = 'The sync could not be started right now. Try again later.';

/** `14:05 UTC` (the date too when it is not `now`'s UTC day). */
function utcTime(ms: number, now: number): string {
	const text = formatUtc(ms);
	return text.slice(0, 10) === formatUtc(now).slice(0, 10) ? text.slice(11) : text;
}

/** "ESI has no newer data for <owner> before <time> UTC." (`utcTime`). */
export function notBeforeNotice(ownerName: string, until: number, now: number): SyncRequest {
	return {
		started: false,
		notice: { ok: false, text: `ESI has no newer data for ${ownerName} before ${utcTime(until, now)}.` }
	};
}

/**
 * Asks the updater to sync the inventory of `source` now (`UPDATER.triggerInventorySync`). A connection
 * with Inventory off is refused with a notice. Before its `dataExpiresAt` (ESI `Expires` of the last
 * sync) ESI has nothing newer and must not be asked again: a notice, without calling the updater (the
 * updater refuses too, `notBefore`). A sync already running, a missing binding or an updater that does
 * not answer become notices instead of a 500.
 */
export async function requestInventorySync(
	env: Env,
	source: Pick<InventorySourceRow, 'sourceId' | 'ownerName' | 'dataExpiresAt' | 'inventoryEnabled'>,
	now = Date.now()
): Promise<SyncRequest> {
	if (!source.inventoryEnabled) {
		return {
			started: false,
			notice: { ok: false, text: `Inventory is off for ${source.ownerName}. Switch it on first.` }
		};
	}
	if (source.dataExpiresAt !== null && source.dataExpiresAt > now) {
		return notBeforeNotice(source.ownerName, source.dataExpiresAt, now);
	}
	// The generated types declare the binding by the updater's name only (untyped); its RPC surface is `UpdaterApi`.
	const updater = env.UPDATER as unknown as UpdaterApi | undefined;
	if (!updater) {
		console.error('UPDATER binding missing: inventory sync not started');
		return { started: false, notice: { ok: false, text: SYNC_UNAVAILABLE } };
	}
	try {
		const result = await updater.triggerInventorySync(source.sourceId);
		if ('busy' in result) {
			return { started: false, notice: { ok: false, text: 'A sync of this inventory is already running.' } };
		}
		if ('notBefore' in result) return notBeforeNotice(source.ownerName, result.notBefore, now);
		return { started: true, notice: { ok: true, text: 'Sync started.' } };
	} catch (e) {
		console.error('UPDATER.triggerInventorySync failed', e);
		return { started: false, notice: { ok: false, text: SYNC_UNAVAILABLE } };
	}
}

/**
 * "Add a connection" groups. Characters: those with Personal assets or Profit tracking that are not a
 * connection yet. Corporations: "<Corporation> via <Character>" for every character with Corporation
 * assets or Corporation profit tracking that is not in the pool of the account's connection for its
 * corporation (choosing it joins that pool, or adds the corporation); a character whose corporation
 * could not be looked up is listed disabled. With `full` (connection limit reached) only pool joins are
 * offered.
 */
export function connectionAddGroups(
	rows: readonly CharacterRow[],
	sources: readonly InventorySourceListing[],
	pools: readonly PoolMember[],
	full: boolean
): InventoryAddGroup[] {
	const personal = new Set(sources.filter((s) => s.kind === 'character').map((s) => s.ownerId));
	const corporations = new Map(
		sources.filter((s) => s.kind === 'corporation').map((s) => [s.ownerId, s.sourceId])
	);
	const pooled = new Set(pools.map((p) => `${p.sourceId}:${p.characterId}`));
	const personalOptions: InventoryAddOption[] = [];
	const corporationOptions: InventoryAddOption[] = [];
	const unknown: InventoryAddOption[] = [];
	for (const c of rows) {
		if (!full && canConnect(c, 'character') && !personal.has(c.characterId)) {
			personalOptions.push({ value: `character:${c.characterId}`, label: c.name });
		}
		if (!canConnect(c, 'corporation')) continue;
		const value = `corporation:${c.characterId}`;
		if (!hasCorporation(c)) {
			unknown.push({ value, label: `${c.name} (corporation unknown)`, disabled: true });
			continue;
		}
		const sourceId = corporations.get(c.corporationId);
		if (sourceId === undefined ? full : pooled.has(`${sourceId}:${c.characterId}`)) continue;
		corporationOptions.push({ value, label: `${c.corporationName} via ${c.name}` });
	}
	corporationOptions.push(...unknown);
	const groups: InventoryAddGroup[] = [];
	if (personalOptions.length > 0) groups.push({ label: 'Characters', options: personalOptions });
	if (corporationOptions.length > 0) groups.push({ label: 'Corporations', options: corporationOptions });
	return groups;
}
