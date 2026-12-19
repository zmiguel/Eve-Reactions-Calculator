import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import * as coreSchema from './schema/core.ts';
import * as historySchema from './schema/history.ts';

export type CoreDb = DrizzleD1Database<typeof coreSchema>;
export type HistoryDb = DrizzleD1Database<typeof historySchema>;
type AnyD1Db = DrizzleD1Database<Record<string, unknown>>;

export function getCoreDb(d1: D1Database): CoreDb {
	return drizzle(d1, { schema: coreSchema });
}

export function getHistoryDb(d1: D1Database): HistoryDb {
	return drizzle(d1, { schema: historySchema });
}

/** D1 allows at most 100 bound parameters per statement. */
export function chunkRows<T>(rows: readonly T[], columnsPerRow: number): T[][] {
	const size = Math.max(1, Math.floor(100 / columnsPerRow));
	const chunks: T[][] = [];
	for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
	return chunks;
}

/**
 * Runs a D1 write, retrying it `retries` more times after `delayMs`, `2 × delayMs`, …; the last error is
 * rethrown. For writes that must not be lost, e.g. a refresh token EVE has already rotated.
 */
export async function retryWrite<T>(write: () => Promise<T>, retries = 2, delayMs = 100): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await write();
		} catch (error) {
			if (attempt >= retries) throw error;
			// `Promise.withResolvers` is not in this package's TypeScript lib.
			await new Promise((resolve) => setTimeout(resolve, delayMs * 2 ** attempt));
		}
	}
}

/**
 * `INSERT INTO <table> (<columns>) SELECT … FROM json_each(?1)`: every row travels as one JSON array
 * bound to a single parameter (D1 limits the number of bound parameters per statement), so a whole
 * hub × type set is one statement. Row `i` is an array in `columns` order. D1 limits a bound value to
 * 2 MB: callers whose rows can exceed that split them over several statements.
 */
export function jsonInsertSql(table: string, columns: readonly string[], conflict = ''): string {
	const values = columns.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ');
	return `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${values} FROM json_each(?1) WHERE true ${conflict}`;
}

/**
 * `ON CONFLICT (<keys>) DO UPDATE SET` every column that is not a key, only when one of them other than
 * `untracked` changed: D1 bills an unchanged row rewritten by a plain upsert as written. `untracked`
 * columns (refresh times) are still set whenever the row is rewritten.
 */
export function upsertClause(
	table: string,
	columns: readonly string[],
	keys: readonly string[],
	untracked: readonly string[] = []
): string {
	const updated = columns.filter((c) => !keys.includes(c));
	const set = updated.map((c) => `${c} = excluded.${c}`);
	const changed = updated
		.filter((c) => !untracked.includes(c))
		.map((c) => `${table}.${c} IS NOT excluded.${c}`);
	const where = changed.length > 0 ? ` WHERE ${changed.join(' OR ')}` : '';
	return `ON CONFLICT (${keys.join(', ')}) DO UPDATE SET ${set.join(', ')}${where}`;
}

// D1 limits the terms of one compound SELECT (six fail with "too many terms"): two nested unions of three.
const TRACKED_TYPE_IDS_SQL = sql`
	SELECT type_id FROM (
		SELECT blueprint_type_id AS type_id FROM reactions
		UNION SELECT product_type_id FROM reactions
		UNION SELECT type_id FROM reaction_materials
	)
	UNION SELECT type_id FROM (
		SELECT material_type_id AS type_id FROM reprocess_materials
		UNION SELECT blueprint_type_id FROM material_blueprint_materials
		UNION SELECT type_id FROM material_blueprint_materials
	)
	ORDER BY type_id`;

/**
 * The engine's `trackedTypeIds` from the SDE tables: reaction blueprint ids, material ids, product ids,
 * reprocess output ids, and the fuel block blueprints with their materials.
 */
export async function trackedTypeIds(db: AnyD1Db | CoreDb): Promise<number[]> {
	const rows = await db.all<{ type_id: number }>(TRACKED_TYPE_IDS_SQL);
	return rows.map((r) => r.type_id);
}
