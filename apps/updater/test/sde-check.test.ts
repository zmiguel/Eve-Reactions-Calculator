import { env } from 'cloudflare:workers';
import { SDE_LATEST_URL } from '@reactions/eve';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkSdeUpdate } from '../src/cron/sde-check.ts';
import { failJobRun, startJobRun } from '../src/jobs.ts';
import {
	completedInstanceCount,
	installFetch,
	mockedSdeWorkflow,
	notModified,
	resetState,
	sdeLatest
} from './helpers.ts';

const T0 = Date.UTC(2026, 9, 6, 13, 0);
const HOUR = 3_600_000;

async function cachedEtag(): Promise<string | null> {
	const row = await env.DB.prepare('SELECT etag FROM http_cache WHERE url = ?')
		.bind(SDE_LATEST_URL)
		.first<{ etag: string | null }>();
	return row?.etag ?? null;
}

async function setImportedBuild(build: number) {
	await env.DB.prepare(`INSERT INTO sde_state VALUES (1, ?, '2026-01-01', 1, '{}', '[]')`).bind(build).run();
}

describe('checkSdeUpdate', () => {
	beforeEach(resetState);
	afterEach(() => vi.unstubAllGlobals());

	it('only checks during minutes 0–9 of the hour', async () => {
		const calls = installFetch(() => sdeLatest(5000));

		const line = await checkSdeUpdate(env, T0 + 10 * 60_000, T0);

		expect(line).toContain('skipped');
		expect(calls).toHaveLength(0);
	});

	it('starts sde-<build> when the published build is newer than sde_state', async () => {
		await setImportedBuild(4000);
		await using introspector = await mockedSdeWorkflow();
		const calls = installFetch(() => sdeLatest(5001, { ETag: '"b5001"' }));

		const line = await checkSdeUpdate(env, T0 + 9 * 60_000, T0);

		expect(calls.map((c) => c.url)).toEqual([SDE_LATEST_URL]);
		expect(line).toContain('started sde-5001');
		expect(await completedInstanceCount(introspector)).toBe(1);
		expect((await env.SDE_SYNC.get('sde-5001')).id).toBe('sde-5001');
		// Not stored until the build is imported: the next hourly check sees the build again.
		expect(await cachedEtag()).toBeNull();
	});

	it('starts a sync when no SDE was imported yet', async () => {
		await using introspector = await mockedSdeWorkflow();
		installFetch(() => sdeLatest(5002));

		const line = await checkSdeUpdate(env, T0, T0);

		expect(line).toContain('started sde-5002');
		expect(await completedInstanceCount(introspector)).toBe(1);
	});

	it('does nothing for an already imported build or a 304', async () => {
		await setImportedBuild(5003);
		await using introspector = await mockedSdeWorkflow();
		let answer = sdeLatest(5003, { ETag: '"b5003"' });
		const calls = installFetch(() => answer);

		expect(await checkSdeUpdate(env, T0, T0)).toContain('already imported');
		answer = notModified({ ETag: '"b5003"' });
		expect(await checkSdeUpdate(env, T0 + 3_600_000, T0 + 3_600_000)).toContain('not modified');

		expect(calls[1]!.headers.get('If-None-Match')).toBe('"b5003"');
		expect(await completedInstanceCount(introspector)).toBe(0);
	});

	it('waits for a running sync of the build and retries one whose instance errored', async () => {
		installFetch(() => sdeLatest(5004));
		const states: Record<string, string> = { 'sde-5004': 'running' };
		const created: string[] = [];
		// A stand-in `SDE_SYNC` binding (the prototype keeps every other binding of the real env).
		const testEnv = Object.create(env, {
			SDE_SYNC: {
				value: {
					get: async (id: string) => ({ status: async () => ({ status: states[id] }) }),
					create: async ({ id }: { id: string }) => {
						created.push(id);
					}
				}
			}
		}) as Env;
		await startJobRun(env, 'sde-5004', 'sde', T0 - 5 * 60_000);

		expect(await checkSdeUpdate(testEnv, T0, T0)).toBe('build 5004 sync sde-5004 running');
		// The instance errored without recording it: the next check fails the row and retries.
		states['sde-5004'] = 'errored';
		expect(await checkSdeUpdate(testEnv, T0 + HOUR, T0 + HOUR)).toContain('started sde-5004-retry-1');
		expect(created).toEqual(['sde-5004-retry-1']);
	});

	it('retries a failed import as sde-<build>-retry-<n>, up to 3 runs, then stores the ETag', async () => {
		await using introspector = await mockedSdeWorkflow();
		const calls = installFetch(() => sdeLatest(5005, { ETag: '"b5005"' }));
		await failJobRun(env, 'sde-5005', 'sde', 1, new Error('zip broken'));

		expect(await checkSdeUpdate(env, T0, T0)).toContain('started sde-5005-retry-1');
		await failJobRun(env, 'sde-5005-retry-1', 'sde', 2, new Error('zip broken'));
		expect(await checkSdeUpdate(env, T0 + HOUR, T0 + HOUR)).toContain('started sde-5005-retry-2');
		expect(await completedInstanceCount(introspector)).toBe(2);
		expect(await cachedEtag()).toBeNull();
		await failJobRun(env, 'sde-5005-retry-2', 'sde', 3, new Error('zip broken'));

		expect(await checkSdeUpdate(env, T0 + 2 * HOUR, T0 + 2 * HOUR)).toBe(
			'build 5005 failed 3 times, giving up'
		);
		expect(await cachedEtag()).toBe('"b5005"');
		expect(calls.map((c) => c.headers.get('If-None-Match'))).toEqual([null, null, null]);
		expect(await completedInstanceCount(introspector)).toBe(2);
	});
});
