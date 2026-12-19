import { getCoreDb, jobRuns } from '@reactions/db';
import { desc, eq, like, or } from 'drizzle-orm';
import { DAILY_MAX_TRIES, DAILY_START_MINUTE_UTC } from '../config.ts';
import { utcDate } from '../dates.ts';
import { startWorkflowRun } from '../workflows/instances.ts';
import { settleRunningRuns } from './prices.ts';
import { importedSdeBuild } from './sde-check.ts';

/**
 * Cron step 5: from 11:20 UTC, starts `DailyWorkflow` instance `daily-<today>` (params `{ date: today }`)
 * unless `job_runs` already has that run. When the day's latest cron run failed (its create failed, or
 * the workflow errored, was terminated or vanished: `settleRunningRuns` marks rows the workflow could
 * not), starts `daily-<today>-retry-<n>` instead, up to `DAILY_MAX_TRIES` runs a day.
 * Before the first SDE import nothing is tracked yet, so the run waits (a fresh deploy then gets its
 * full history on the first tick after the import). Returns the log line fragment.
 */
export async function startDaily(env: Env, now: number): Promise<string> {
	const at = new Date(now);
	if (at.getUTCHours() * 60 + at.getUTCMinutes() < DAILY_START_MINUTE_UTC)
		return 'skipped (before 11:20 UTC)';
	if ((await importedSdeBuild(env)) === null) return 'skipped (no SDE imported yet)';
	await settleRunningRuns(env, 'daily', env.DAILY, now);
	const date = utcDate(now);
	const first = `daily-${date}`;
	const runs = await getCoreDb(env.DB)
		.select({ runId: jobRuns.runId, status: jobRuns.status })
		.from(jobRuns)
		.where(or(eq(jobRuns.runId, first), like(jobRuns.runId, `${first}-retry-%`)))
		.orderBy(desc(jobRuns.startedAt))
		.all();
	const latest = runs[0];
	if (latest && (latest.status !== 'failed' || runs.length >= DAILY_MAX_TRIES))
		return `skipped (${latest.runId} ${latest.status})`;
	const runId = latest ? `${first}-retry-${runs.length}` : first;
	const instance = await startWorkflowRun(env, env.DAILY, runId, 'daily', { date }, now);
	return instance.created ? `started ${runId}` : `${runId} already exists`;
}
