import { jsonInsertSql, upsertClause } from '@reactions/db';
import { fetchFuzzworkAggregates } from '@reactions/eve';
import type { HubAggregate } from '@reactions/eve';
import { PRICE_ARCHIVE_KEY } from './config.ts';
import { DAY_MS } from './dates.ts';
import { httpFetch } from './http.ts';
import { errorMessage } from './jobs.ts';

export type PriceSource = 'esi' | 'esi_structure' | 'fuzzwork';

export interface PriceRow {
	hubId: string;
	typeId: number;
	source: PriceSource;
	aggregate: HubAggregate;
}

/** Hub × type row counts of one workflow step (step results stay this small). */
export interface PriceCounts {
	esi: number;
	fuzzwork: number;
	/** Hub × type pairs left without a new price (previous `latest_prices` row kept). */
	missing: number;
}

const LATEST_COLUMNS = [
	'hub_id',
	'type_id',
	'buy_max',
	'sell_min',
	'buy_p5',
	'sell_p5',
	'buy_volume',
	'sell_volume',
	'buy_orders',
	'sell_orders',
	'source',
	'observed_at'
];
/** Value columns of `price_snapshots` (besides the key `hub_id, type_id, snapshot_at`). */
const SNAPSHOT_VALUES = ['buy_max', 'sell_min', 'buy_p5', 'sell_p5', 'buy_volume', 'sell_volume', 'source'];
const SNAPSHOT_COLUMNS = ['hub_id', 'type_id', ...SNAPSHOT_VALUES];
const LATEST_SQL = jsonInsertSql(
	'latest_prices',
	LATEST_COLUMNS,
	upsertClause('latest_prices', LATEST_COLUMNS, ['hub_id', 'type_id'], ['observed_at'])
);

/**
 * Change-only snapshot insert of the rows in `?1` (arrays in `SNAPSHOT_COLUMNS` order) at `?2`
 * (`snapshot_at`); `?3` is the start of `?2`'s UTC day. A pair is skipped when its latest stored row
 * at or before `?2` is older than `?2`, from the same UTC day and equal in every value column: the
 * first refresh of a day stores every pair, later ones only changed pairs. A row already stored at `?2`
 * (a retried step) is upserted only when its values changed, so a retry writes nothing or the new
 * values. Both lookups use the primary key (`MAX(snapshot_at)` is one index probe).
 */
const SNAPSHOT_SQL = `WITH j AS (
		SELECT ${SNAPSHOT_COLUMNS.map((c, i) => `json_extract(value, '$[${i}]') AS ${c}`).join(', ')}
		FROM json_each(?1)
	)
	INSERT INTO price_snapshots (snapshot_at, ${SNAPSHOT_COLUMNS.join(', ')})
	SELECT ?2, ${SNAPSHOT_COLUMNS.map((c) => `j.${c}`).join(', ')} FROM j
	WHERE NOT EXISTS (
		SELECT 1 FROM price_snapshots p
		WHERE p.hub_id = j.hub_id AND p.type_id = j.type_id
			AND p.snapshot_at = (
				SELECT MAX(q.snapshot_at) FROM price_snapshots q
				WHERE q.hub_id = j.hub_id AND q.type_id = j.type_id AND q.snapshot_at <= ?2
			)
			AND p.snapshot_at < ?2 AND p.snapshot_at >= ?3
			AND ${SNAPSHOT_VALUES.map((c) => `p.${c} IS j.${c}`).join(' AND ')}
	)
	${upsertClause('price_snapshots', ['snapshot_at', ...SNAPSHOT_COLUMNS], ['hub_id', 'type_id', 'snapshot_at'])}`;

/**
 * Upserts `latest_prices` and inserts the change-only `price_snapshots` rows (`SNAPSHOT_SQL`); a
 * retried step with the same rows writes nothing.
 */
export async function writePrices(env: Env, rows: readonly PriceRow[], snapshotAt: number): Promise<void> {
	if (rows.length === 0) return;
	const snapshots = rows.map(({ hubId, typeId, source, aggregate: a }) => [
		hubId,
		typeId,
		a.buyMax,
		a.sellMin,
		a.buyP5,
		a.sellP5,
		a.buyVolume,
		a.sellVolume,
		source
	]);
	const latest = rows.map(({ hubId, typeId, source, aggregate: a }) => [
		hubId,
		typeId,
		a.buyMax,
		a.sellMin,
		a.buyP5,
		a.sellP5,
		a.buyVolume,
		a.sellVolume,
		a.buyOrders,
		a.sellOrders,
		source,
		snapshotAt
	]);
	const dayStartAt = Math.floor(snapshotAt / DAY_MS) * DAY_MS;
	await env.HISTORY_DB.prepare(SNAPSHOT_SQL).bind(JSON.stringify(snapshots), snapshotAt, dayStartAt).run();
	await env.DB.prepare(LATEST_SQL).bind(JSON.stringify(latest)).run();
}

/** Price archive row columns after `snapshotAt`, selected from `latest_prices` or `price_snapshots`. */
export const ARCHIVE_COLUMNS = `hub_id AS hubId, type_id AS typeId, buy_max AS buyMax, sell_min AS sellMin,
	buy_p5 AS buyP5, sell_p5 AS sellP5, buy_volume AS buyVolume, sell_volume AS sellVolume, source`;

/** Writes the rows of the refresh at `snapshotAt` gzipped to R2 (`PRICE_ARCHIVE_KEY`); returns its bytes. */
export async function archivePrices(env: Env, snapshotAt: number, rows: readonly unknown[]): Promise<number> {
	const stream = new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream('gzip'));
	const body = new Uint8Array(await new Response(stream).arrayBuffer());
	await env.ARCHIVE.put(PRICE_ARCHIVE_KEY(snapshotAt), body, {
		httpMetadata: { contentType: 'application/gzip' }
	});
	return body.byteLength;
}

/**
 * Fuzzwork aggregates for `typeIds` at a hub's `fuzzwork_location_id` as `source='fuzzwork'` rows.
 * No location or a Fuzzwork failure yields no rows (callers count those pairs as missing).
 */
export async function fuzzworkRows(
	hub: { hubId: string; fuzzworkLocationId: number | null },
	typeIds: readonly number[],
	userAgent: string
): Promise<PriceRow[]> {
	if (typeIds.length === 0 || hub.fuzzworkLocationId === null) return [];
	let aggregates: Record<number, HubAggregate>;
	try {
		aggregates = await fetchFuzzworkAggregates(httpFetch, userAgent, hub.fuzzworkLocationId, [...typeIds]);
	} catch (error) {
		console.error(`[prices] fuzzwork ${hub.hubId}: ${errorMessage(error)}`);
		return [];
	}
	return typeIds
		.filter((typeId) => aggregates[typeId] !== undefined)
		.map((typeId) => ({ hubId: hub.hubId, typeId, source: 'fuzzwork', aggregate: aggregates[typeId]! }));
}
