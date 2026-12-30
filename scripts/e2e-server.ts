/**
 * End-to-end server: a fresh local state in `.wrangler/e2e` (never the dev state in `.wrangler/state`),
 * the seed, a production build of the web app and `vite preview` of the built worker (in workerd) with
 * test-only secrets. Usage: `npm run e2e:server` (Playwright starts it through `webServer`).
 *
 * It builds in the `e2e` mode of `apps/web/cloudflare.config.ts`: the `UPDATER` binding points at
 * `reactions-updater-e2e`, so admin actions never reach a developer's local updater (which runs as
 * `reactions-updater` against the dev state), and the secrets come from the generated
 * `apps/web/.dev.vars.e2e`, never from a developer's `.dev.vars`.
 */
import { execSync, spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	DEV_TOKEN_ENCRYPTION_KEY,
	SEED_FACILITIES,
	SEED_INVENTORY,
	SEED_TRACKING,
	seedLocal,
	seedSource
} from './seed-local.ts';

/** Titanium Carbide Reaction Formula and its product in the SDE fixture. */
const TITANIUM_CARBIDE_FORMULA = 46204;
const TITANIUM_CARBIDE = 16671;
/** Running Titanium Carbide jobs the e2e state adds to the seed's three finished ones. */
export const E2E_RUNNING_JOBS = 25;

/**
 * Running reaction jobs of the seed pilot, e2e only: with the seeded finished jobs they fill more than one
 * page of the Jobs table, so its pager and status filter have something to work on. They have no ledger
 * result yet, as right after a sync. Not in the shared seed, whose ledger and tests cover the finished jobs.
 */
export function e2eRunningJobsSql(now: number): string[] {
	const source = seedSource('character', SEED_INVENTORY.characterId);
	const facility = SEED_FACILITIES.refinery.facilityId;
	return Array.from({ length: E2E_RUNNING_JOBS }, (_, i) => {
		const start = now - 3_600_000;
		const end = now + (i + 1) * 3_600_000;
		return `INSERT INTO tracked_jobs (user_id, job_id, source_id, installer_id, activity_id, blueprint_id, blueprint_type_id, product_type_id, runs, status, cost, facility_id, output_location_id, start_date, end_date) VALUES ('${SEED_INVENTORY.userId}', ${610000101 + i}, ${source}, ${SEED_INVENTORY.characterId}, 9, ${1060000000201 + i}, ${TITANIUM_CARBIDE_FORMULA}, ${TITANIUM_CARBIDE}, ${SEED_TRACKING.runs}, 'active', 3150000, ${facility}, ${facility}, ${start}, ${end});`;
	});
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WEB = join(ROOT, 'apps/web');
export const E2E_PERSIST_TO = join(ROOT, '.wrangler/e2e');
export const E2E_PORT = 8790;
/** The mode of `apps/web/cloudflare.config.ts` that binds `UPDATER` to `reactions-updater-e2e`. */
export const E2E_MODE = 'e2e';
/** Generated vars of the e2e build, relative to `apps/web` (gitignored); `vite preview` reads them in `E2E_MODE`. */
export const E2E_DEV_VARS = `.dev.vars.${E2E_MODE}`;

/** The secrets and vars of the e2e server: the seed's token key, dev login, and Seed Pilot (90000001) as the only admin. */
export const E2E_VARS: Record<string, string> = {
	DEV_LOGIN: '1',
	ADMIN_CHARACTER_IDS: '90000001',
	TOKEN_ENCRYPTION_KEY: DEV_TOKEN_ENCRYPTION_KEY,
	// base64 of 32 ASCII bytes (the format `hmacKey` requires); used only by the e2e server.
	SESSION_SECRET: btoa('e2e-session-secret-32-bytes-long'),
	EVE_SSO_CLIENT_ID: 'e2e',
	EVE_SSO_CLIENT_SECRET: 'e2e',
	EVE_SSO_CALLBACK_URL: `http://localhost:${E2E_PORT}/auth/callback`
};

/** `E2E_VARS` in the `.dev.vars` format. */
export function e2eDevVars(): string {
	return Object.entries(E2E_VARS)
		.map(([key, value]) => `${key}=${value}\n`)
		.join('');
}

/** `vite preview` arguments serving the e2e build on `E2E_PORT`. */
export const VITE_PREVIEW_ARGS = ['preview', '--port', String(E2E_PORT), '--strictPort'];

if (import.meta.main) {
	rmSync(E2E_PERSIST_TO, { recursive: true, force: true });
	await seedLocal(E2E_PERSIST_TO, e2eRunningJobsSql(Date.now()));
	writeFileSync(join(WEB, E2E_DEV_VARS), e2eDevVars());
	execSync(`npm run build -w apps/web -- --mode ${E2E_MODE}`, { cwd: ROOT, stdio: 'inherit' });
	const vite = join(ROOT, 'node_modules/vite/bin/vite.js');
	const server = spawn(process.execPath, [vite, ...VITE_PREVIEW_ARGS], {
		cwd: WEB,
		stdio: 'inherit',
		env: { ...process.env, CLOUDFLARE_PERSIST: E2E_PERSIST_TO }
	});
	const stop = () => server.kill();
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);
	server.on('exit', (code) => process.exit(code ?? 0));
}
