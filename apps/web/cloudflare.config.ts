import { bindings, defineConfig } from 'cf/config';

/*
 * Production values to fill before deploying are marked FILL (runbook: docs/deploy.md).
 * Gate: `CHECK_PROD_IDS=1 npx vitest run --project scripts` fails while any FILL is left.
 *
 * Two deployments of this Worker:
 * - Production (`npx cf deploy`): https://reactions.coalition.space.
 * - Preview (`npx cf previews deploy --preview-name preview`): the `isPreview` branch below,
 *   https://preview.reactions.coalition.space (Cloudflare Worker Previews: <name>.<custom domain>).
 *
 * Modes: `production` (`vite build`, deploys and previews), `development` (`vite dev`), and two local ones
 * whose `UPDATER` binding points elsewhere, so they never reach the updater of another state: `e2e`
 * (scripts/e2e-server.ts) and `seeded` (scripts/dev-seeded.ts).
 *
 * Secrets: only declared here, their values are never in this file (each deploy keeps the Worker's
 * secrets). Set each once with `npx cf workers secrets update <NAME> --worker reactions-web`, and for the
 * preview on the existing Preview (docs/deploy.md). Local runs read them from apps/web/.dev.vars (see
 * .dev.vars.example).
 */

/** The modes of local runs: `vite dev` and the two scripts below. */
const LOCAL_MODES = ['development', 'e2e', 'seeded'];

/** The updater Worker the `UPDATER` binding calls, by mode. */
const UPDATER: Record<string, string> = {
	e2e: 'reactions-updater-e2e',
	seeded: 'reactions-updater-seeded'
};

/** Production EVE SSO application, the one of `apps/updater` too. */
const PRODUCTION_SSO_CLIENT_ID = '0a2e8260fb044242a66d4de9fb9a733b';
/** The preview's EVE SSO application: its structure-market tokens are refreshed with it. */
const PREVIEW_SSO_CLIENT_ID = '3c4e31a220d64928adbc1c9b420049bf';

export default defineConfig(({ isPreview, mode }) => {
	const site = isPreview ? 'https://preview.reactions.coalition.space' : 'https://reactions.coalition.space';
	/** A local run (`vite dev`, the e2e server, `dev:seeded`); any other mode gets the deployed settings. */
	const local = !isPreview && LOCAL_MODES.includes(mode ?? '');
	/**
	 * A var of the deployed Worker. Local runs read it from `.dev.vars` like a secret instead: a local
	 * value never comes from here, and a `.dev.vars` value cannot override a var.
	 */
	const deployedVar = <T extends string>(value: T) => (local ? bindings.secret() : bindings.text(value));
	return {
		// FILL (optional): only needed when your Cloudflare login can see more than one account.
		// accountId: '<Cloudflare account id>',
		worker: {
			name: 'reactions-web',
			compatibilityDate: '2026-10-06',
			compatibilityFlags: ['nodejs_compat'],
			// Logs (with invocation logs), traces and real-time Issues in the Cloudflare dashboard; previews too.
			observability: {
				enabled: true,
				logs: { enabled: true, invocationLogs: true },
				traces: { enabled: true },
				issues: { enabled: true }
			},
			// Production on the custom domain; Previews on <preview name>.reactions.coalition.space. No
			// workers.dev URL for either: the preview's SSO callback is on the custom domain, so it has a
			// single address.
			domains: [{ hostname: 'reactions.coalition.space', production: true, previews: true }],
			workersDev: false,
			previewUrls: false,
			env: {
				// Logins happen with this application; its callback is EVE_SSO_CALLBACK_URL.
				EVE_SSO_CLIENT_ID: deployedVar(isPreview ? PREVIEW_SSO_CLIENT_ID : PRODUCTION_SSO_CLIENT_ID),
				// The other application, for tokens issued there (secret EVE_SSO_EXTRA_CLIENT_SECRET). Each
				// character remembers which application issued its token.
				EVE_SSO_EXTRA_CLIENT_ID: deployedVar(isPreview ? PRODUCTION_SSO_CLIENT_ID : PREVIEW_SSO_CLIENT_ID),
				// Must equal the SSO application's callback URL.
				EVE_SSO_CALLBACK_URL: deployedVar(`${site}/auth/callback`),
				// Comma-separated character ids allowed on /admin, e.g. "12345678,87654321".
				ADMIN_CHARACTER_IDS: deployedVar('95339706'),
				// User-Agent of outgoing requests (ESI, SSO): this tool's public URL or source repository.
				USER_AGENT_URL: deployedVar(isPreview ? `${site}/` : site),
				// Contact for CCP and API operators, e.g. "mail:you@example.com; eve:Character Name; discord:name".
				USER_AGENT_CONTACT: deployedVar('mail:eve@zmiguel.me; eve:Oxed G; discord:oxedpixel'),
				// "production" or "preview" (a preview answers with X-Robots-Tag: noindex).
				DEPLOY_ENV: bindings.text(isPreview ? 'preview' : 'production'),
				// The secret of this deployment's EVE_SSO_CLIENT_ID application (production: the production
				// app; preview: the preview app). Empty locally to use /auth/dev-login only.
				EVE_SSO_CLIENT_SECRET: bindings.secret(),
				// The secret of the EVE_SSO_EXTRA_CLIENT_ID application.
				EVE_SSO_EXTRA_CLIENT_SECRET: bindings.secret(),
				// Base64 of at least 32 random bytes (login state cookie HMAC key).
				SESSION_SECRET: bindings.secret(),
				// Base64 of exactly 32 random bytes; the SAME value as the updater.
				// Generate: node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
				TOKEN_ENCRYPTION_KEY: bindings.secret(),
				// "1" enables /auth/dev-login: local runs only, never declared on a deployed Worker.
				DEV_LOGIN: local && bindings.secret(),
				// Previews read the SAME live data as production (same D1 and KV): only the production updater
				// writes them (cron and Workflows run only in production, and a Preview's service binding calls
				// the production updater). Never point these at seeded or test data.
				// FILL: id from `npx wrangler d1 create reactions-core` (the same id in apps/updater).
				DB: bindings.d1({ name: 'reactions-core', id: '9b37ba96-b07f-43e8-9405-a7c9db91a0b0' }),
				// FILL: id from `npx wrangler d1 create reactions-history` (the same id in apps/updater).
				HISTORY_DB: bindings.d1({ name: 'reactions-history', id: 'a33f0d8e-e1b8-4995-896b-a7464ab03401' }),
				// FILL: id from `npx wrangler kv namespace create reactions-cache` (the same id in apps/updater).
				CACHE: bindings.kv({ id: '049b3f69762145c1b7847cf0d341fc7b' }),
				UPDATER: bindings.worker({
					worker: UPDATER[mode ?? ''] ?? 'reactions-updater',
					exportName: 'UpdaterRpc'
				}),
				// Previews have their own rate-limit counters, so preview traffic never uses up production's.
				API_RATE_LIMITER: bindings.rateLimit({
					namespace: isPreview ? '3101' : '3001',
					simple: { limit: 120, period: 60 }
				}),
				ACCOUNT_RATE_LIMITER: bindings.rateLimit({
					namespace: isPreview ? '3102' : '3002',
					simple: { limit: isPreview ? 10 : 30, period: 60 }
				})
			}
		}
	};
});
