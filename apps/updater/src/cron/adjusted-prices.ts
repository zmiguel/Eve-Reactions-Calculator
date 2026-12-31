import { getCoreDb, jsonInsertSql, trackedTypeIds, upsertClause } from '@reactions/db';
import { ESI_BASE_URL, fetchMarketPrices, isEsiDowntime } from '@reactions/eve';
import { MARKET_PRICES_PATH } from '../config.ts';
import { conditionalRefresh, describeOutcome, esiClient } from '../http.ts';
import { failJobRun, finishJobRun, inlineRunId, NO_NEW_DATA, startJobRun } from '../jobs.ts';
import { publishMarketSnapshot } from '../market-snapshot.ts';

export const MARKET_PRICES_URL = ESI_BASE_URL + MARKET_PRICES_PATH;

const ADJUSTED_COLUMNS = ['type_id', 'adjusted_price', 'average_price', 'updated_at'];
/** One statement: tracked types only, far below D1's 2 MB limit of the JSON parameter. */
const ADJUSTED_SQL = jsonInsertSql(
	'adjusted_prices',
	ADJUSTED_COLUMNS,
	upsertClause('adjusted_prices', ADJUSTED_COLUMNS, ['type_id'], ['updated_at'])
);

/**
 * Cron step 1: conditional GET `/markets/prices`, written to `adjusted_prices` (tracked types only) and then
 * to `market:v1`. From cron a `job_runs` row (kind `adjusted_prices`) is written only when data is written
 * or the refresh fails. A `manual` run (admin RPC) requests even while the cached response is fresh and
 * always records its row. Returns the log line fragment.
 */
export async function refreshAdjustedPrices(env: Env, now: number, manual = false): Promise<string> {
	const db = getCoreDb(env.DB);
	const runId = inlineRunId('adjusted_prices', now, manual);
	try {
		if (manual) await startJobRun(env, runId, 'adjusted_prices', now);
		const outcome = await conditionalRefresh(
			env,
			MARKET_PRICES_URL,
			now,
			(etag) => fetchMarketPrices(esiClient(env), { etag }),
			async (prices) => {
				const tracked = new Set(await trackedTypeIds(db));
				// Without reactions (SDE not imported yet) nothing is tracked: keep no validator so the
				// next tick fetches the full list again instead of receiving 304.
				if (tracked.size === 0) {
					if (manual)
						await finishJobRun(env, runId, 'ok', {
							received: prices.length,
							written: 0,
							note: 'no reactions imported yet'
						});
					return { result: 0, store: false };
				}
				await startJobRun(env, runId, 'adjusted_prices', now);
				const rows = prices
					.filter((p) => p.adjustedPrice !== null && tracked.has(p.typeId))
					.map((p) => [p.typeId, p.adjustedPrice, p.averagePrice, now]);
				if (rows.length > 0) await env.DB.prepare(ADJUSTED_SQL).bind(JSON.stringify(rows)).run();
				await publishMarketSnapshot(env, now);
				await finishJobRun(env, runId, 'ok', { received: prices.length, written: rows.length });
				return { result: rows.length, store: true };
			},
			manual
		);
		if (manual && outcome.kind !== 'updated') await finishJobRun(env, runId, 'ok', NO_NEW_DATA);
		return describeOutcome(outcome, (written) =>
			written === 0 ? 'no tracked types yet' : `${written} adjusted prices written, market:v1 published`
		);
	} catch (error) {
		// The daily downtime is no failure of a cron run (the next open tick refreshes); a manual run
		// already recorded its row, so that one ends `failed`.
		if (!isEsiDowntime(error) || manual) await failJobRun(env, runId, 'adjusted_prices', now, error);
		throw error;
	}
}
