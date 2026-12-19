/**
 * `npm run dev:seeded`: the web dev server (`vite dev`) against the seeded state of `npm run seed:local`
 * (`.wrangler/seeded`) instead of the developer's real data in `.wrangler/state`. Extra arguments go to
 * `vite dev` (e.g. `npm run dev:seeded -- --port 5180`).
 *
 * It runs in the `seeded` mode of `apps/web/cloudflare.config.ts`, whose `UPDATER` binding points at
 * `reactions-updater-seeded`, so account and admin actions never reach the developer's own updater
 * (`reactions-updater`, working on `.wrangler/state`). To run an updater on the seeded state too:
 * `npx wrangler dev --name reactions-updater-seeded --test-scheduled --port 8792 --persist-to ../../.wrangler/seeded`
 * from `apps/updater`.
 */
import { spawn } from 'node:child_process';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PERSIST_TO } from './seed-local.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WEB = join(ROOT, 'apps/web');

/** `CLOUDFLARE_PERSIST` for `apps/web/vite.config.ts`: the seeded state, relative to the web app. */
export const SEEDED_PERSIST = relative(WEB, PERSIST_TO).replaceAll('\\', '/');
/** The mode of `apps/web/cloudflare.config.ts` that binds `UPDATER` to the seeded updater. */
export const SEEDED_MODE = 'seeded';

if (import.meta.main) {
	const child = spawn(
		['npm', 'run', 'dev', '--', '--mode', SEEDED_MODE, ...process.argv.slice(2)].join(' '),
		{
			cwd: WEB,
			stdio: 'inherit',
			shell: true,
			env: { ...process.env, CLOUDFLARE_PERSIST: SEEDED_PERSIST }
		}
	);
	child.on('exit', (code) => process.exit(code ?? 0));
}
