import { jsonInsertSql, upsertClause } from '@reactions/db';
import { ESI_BASE_URL, fetchIndustrySystems, isEsiDowntime } from '@reactions/eve';
import { INDUSTRY_SYSTEMS_PATH } from '../config.ts';
import { conditionalRefresh, describeOutcome, esiClient } from '../http.ts';
import { failJobRun, finishJobRun, inlineRunId, NO_NEW_DATA, startJobRun } from '../jobs.ts';
import { publishMarketSnapshot } from '../market-snapshot.ts';

export const INDUSTRY_SYSTEMS_URL = ESI_BASE_URL + INDUSTRY_SYSTEMS_PATH;

const COST_INDEX_COLUMNS = ['system_id', 'reaction', 'manufacturing', 'updated_at'];
/** One statement: ESI lists some 5,000 systems, a few hundred kB of JSON (D1 allows 2 MB per value). */
const COST_INDEX_SQL = jsonInsertSql(
	'cost_indices',
	COST_INDEX_COLUMNS,
	upsertClause('cost_indices', COST_INDEX_COLUMNS, ['system_id'], ['updated_at'])
);

/**
 * Cron step 2: conditional GET `/industry/systems`, written to `cost_indices` (`reaction`, `manufacturing`)
 * for every returned system and then to `market:v1`. An activity missing for a system is stored as 0. From
 * cron a `job_runs` row (kind `cost_indices`) is written on 200 or failure only. A `manual` run (admin RPC)
 * requests even while the cached response is fresh and always records its row. Returns the log line
 * fragment.
 */
export async function refreshCostIndices(env: Env, now: number, manual = false): Promise<string> {
	const runId = inlineRunId('cost_indices', now, manual);
	try {
		if (manual) await startJobRun(env, runId, 'cost_indices', now);
		const outcome = await conditionalRefresh(
			env,
			INDUSTRY_SYSTEMS_URL,
			now,
			(etag) => fetchIndustrySystems(esiClient(env), { etag }),
			async (systems) => {
				await startJobRun(env, runId, 'cost_indices', now);
				const rows = systems.map((s) => [
					s.systemId,
					s.costIndices.reaction ?? 0,
					s.costIndices.manufacturing ?? 0,
					now
				]);
				if (rows.length > 0) await env.DB.prepare(COST_INDEX_SQL).bind(JSON.stringify(rows)).run();
				await publishMarketSnapshot(env, now);
				await finishJobRun(env, runId, 'ok', { systems: rows.length });
				return { result: rows.length, store: true };
			},
			manual
		);
		if (manual && outcome.kind !== 'updated') await finishJobRun(env, runId, 'ok', NO_NEW_DATA);
		return describeOutcome(outcome, (written) => `${written} systems written, market:v1 published`);
	} catch (error) {
		// The daily downtime is no failure of a cron run (the next open tick refreshes); a manual run
		// already recorded its row, so that one ends `failed`.
		if (!isEsiDowntime(error) || manual) await failJobRun(env, runId, 'cost_indices', now, error);
		throw error;
	}
}
