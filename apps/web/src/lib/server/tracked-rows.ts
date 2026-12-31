/**
 * Which stored rows count for the profits pages. The rebuild only reads connections with Profit tracking
 * on, but its results stay until the next one: every query on them applies these conditions, so rows of
 * a connection switched off since then stay out. `row` is a table name or alias with a `user_id`, which
 * the query itself limits to the user.
 */
import type { Dataset } from '@reactions/engine';

/** Ledger refs: `transaction:<id>`, `contract:<id>`, `job:<id>` or `manual:<entryId>`. */
type RefKind = 'transaction' | 'contract' | 'job' | 'manual';

/** The id in `ref` when it is of `kind`. */
export const refId = (ref: string, kind: RefKind): number | null => {
	if (!ref.startsWith(`${kind}:`)) return null;
	const id = Number(ref.slice(kind.length + 1));
	return Number.isSafeInteger(id) ? id : null;
};

/** {@link refId} as an SQL expression, for a `ref` known to be of `kind`. */
export const refIdSql = (ref: string, kind: RefKind): string =>
	`CAST(substr(${ref}, ${kind.length + 2}) AS INTEGER)`;

/** SQL condition: `row` (with a `source_id`) belongs to a connection of its user with Profit tracking on. */
export const trackedSource = (row: string): string =>
	`EXISTS (SELECT 1 FROM inventory_sources src WHERE src.source_id = ${row}.source_id
		AND src.user_id = ${row}.user_id AND src.tracking_enabled = 1)`;

/**
 * SQL condition: the ref in column `ref` of `row` is a raw row of a connection with Profit tracking on, or
 * a purchase the user entered (`manual`) and did not delete. Jobs of every activity: manufacturing uses of
 * reaction output have `job` refs too.
 */
export const trackedRef = (row: string, ref: 'ref' | 'origin_ref' | 'use_ref'): string => {
	const column = `${row}.${ref}`;
	const raw = (kind: RefKind, table: string, idColumn: string, more = '') =>
		`(${column} GLOB '${kind}:*' AND EXISTS (SELECT 1 FROM ${table} raw WHERE raw.user_id = ${row}.user_id
			AND raw.${idColumn} = ${refIdSql(column, kind)}${more}))`;
	const on = ` AND ${trackedSource('raw')}`;
	return `(${raw('transaction', 'tracked_transactions', 'transaction_id', on)}
		OR ${raw('contract', 'tracked_contracts', 'contract_id', on)}
		OR ${raw('job', 'tracked_jobs', 'job_id', on)}
		OR ${raw('manual', 'manual_entries', 'entry_id')})`;
};

/**
 * SQL condition: `row` of `ledger_prices` is a purchase or sale that counts. Not transfers between own
 * parties, nor "Not tracked" items (no reaction or fuel block uses them).
 */
export const countedPrice = (row: string): string =>
	`(${row}.transfer = 0 AND ${row}.source_kind <> 'untracked')`;

// Job kinds. ESI `activity_id`s 9 and 11 are reactions, 1 is manufacturing. Manufacturing jobs are tracked
// for what they use, and fuel block jobs (a material-making blueprint) also for what they make.

/** SQL condition: `row` of `tracked_jobs` is a reaction job. */
export const reactionJob = (row: string): string => `${row}.activity_id IN (9, 11)`;

/** JSON array of the dataset's fuel block blueprints: the value to bind for {@link fuelBlockJob}. */
export const fuelBlockBlueprints = (dataset: Dataset | null): string =>
	JSON.stringify(
		dataset?.manufacturing?.filter((b) => b.makes === 'material').map((b) => b.blueprintTypeId) ?? []
	);

/** SQL condition: `row` of `tracked_jobs` is a fuel block job. `param` binds {@link fuelBlockBlueprints}. */
export const fuelBlockJob = (row: string, param: string): string =>
	`(${row}.activity_id = 1 AND ${row}.blueprint_type_id IN (SELECT value FROM json_each(${param})))`;

/** SQL condition: `row` of `tracked_jobs` is a job the ledger takes inputs for and makes a batch of. */
export const ledgerJob = (row: string, param: string): string =>
	`(${reactionJob(row)} OR ${fuelBlockJob(row, param)})`;

/**
 * SQL condition: `row` of `ledger_lots` was made by a fuel block job (the only manufacturing jobs whose
 * output is a batch).
 */
export const fuelBlockLot = (row: string): string =>
	`(${row}.origin = 'job' AND EXISTS (SELECT 1 FROM tracked_jobs made WHERE made.user_id = ${row}.user_id
		AND made.job_id = ${refIdSql(`${row}.origin_ref`, 'job')} AND made.activity_id = 1))`;
