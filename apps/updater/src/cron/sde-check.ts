import { getCoreDb, jobRuns, sdeState } from '@reactions/db';
import { fetchSdeLatest, SDE_LATEST_URL } from '@reactions/eve';
import { desc, eq, like, or } from 'drizzle-orm';
import { SDE_CHECK_MAX_MINUTE, SDE_MAX_TRIES } from '../config.ts';
import { getHttpCache, httpFetch, saveHttpCache, touchHttpCache, userAgent } from '../http.ts';
import { createWorkflowInstance } from '../workflows/instances.ts';
import { settleRunningRuns } from './prices.ts';

/** Build number of the imported SDE, `null` before the first import. */
export async function importedSdeBuild(env: Env): Promise<number | null> {
	const row = await getCoreDb(env.DB)
		.select({ build: sdeState.buildNumber })
		.from(sdeState)
		.where(eq(sdeState.id, 1))
		.get();
	return row?.build ?? null;
}

/**
 * Cron step 4: during minutes 0–9 of every hour, conditional GET of the SDE `latest.jsonl`; a build
 * newer than `sde_state` (or no state) starts `SdeSyncWorkflow` instance `sde-<build>`. When that
 * build's latest cron run failed (also one whose instance errored, was terminated or vanished without
 * recording it: `settleRunningRuns`), starts `sde-<build>-retry-<n>` instead, up to `SDE_MAX_TRIES` runs.
 * The ETag is stored only once the build is imported (or given up on), so a pending import keeps
 * being checked every hour. Returns the log line fragment.
 */
export async function checkSdeUpdate(env: Env, scheduledTime: number, now: number): Promise<string> {
	if (new Date(scheduledTime).getUTCMinutes() > SDE_CHECK_MAX_MINUTE) return 'skipped (checked hourly)';
	await settleRunningRuns(env, 'sde', env.SDE_SYNC, now);
	const cached = await getHttpCache(env, SDE_LATEST_URL);
	const latest = await fetchSdeLatest(httpFetch, userAgent(env), { etag: cached?.etag ?? null });
	if (latest.notModified || latest.data === null) {
		await touchHttpCache(env, SDE_LATEST_URL, latest.expiresAt, now);
		return 'latest.jsonl not modified';
	}
	const build = latest.data.buildNumber;
	const imported = await importedSdeBuild(env);
	if (imported !== null && build <= imported) {
		await saveHttpCache(env, SDE_LATEST_URL, { etag: latest.etag, expiresAt: latest.expiresAt }, now);
		return `build ${build} already imported`;
	}
	const first = `sde-${build}`;
	const runs = await getCoreDb(env.DB)
		.select({ runId: jobRuns.runId, status: jobRuns.status })
		.from(jobRuns)
		.where(or(eq(jobRuns.runId, first), like(jobRuns.runId, `${first}-retry-%`)))
		.orderBy(desc(jobRuns.startedAt))
		.all();
	const last = runs[0];
	if (last && last.status !== 'failed') return `build ${build} sync ${last.runId} ${last.status}`;
	if (runs.length >= SDE_MAX_TRIES) {
		await saveHttpCache(env, SDE_LATEST_URL, { etag: latest.etag, expiresAt: latest.expiresAt }, now);
		return `build ${build} failed ${runs.length} times, giving up`;
	}
	const instance = await createWorkflowInstance(
		env.SDE_SYNC,
		last ? `${first}-retry-${runs.length}` : first,
		{
			build
		}
	);
	return instance.created
		? `build ${build} is new (imported ${imported ?? 'none'}), started ${instance.id}`
		: `build ${build} sync ${instance.id} already exists`;
}
