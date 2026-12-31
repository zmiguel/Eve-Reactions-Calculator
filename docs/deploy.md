# Deployment runbook (Cloudflare)

Deploy in two stages, in this order:

1. **Preview (PLAN B13), steps 0 to 11**: deploy everything and run v3 as a Worker Preview at `https://preview-reactions-web.zmiguel.workers.dev` on live data, while the v2 site keeps serving `reactions.coalition.space`.
2. **Production (PLAN B14), steps 12 to 14**: after you accept the preview, move `reactions.coalition.space` from v2 to v3.

**Status: both stages were done on 2026-10-08.** The configs in the repo are the state after the cutover. Production is on `https://reactions.coalition.space`, the preview is on `https://preview.reactions.coalition.space`, and nothing is on `workers.dev`. Steps 0 to 11 describe the first setup as it was run, with the preview on `workers.dev` because v2 still had the domain. For routine work see [Routine operations](#routine-operations).

**`apps/web/cloudflare.config.ts` configures the web Worker, and the Cloudflare CLI (`cf`) deploys it.** Steps 0 to 12 were run with Wrangler and the former `apps/web/wrangler.jsonc`. The top level of that file is now the default branch of `cloudflare.config.ts`, and its `previews` block is now the `isPreview` branch. The updater still uses Wrangler and `apps/updater/wrangler.jsonc`. `cf` has its own login. Run `npx cf auth login` from `apps/web` before the first web deploy.

Values you must fill in are written as `<FILL: description>`. Commands use bash syntax. On Windows, run them in Git Bash or WSL, or see the PowerShell notes where given.

## What gets deployed

| Piece           | Name                                                                                                                                                                                                                                        | Defined in                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Updater worker  | `reactions-updater` (cron `*/10 * * * *`), production only                                                                                                                                                                                  | `apps/updater/wrangler.jsonc`           |
| Web worker      | `reactions-web`. Production is on `reactions.coalition.space`. The Preview `preview` is on `https://preview.reactions.coalition.space`. Before the cutover it was on `https://preview-reactions-web.zmiguel.workers.dev`                    | `apps/web/cloudflare.config.ts`         |
| D1 databases    | `reactions-core` (`DB`), `reactions-history` (`HISTORY_DB`)                                                                                                                                                                                 | both configs, including the web preview |
| KV namespace    | `reactions-cache` (`CACHE`)                                                                                                                                                                                                                 | both configs, including the web preview |
| R2 bucket       | `reactions-archive` (`ARCHIVE`)                                                                                                                                                                                                             | updater config                          |
| Workflows       | `reactions-price-refresh`, `reactions-daily`, `reactions-sde-sync`, `reactions-history-backfill`, `reactions-inventory-sync`, `reactions-tracking-sync`                                                                                     | updater config (created by deploy)      |
| Service binding | web `UPDATER` to `reactions-updater`, entrypoint `UpdaterRpc`. Production and preview both call the production updater                                                                                                                      | web config                              |
| Rate limiters   | `API_RATE_LIMITER` allows 120 requests per 60 s per IP. `ACCOUNT_RATE_LIMITER` allows 30 requests per 60 s per account in production and 10 in the preview. The namespaces are `3001`/`3002` in production and `3101`/`3102` in the preview | web config (created by deploy)          |

**How the preview works.** It is a Cloudflare [Worker Preview](https://developers.cloudflare.com/workers/previews/) of `reactions-web`. It is the same Worker with the settings of the `isPreview` branch in `apps/web/cloudflare.config.ts`. `npx cf previews deploy` builds with that branch.

Since the cutover the preview is on `https://preview.reactions.coalition.space`:

- The web domain `reactions.coalition.space` has `previews: true`, so Previews answer on `<preview name>.reactions.coalition.space`. Cloudflare manages the wildcard DNS record and certificate.
- `previewUrls: false` keeps Previews off `workers.dev`.

Before the cutover the preview was on `https://preview-reactions-web.zmiguel.workers.dev`, because **a route on `reactions.coalition.space` cannot be deployed while another Worker has the domain**. Deploying one moves the domain to `reactions-web`, even with `"enabled": false` and `"previews_enabled": true`. On 2026-10-08 this served the empty v3 site on `reactions.coalition.space` for about three minutes, until the domain was reattached to `eve-reactions`. The config gate checks the route against `CUTOVER_DONE`.

Cron triggers and Workflows only run in production, and a Preview's service binding always calls the production updater. The updater therefore has no preview. It is deployed to production from the start and fills the production D1/KV with live data.

The preview reads the same databases and KV (the same ids in the `isPreview` branch). What you check on the preview is exactly the data production will serve, and the cutover moves no data.

The preview differs from production in:

- its vars, which are its own EVE SSO application and callback, and `DEPLOY_ENV=preview`, which adds `X-Robots-Tag: noindex, nofollow` on custom domains
- its secrets
- its rate-limit counters

Logins on the preview create real accounts in the production database.

**Never use test data.** Only migrations (schema plus the six NPC hubs) and the live jobs of step 9 write to the remote resources. `npm run seed:local`, `npm run e2e:server` and `npm run test:e2e` only touch local state (`--local`/`--persist-to`). Never point them, or any other command with seed data, at remote resources. Never set `DEV_LOGIN` in either config. Step 10 checks that no seed rows exist.

v3 replaces these v2 workers (from `EVE-Reactions-Calculator/wrangler.jsonc` and `EVE-Reactions-Calculator/update/wrangler.jsonc`):

| Worker                  | Role            | Trigger                                   |
| ----------------------- | --------------- | ----------------------------------------- |
| `eve-reactions`         | v2 site         | custom domain `reactions.coalition.space` |
| `eve-reactions-updater` | v2 data updater | cron `*/30 * * * *`                       |

v3 does not read or migrate any v2 data (D1 `eve-reactions` and its KV namespaces). Price history in v3 starts from ESI history and the market history import. The web app converts the settings cookies of v2 visitors on their first page visit to v3 (see `docs/architecture.md`, "Settings model").

## 0. Prerequisites

1. A Cloudflare account with the zone `coalition.space`, which the v2 site already uses.
2. The Workers Paid plan. The updater sets `limits.cpu_ms: 300000`, which the free plan does not allow.
3. Node.js 26+ and the repository checked out. Then run:

   ```bash
   npm ci
   ```

   Worker Previews need wrangler 4.135 or later. The repository uses 4.177.

4. Log in with wrangler and check the account:

   ```bash
   npx wrangler login
   npx wrangler whoami
   ```

   If `whoami` lists several accounts, set `CLOUDFLARE_ACCOUNT_ID=<FILL: account id>` in your shell for every command below, or set `account_id` in both configs.

5. An EVE Online account to create the developer application, and the character id(s) that should become admins: `<FILL: admin character ids>`. The id is the number in `https://evewho.com/character/<id>` or zKillboard URLs.

6. Verify the code before deploying anything:

   ```bash
   npm run lint
   npm run check
   npm test
   npm run build -w apps/web
   ```

## 1. Create the storage resources

Run these from the repo root. If wrangler asks whether it should add the new resource to your config file, answer **No**. Both config files already contain the bindings, and you only paste the ids.

```bash
npx wrangler d1 create reactions-core
npx wrangler d1 create reactions-history
npx wrangler kv namespace create reactions-cache
npx wrangler r2 bucket create reactions-archive
```

Failed runs can leave inventory sync staging objects in the bucket. Add the lifecycle rule that deletes them after 1 day: `npx wrangler r2 bucket lifecycle add reactions-archive inventory-staging inventory-staging/ --expire-days 1`.

Optionally, add `--location weur` (or another hint) to `d1 create` to place the primary database near you.

Note the printed ids:

- `reactions-core` database id: `<FILL: core database_id>`
- `reactions-history` database id: `<FILL: history database_id>`
- `reactions-cache` KV id: `<FILL: KV namespace id>`

## 2. Write the ids into the config files

Replace the placeholder ids everywhere they occur:

- `apps/updater/wrangler.jsonc` (top level)
- `apps/web/cloudflare.config.ts`. Production and the preview share these ids, because the preview uses the same live data.

| Placeholder                                                                | Replace with                  |
| -------------------------------------------------------------------------- | ----------------------------- |
| `00000000-0000-0000-0000-000000000001` (`DB`, `reactions-core`)            | `<FILL: core database_id>`    |
| `00000000-0000-0000-0000-000000000002` (`HISTORY_DB`, `reactions-history`) | `<FILL: history database_id>` |
| `00000000000000000000000000000003` (`CACHE`)                               | `<FILL: KV namespace id>`     |

The R2 bucket needs no id. The config refers to it by name (`reactions-archive`, updater only). Check the ids:

```bash
git grep -n "00000000" -- apps/web/cloudflare.config.ts apps/updater/wrangler.jsonc
npx vitest run --project scripts
```

The `git grep` must print nothing. The vitest run checks, among other things, that every occurrence has the same id. The full gate (`CHECK_PROD_IDS=1`) follows in step 8, once the vars are set. Commit these ids. They are not secrets.

## 3. Apply the migrations to the remote databases

Run these in `apps/updater`, because its config points at the migration folders:

```bash
cd apps/updater
npx wrangler d1 migrations apply reactions-core --remote
npx wrangler d1 migrations apply reactions-history --remote
cd ../..
```

Confirm the prompts. The migrations contain schema only, plus the six NPC hubs in `0001`, and no test data. These are the expected migrations:

- `reactions-core`: `0000_secret_outlaw_kid`, `0001_seed_market_hubs` (the six NPC hubs), `0002_session_character`, `0003_market_stats_volume_7d`, `0004_job_run_progress`, `0005_character_sso_client`, `0006_character_affiliation`, `0007_inventory`, `0008_inventory_expires`, `0009_inventory_source_readers`, `0010_tracking`, `0011_tracking_manufacturing`, `0012_fuel_blocks`, `0013_manufacturing_materials`, `0014_characters_user_id`, `0015_source_indexes`, `0016_planner_plans`
- `reactions-history`: `0000_red_tomorrow_man`

Check:

```bash
cd apps/updater
npx wrangler d1 migrations list reactions-core --remote
npx wrangler d1 migrations list reactions-history --remote
cd ../..
```

Both must report no pending migrations.

## 4. EVE developer application

Login and the structure-market feature need EVE SSO applications. Production has one and the preview has one, each with its own callback. Every deployment logs in with its own application (`EVE_SSO_CLIENT_ID`). It also knows the other one (`EVE_SSO_EXTRA_CLIENT_ID` plus the secret `EVE_SSO_EXTRA_CLIENT_SECRET`). Each character stores the application that issued its refresh token (`characters.sso_client_id`), so the updater and both web deployments refresh tokens of either application. Create both applications with the steps below.

1. Open <https://developers.eveonline.com/applications> and create an application of type "Authentication & API Access".
2. Set the name and description to `<FILL: application name>`, for example "EVE Reactions Calculator".
3. Set the callback URL:
   - production application: `https://reactions.coalition.space/auth/callback`
   - preview application: `https://preview.reactions.coalition.space/auth/callback`. Before the cutover it was `https://preview-reactions-web.zmiguel.workers.dev/auth/callback`. When you change it, change the `EVE_SSO_CALLBACK_URL` of the `isPreview` branch in `apps/web/cloudflare.config.ts` too.
4. Add all sixteen scopes of `ALL_ESI_SCOPES` (`packages/eve/src/scopes.ts`):
   - `esi-assets.read_assets.v1`
   - `esi-assets.read_corporation_assets.v1`
   - `esi-characters.read_blueprints.v1`
   - `esi-contracts.read_character_contracts.v1`
   - `esi-contracts.read_corporation_contracts.v1`
   - `esi-corporations.read_blueprints.v1`
   - `esi-corporations.read_divisions.v1`
   - `esi-industry.read_character_jobs.v1`
   - `esi-industry.read_corporation_jobs.v1`
   - `esi-markets.read_character_orders.v1`
   - `esi-markets.read_corporation_orders.v1`
   - `esi-markets.structure_markets.v1`
   - `esi-search.search_structures.v1`
   - `esi-universe.read_structures.v1`
   - `esi-wallet.read_character_wallet.v1`
   - `esi-wallet.read_corporation_wallets.v1`

   The features use these scopes:
   - Login itself asks for none.
   - The structure feature uses three.
   - The "Personal assets" and "Corporation assets" features (inventory sync) use the asset, division and industry job scopes plus `esi-universe.read_structures.v1`.
   - "Profit tracking" and "Corporation profit tracking" use the wallet, contract, market order, industry job and blueprint scopes, plus divisions and structures. The blueprints give the material efficiency of manufacturing jobs. A corporation's blueprints need a reader with the Director role.

   EVE SSO rejects a scope the application does not list. Every scope must therefore be on both applications before you deploy a web version that offers the feature using it. For profit tracking these are:
   - `esi-wallet.read_corporation_wallets.v1`
   - `esi-contracts.read_character_contracts.v1`
   - `esi-contracts.read_corporation_contracts.v1`
   - `esi-markets.read_character_orders.v1`
   - `esi-markets.read_corporation_orders.v1`
   - `esi-characters.read_blueprints.v1`
   - `esi-corporations.read_blueprints.v1`

5. Save, then note `<FILL: EVE SSO client id>` and `<FILL: EVE SSO client secret>`.

## 5. Vars in the configs

Set the vars in the config files, because a deploy overwrites vars set in the dashboard. A `// FILL:` comment marks every value to fill: the database and KV ids, client id, admin ids, User-Agent URL and contact, and optionally `account_id`. Each file lists its secrets in a comment next to `vars`. Edit both files and commit them.

In `apps/web/cloudflare.config.ts`, set `worker.env` (production, and the preview through `isPreview`):

| Var                       | Production                                                                                     | Preview (`isPreview`)                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `EVE_SSO_CLIENT_ID`       | `<FILL: production application client id>`                                                     | `<FILL: preview application client id>`                          |
| `EVE_SSO_EXTRA_CLIENT_ID` | the preview application's client id                                                            | the production application's client id                           |
| `EVE_SSO_CALLBACK_URL`    | `https://reactions.coalition.space/auth/callback` (committed)                                  | `https://preview.reactions.coalition.space/auth/callback`        |
| `ADMIN_CHARACTER_IDS`     | `<FILL: admin character ids>`, comma-separated, for example `"12345678,87654321"`              | the same                                                         |
| `USER_AGENT_URL`          | `<FILL: public URL or source repository>`, for example `"https://reactions.coalition.space/"`  | the same, or the URL of the preview                              |
| `USER_AGENT_CONTACT`      | `<FILL: your contact>`, for example `"mail:you@example.com; eve:Character Name; discord:name"` | the same                                                         |
| `DEPLOY_ENV`              | `production` (committed)                                                                       | `preview` (committed). It adds `X-Robots-Tag: noindex, nofollow` |

Every outgoing request (ESI, EVE SSO, SDE, Hoboleaks, Fuzzwork, the history mirror) sends `User-Agent: EVE-Reactions-Calculator/<version> (+<USER_AGENT_URL>; <USER_AGENT_CONTACT>)`, following the [ESI best practices](https://developers.eveonline.com/docs/services/esi/best-practices/#user-agents). The version is each worker's `package.json` version. The workers leave out empty vars. Whoever deploys fills in their own contact, so CCP and the API operators reach the person running this instance.

There is no site URL var. Canonical, sitemap and OG URLs always use `https://reactions.coalition.space` (`SITE_URL` in `apps/web/src/lib/site.ts`), also on the preview.

In `apps/updater/wrangler.jsonc`, set `vars`:

| Var                       | Value                                                                                                                                                                                                                                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EVE_SSO_CLIENT_ID`       | `<FILL: EVE SSO client id>`, the same application as the web                                                                                                                                                                                                                                                         |
| `EVE_SSO_EXTRA_CLIENT_ID` | the preview application's client id                                                                                                                                                                                                                                                                                  |
| `USER_AGENT_URL`          | `<FILL>`, the same value as the web                                                                                                                                                                                                                                                                                  |
| `USER_AGENT_CONTACT`      | `<FILL>`, the same value as the web                                                                                                                                                                                                                                                                                  |
| `RYBBIT_SITE_ID`          | The Rybbit site id, which is the `data-site-id` of the tracking script in `apps/web/src/app.html` (`"1"`). Corporation and alliance changes update the account's Rybbit traits. When it is empty, the updater sends nothing. The local `.dev.vars` sets it empty so local accounts never reach the production Rybbit |

Never add `DEV_LOGIN` to any config. Both workers also have `observability` enabled, with logs (including invocation logs), traces and real-time Issues. There is nothing to fill there.

## 6. Generate the secrets

| Secret                        | Where                                | Format                                                                                                                                  |
| ----------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `EVE_SSO_CLIENT_SECRET`       | updater, web production, web preview | The secret of the deployment's own application. The updater and web production use the production app. The preview uses the preview app |
| `EVE_SSO_EXTRA_CLIENT_SECRET` | updater, web production, web preview | The secret of the other application. The updater and web production use the preview app. The preview uses the production app            |
| `SESSION_SECRET`              | web production, web preview          | Standard base64 of at least 32 bytes (HMAC key for the login state cookie)                                                              |
| `TOKEN_ENCRYPTION_KEY`        | updater, web production, web preview | base64 of exactly 32 bytes (AES-256-GCM key). Use **the same value everywhere**, because the token store is shared                      |
| `JANICE_API_KEY` (optional)   | updater                              | Janice API key, requested on Janice's Discord. Without it profit tracking splits contracts without Janice appraisals                    |

Generate `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY`. Run this twice, once for each value:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Store `TOKEN_ENCRYPTION_KEY` in your password manager. Losing or changing it makes every stored refresh token unreadable. Never use the dev key from `.dev.vars.example`, because it is public in the repository. The preview may use its own `SESSION_SECRET` or the production one.

## 7. Deploy the updater (production)

The web worker has a service binding to `reactions-updater`, so the updater must exist first.

```bash
cd apps/updater
npx wrangler deploy --dry-run
npx wrangler deploy
npx wrangler secret put EVE_SSO_CLIENT_SECRET         # production application
npx wrangler secret put EVE_SSO_EXTRA_CLIENT_SECRET   # preview application
npx wrangler secret put TOKEN_ENCRYPTION_KEY
cd ../..
```

`secret put` prompts for the value. The deploy registers the cron and the six workflows. The updater has no public URL (`workers_dev: false`, no fetch handler). From now on the cron runs every 10 minutes against the live sources:

- The first ticks fetch cost indices and adjusted prices. They may also start a price refresh before the SDE exists. That refresh stores nothing useful, and step 9 runs another one.
- At minutes 0 to 9 of the next hour, the cron starts the SDE import `sde-<build>` by itself.
- The daily job waits for the first SDE import (log `daily: skipped (no SDE imported yet)`). The cron then starts `daily-<today>` at the first tick after the import, once it is past 11:20 UTC.

Optionally, watch the logs with `npx wrangler tail reactions-updater`, or in the dashboard (Workers & Pages, `reactions-updater`, Observability).

## 8. Deploy the web Worker and its preview

1. Run the deploy gate. It checks these points in `apps/updater/wrangler.jsonc` and `apps/web/cloudflare.config.ts` (production and preview):
   - Every binding is present.
   - The ids are identical in both workers and the preview.
   - The client id and User-Agent vars are identical.
   - There is no `DEV_LOGIN`.
   - Logs, traces and Issues are on.
   - The preview has its callback, `DEPLOY_ENV` and own rate-limit namespaces.

   With `CHECK_PROD_IDS=1` it also checks that no placeholder id is left and that every FILL value is set (production and preview vars):

   ```bash
   CHECK_PROD_IDS=1 npx vitest run --project scripts
   ```

   In PowerShell, run `$env:CHECK_PROD_IDS = '1'; npx vitest run --project scripts; Remove-Item Env:CHECK_PROD_IDS`.

2. Build and deploy the production version once. It has no route and no `workers.dev` URL, so it serves no traffic yet. The deploy creates the Worker, turns on `workers.dev` Preview URLs and creates the rate limiters:

   ```bash
   cd apps/web
   npx cf deploy --dry-run
   npx cf deploy
   npx cf workers secrets update EVE_SSO_CLIENT_SECRET --worker reactions-web         # production application
   npx cf workers secrets update EVE_SSO_EXTRA_CLIENT_SECRET --worker reactions-web   # preview application
   npx cf workers secrets update SESSION_SECRET --worker reactions-web
   npx cf workers secrets update TOKEN_ENCRYPTION_KEY --worker reactions-web
   ```

   `cf deploy` builds the app itself (`vite build`, output in `apps/web/.cloudflare/output`) and stops before uploading when the build fails.

3. Set the preview's secrets in the Previews Base. Every new Preview receives them:

   ```bash
   npx wrangler preview base-config secret put EVE_SSO_CLIENT_SECRET --worker-name reactions-web         # preview application
   npx wrangler preview base-config secret put EVE_SSO_EXTRA_CLIENT_SECRET --worker-name reactions-web   # production application
   npx wrangler preview base-config secret put SESSION_SECRET --worker-name reactions-web
   npx wrangler preview base-config secret put TOKEN_ENCRYPTION_KEY --worker-name reactions-web
   ```

   `cf` has no Preview secret commands. These Wrangler commands need only the Worker name.

4. Deploy the preview (still in `apps/web`):

   ```bash
   npx cf previews deploy --preview-name preview
   cd ../..
   ```

   It prints the Preview URL and a unique deployment URL. The Preview URL is `https://preview.reactions.coalition.space`. Before the cutover it was `https://preview-reactions-web.zmiguel.workers.dev`. Base secrets set after a Preview exists do not reach it. Set them on the existing preview with `npx wrangler preview secret put <NAME> --name preview --worker-name reactions-web`.

Until the first data load finishes, pages show "Market data is not available yet" and the API answers 503.

## 9. First data load

Do these in order and wait for each to finish. There are two ways to start jobs:

- **Admin page** (recommended): log in with an admin character on the preview or on production, open `/admin` and use the buttons. They call the production updater. The preview is on `https://preview.reactions.coalition.space` now. Before the cutover it was on `https://preview-reactions-web.zmiguel.workers.dev`.
- **CLI**: run `npx wrangler workflows trigger ...` in `apps/updater`. Use bash quoting, because PowerShell and cmd alter the JSON quotes when calling `npx`.

### 9.1 SDE import

The cron starts it at the next full hour. To start it now, click SDE sync **Check for new build** (or **Re-import (force)**) on `/admin`. The other way is to look up the current build number in `https://developers.eveonline.com/static-data/tranquility/latest.jsonl` (`buildNumber`) and run:

```bash
cd apps/updater
npx wrangler workflows trigger reactions-sde-sync '{"build":<FILL: current SDE build>}' --id sde-<FILL: current SDE build>
```

The import is done when `/admin` shows the SDE build and the `sde` job is `ok`.

### 9.2 First full price refresh

Click Prices **Refresh now**, or run:

```bash
npx wrangler workflows trigger reactions-price-refresh
```

The refresh is done when the `prices` job is `ok` (or `partial` with Fuzzwork fallbacks). The cron keeps refreshing every 30 minutes from then on.

### 9.3 Daily job

The daily job fetches about 13 months of ESI market history for every hub region and computes market stats. When it is past 11:20 UTC there is nothing to do, because the cron starts `daily-<today>` at the first tick after the SDE import. Before 11:20 UTC, either wait or start it now. To start it, click Daily **Run for today**, or run:

```bash
npx wrangler workflows trigger reactions-daily '{"date":"<FILL: today UTC, YYYY-MM-DD>"}' --id daily-<FILL: today>-manual-1
```

This run is long, because it makes one ESI request per type and region. It is done when the `daily` job is `ok`, or `partial` when some types still failed after its retries. The retries can make the run end up to 22 minutes later.

### 9.4 Import market history

After the first daily run, click Market history import **Import now**. The import needs no CLI parameters, so `npx wrangler workflows trigger reactions-history-backfill` also works. It replaces regional history from 2025-02-01 with the market.coalition.space mirror and recomputes market stats. It is done when the `history` job is `ok`.

### Checking job status

- `/admin`: the Jobs table has one row per job.
  - The row shows the job's latest run (status, start, duration, detail with errors).
  - The row has the job's run button(s) and a **History** window with its 25 newest runs.
  - A running workflow shows its current step, a progress bar, its last activity and a "Possibly stuck" marker. The page then refreshes itself every 10 seconds.
- Logs: `npx wrangler tail reactions-updater` shows each trigger (`[rpc]`, `[scheduled]`), each run's start and end (`[job]`) and every workflow step (`[<run id>] step 3/14 …`). The dashboard keeps the same logs, the traces and the Issues.
- CLI, in `apps/updater`:

  ```bash
  npx wrangler workflows instances list reactions-sde-sync
  npx wrangler workflows instances list reactions-daily
  npx wrangler workflows instances list reactions-price-refresh
  npx wrangler workflows instances list reactions-history-backfill
  npx wrangler workflows instances describe reactions-daily <instance id>
  ```

  `describe` shows every step with retries and errors.

- `https://preview.reactions.coalition.space/api/v2/meta`: `sdeBuild`, `pricesUpdatedAt`, `costIndicesUpdatedAt`, `adjustedUpdatedAt`.

## 10. Check that no test data exists

The remote databases must contain only live data. Every count must be `0`:

```bash
cd apps/updater
npx wrangler d1 execute reactions-core --remote --command "SELECT (SELECT COUNT(*) FROM users WHERE user_id = 'seed-user') AS seed_users, (SELECT COUNT(*) FROM characters WHERE character_id IN (90000001, 90000002)) AS seed_characters, (SELECT COUNT(*) FROM market_hubs WHERE hub_id IN ('structure-1044752365771', 'structure-1042508032148')) AS seed_hubs, (SELECT COUNT(*) FROM job_runs WHERE detail_json LIKE '%\"seed\":true%') AS seed_jobs"
cd ../..
```

`market_hubs` must hold exactly the six NPC hubs plus the structures that real users added. If any count is not zero, find out how the rows got there before you go on. The seed scripts only write local state.

## 11. Check the preview

1. Install Playwright's browser once:

   ```bash
   cd apps/web
   npx playwright install chromium
   ```

2. Run the read-only smoke specs against the preview:

   ```bash
   BASE_URL=https://preview.reactions.coalition.space npx playwright test --grep "@smoke"
   ```

   In PowerShell, run `$env:BASE_URL = 'https://preview.reactions.coalition.space'; npx playwright test --grep "@smoke"`.

   They cover the home page, all three reactor listings, the legacy 301 table, API JSON/CSV, API v1 410, sitemap, robots, the footer and external links. The expected count of the listings comes from the same site's `/api/v2/reactions`. None of the specs logs in.

3. Check that `curl -sI https://preview.reactions.coalition.space/` shows an `x-robots-tag` with `noindex`. On Windows PowerShell use `curl.exe`.
4. Check these by hand:
   - Log in with EVE SSO.
   - Open `/admin` and `/admin/hubs`.
   - If you want to test structure markets, enable them for a character on `/account`.
   - Change a setting and reload.
5. Check the import of v2 settings. v2 cookies belong to `reactions.coalition.space` only, so the preview never receives real ones. To try the import, open the preview in a private window, run `document.cookie = "brokers=2.5; path=/"; document.cookie = "facility=medium; path=/"` in the browser console and reload. `/settings` then shows broker fee 2.5 % and Athanor, and the two cookies are gone.
6. In the Cloudflare dashboard, open Workers & Pages, both workers, Observability. Check that logs and traces arrive. Issues lists errors, and you should see none.
7. Optionally, run `BASE_URL=https://preview.reactions.coalition.space npm run lhci` from the repo root. Lighthouse marks the `noindex` header as an SEO failure on the preview, so check SEO on production.

The preview stays available after the cutover, on `https://preview.reactions.coalition.space` only, because the cutover sets `"preview_urls": false`. It keeps its own SSO application, and the callback of that application changes to the new address.

## 12. Production cutover (B14)

The cutover was done on 2026-10-08 (about 15:11 UTC) as follows:

1. The production SSO application already has the production callback, so there is nothing to change.
2. Make these changes in one commit:
   - In `apps/web/wrangler.jsonc`, add the route, set `"preview_urls": false` and change the preview callback to the custom domain.
   - In `scripts/test/wrangler-config.test.ts`, set `CUTOVER_DONE = true`.

   `apps/web/wrangler.jsonc` then contains:

   ```jsonc
   "preview_urls": false,
   "routes": [{ "pattern": "reactions.coalition.space", "custom_domain": true, "previews_enabled": true }],
   // previews.vars:
   "EVE_SSO_CALLBACK_URL": "https://preview.reactions.coalition.space/auth/callback",
   ```

   Check:

   ```bash
   CHECK_PROD_IDS=1 npx vitest run --project scripts
   ```

3. Deploy production. A custom domain belongs to one Worker, so the deploy itself moves the domain from `eve-reactions` to `reactions-web`. There is no separate removal step and no gap between two manual steps. Run:

   ```bash
   npm run build -w apps/web
   cd apps/web
   npx wrangler deploy        # prints "reactions.coalition.space (custom domain) [previews: enabled]"
   npx wrangler preview --name preview
   cd ../..
   ```

   The preview answers on `https://preview.reactions.coalition.space` within seconds to minutes. In that time Cloudflare provisions the wildcard DNS record and certificate.

4. In the EVE developer portal, set the preview application's callback to `https://preview.reactions.coalition.space/auth/callback`. Until then login on the preview fails.
5. Open `https://reactions.coalition.space` and log in once to confirm SSO. Check that `curl -sI https://reactions.coalition.space/` has **no** `x-robots-tag` and that `curl -sI https://preview.reactions.coalition.space/` has `noindex, nofollow`.

## 13. Disable the old updater cron

In the Cloudflare dashboard, open Workers & Pages, `eve-reactions-updater`, Settings, Trigger events (Cron Triggers). Delete `*/30 * * * *`.

Keep both v2 workers deployed but unrouted for 14 days, so that you can roll back.

## 14. Post-deploy checks

1. Read the metadata:

   ```bash
   curl -s https://reactions.coalition.space/api/v2/meta
   ```

   Check the answer:
   - `sdeBuild` equals the current SDE build.
   - `pricesUpdatedAt` is less than 35 minutes old.
   - `costIndicesUpdatedAt` and `adjustedUpdatedAt` are set.
   - `hubs` lists the six NPC hubs.

2. Run the smoke specs against production (read-only):

   ```bash
   cd apps/web
   BASE_URL=https://reactions.coalition.space npx playwright test --grep "@smoke"
   ```

3. Check the legacy URLs. The command requests every v2 URL pattern for every reaction product id, and takes the list from the site's `/api/v2/reactions`. Each URL must answer 301 to the matching v3 page, which must answer 200. Otherwise the command names every failing URL and exits non-zero:

   ```bash
   npm run check:legacy -- https://reactions.coalition.space
   ```

   To spot check by hand, look for `301` with the shown `location`. On Windows PowerShell use `curl.exe`:

   ```bash
   curl -sI https://reactions.coalition.space/composite/simple/16663       # /composite/caesarium-cadmide
   curl -sI https://reactions.coalition.space/composite/chain/16671        # /composite/titanium-carbide?view=chain
   curl -sI https://reactions.coalition.space/biochemical/simple/28686     # /biochemical/pure-synth-blue-pill-booster
   curl -sI https://reactions.coalition.space/biochemical/chain/25241      # /biochemical/pure-improved-blue-pill-booster?view=chain
   curl -sI https://reactions.coalition.space/hybrid/30306                 # /hybrid/methanofullerene
   curl -s  https://reactions.coalition.space/api/v1/composite/simple/16663 # 410 JSON, code API_V1_REMOVED
   ```

   A `307` to the listing instead of `301` means the site has no dataset loaded. Check the SDE import.

4. In Google Search Console, property `reactions.coalition.space`, open Sitemaps and submit `https://reactions.coalition.space/sitemap.xml`. After about 7 days, check Pages for new 404s.
5. Open the site in a browser that still has v2 cookies. The first page load keeps its changed settings (for example a non-default broker fee) and removes every v2 cookie.
6. Check `/admin` after a day. `daily` ran after 11:20 UTC, and `prices` runs every 30 minutes with status `ok`.

## Rollback

### Bad deploy of a v3 worker

```bash
npx wrangler deployments list --name reactions-web            # or reactions-updater
npx wrangler rollback --name reactions-web                    # previous version; or: npx wrangler rollback <version id> --name reactions-web
```

To replace a bad preview deployment, run `npx cf previews deploy --preview-name preview` (in `apps/web`) again from a good commit.

Rollback does not undo D1 migrations. To restore a whole database to a point in time, run:

```bash
npx wrangler d1 time-travel restore reactions-core --timestamp=<FILL: ISO timestamp before the problem>
```

### Back to v2 (within the 14 days)

1. Give the domain back to `eve-reactions`:
   - In the dashboard, open `eve-reactions`, Settings, Domains & Routes, Add, Custom domain, and add `reactions.coalition.space`. This moves the domain off `reactions-web`.
   - Then remove the domain from `apps/web/cloudflare.config.ts` and set `previewUrls: true`.
   - Set the preview callback back to `https://preview-reactions-web.zmiguel.workers.dev/auth/callback` in that file and in the EVE developer portal.
   - Set `CUTOVER_DONE = false` so no later deploy takes the domain back.
2. Add the cron `*/30 * * * *` to `eve-reactions-updater` again.
3. The v3 updater can keep running. It writes only to the v3 resources.

## Routine operations

### Redeploy

```bash
npm run lint && npm run check && npm test
cd apps/updater && npx wrangler deploy && cd ../..
cd apps/web
npx cf previews deploy --preview-name preview   # try the change on the preview first
npx cf deploy                                   # then production
cd ../..
```

Deploy only the worker that changed. When a change touches `UpdaterRpc` (`apps/updater/src/rpc.ts`) and its caller (`apps/web/src/lib/server/updater.ts`), deploy the updater first. The preview and production both call the production updater, so keep `UpdaterRpc` backwards compatible while an older web deployment is live.

### New migrations

1. Change the schema in `packages/db/src/schema/*.ts`, then run `npm run db:generate`.
2. Apply the migration remotely **before** deploying code that needs the change, because the preview and production share the databases:

   ```bash
   cd apps/updater
   npx wrangler d1 migrations list reactions-core --remote
   npx wrangler d1 migrations apply reactions-core --remote
   npx wrangler d1 migrations apply reactions-history --remote
   cd ../..
   ```

3. Deploy the workers.

Migrations must be additive (new tables, nullable or defaulted columns). The live production code keeps running on the same database between the migration and its own deploy. Removing or renaming something takes two releases. The first release stops using it, and the second drops it.

### 3.1.0 (inventory) release order

1. Add `esi-assets.read_corporation_assets.v1`, `esi-corporations.read_divisions.v1` and `esi-industry.read_corporation_jobs.v1` to both EVE SSO applications (production and preview). Without them "Enable Corporation assets" fails at EVE's login page.
2. Apply core migrations 0007 to 0009 with `npx wrangler d1 migrations apply reactions-core --remote`, as above.
3. Add the R2 lifecycle rule for sync staging: `npx wrangler r2 bucket lifecycle add reactions-archive inventory-staging inventory-staging/ --expire-days 1`.
4. Deploy the updater. It adds the workflow `reactions-inventory-sync`, the cron step `inventory`, and the RPCs `triggerInventorySync` and `triggerInventoryPass`.
5. Build and deploy the web preview. Check it with real characters:
   - Grant both asset features.
   - Add a personal and a corporation inventory.
   - Sync, then pick places.
   - In the planner, check "My inventory" and "Use what I have".
6. Deploy the web production.

### Profit tracking (3.2.0) release order

1. Add seven new scopes to both EVE SSO applications (production and preview). Without them granting Profit tracking fails at EVE's login page. The scopes are:
   - `esi-wallet.read_corporation_wallets.v1`
   - `esi-contracts.read_character_contracts.v1`
   - `esi-contracts.read_corporation_contracts.v1`
   - `esi-markets.read_character_orders.v1`
   - `esi-markets.read_corporation_orders.v1`
   - `esi-characters.read_blueprints.v1`
   - `esi-corporations.read_blueprints.v1`
2. Apply core migrations 0010 and 0011 with `npx wrangler d1 migrations apply reactions-core --remote`, as above.
3. Optionally, set the Janice API key (from apps/updater) with `npx wrangler secret put JANICE_API_KEY`. Without it the updater splits contracts without Janice appraisals.
4. Deploy the updater. This version makes these changes:
   - It adds the workflow `reactions-tracking-sync` with the streams `jobs`, `transactions`, `journal`, `orders`, `contracts` and `blueprints`. `jobs` covers reaction jobs and the manufacturing jobs that use reaction products. The workflow reads `blueprints` only while a manufacturing job waits for its blueprint's ME.
   - After the streams, the workflow looks up the job facilities in the `facilities` step (structure or station type and system). This needs no new scope, because `esi-universe.read_structures.v1` is already part of both tracking features.
   - It adds the cron step `tracking`.
   - It adds the RPCs `triggerTrackingSync`, `triggerTrackingPass` and `rebuildLedger`.
   - The inventory sync of corporation connections also stores the rigs fitted in the corporation's own structures, with the scopes it already has.
   - Affiliation changes update Rybbit traits (var `RYBBIT_SITE_ID`).
5. On `/admin`, click Affiliations **Fetch now** once. This back-fills in Rybbit the traits of every account seen in the last 30 days. The job row shows `rybbit: { sent, failed }`.
6. On `/admin`, click SDE sync **Re-import (force)**. It re-imports the current SDE build, now with the industry bonus data from Hoboleaks (`Dataset.industry` in KV `dataset:v1`). It is done when the `sde` job is `ok`. Until then reaction jobs use the account's reactor profile, and manufacturing jobs get no structure or rig bonus.
7. Build and deploy the web preview. Check it with real characters:
   - Grant Profit tracking to a character, and Corporation profit tracking to a character with the corporation roles, through the permissions dialog (pencil icon on `/account`). The dialog's save button must be readable in light mode too.
   - On `/account/connections`, switch Profit tracking on for a personal and a corporation connection and press Sync now.
   - Open Profits Overview, Jobs and Ledger, and an item page.
   - Open a running job and check its cost per unit and estimated expected profit.
   - Correct a price and undo it.
   - Add a purchase on Add purchases.
   - Check Missing prices.
   - On `/account/tracking`, pick a structure and its rigs under Facilities. Check that a facility in the system of the reactor settings shows the reactor settings' structure and rigs. Save the Manufacturing settings.
   - Open a manufacturing job and check its blueprint ME and material bonus.
   - Toggle the theme on Profits Overview, an item page and a reaction page. Check that the charts and their tooltips recolour without a reload.
   - Check "Paid" on `/account/inventory`.
8. Deploy the web production, then run a production smoke test (home, a reaction page, login, `/profits`).

### 3.2.1 (untracked items) release order

1. Deploy the updater. Rebuilds now mark items that no reaction uses as not tracked.
2. Mark every ledger for a rebuild so existing results change: `npx wrangler d1 execute reactions-core --remote --command "UPDATE ledger_state SET dirty = 1"`. The cron rebuilds `TRACKING_LEDGERS_PER_TICK` (10) ledgers per tick, every 10 minutes. Until the cron rebuilds a ledger, its old review warnings stay.
3. Build and deploy the web preview. Check that contracts of items no reaction uses show "Not tracked", without a review warning.
4. Deploy the web production.

### 3.2.2 (fuel blocks) release order

Until this release the tracking sync dropped wallet transactions of fuel block materials, because they were not tracked. It never stored fuel block manufacturing jobs. ESI keeps about 30 days of wallet transactions and 90 days of industry jobs. Do steps 4 and 5 soon after the release, because anything older than that cannot be fetched again.

1. Apply core migration 0012 with `npx wrangler d1 migrations apply reactions-core --remote`, as above. It only creates the table `material_blueprint_materials` (the materials of the fuel block blueprints). The running 3.2.1 code does not read it.
2. Deploy the updater. This version makes these changes:
   - The SDE import keeps the fuel block blueprints with every material (`makes: 'material'` in KV `dataset:v1`).
   - The updater names and prices the materials of those blueprints.
   - The tracking sync stores fuel block jobs and the transactions of their materials.
   - Rebuilds give fuel block jobs inputs, a batch of blocks and a job result.

   Nothing changes before step 3.

3. On `/admin`, click SDE sync **Re-import (force)**. It is done when the `sde` job is `ok`. `dataset:v1` then lists the fuel block blueprints, and `types` and `material_blueprint_materials` hold the materials. The next price refresh (at most 30 minutes) prices them. To check, run `npx wrangler d1 execute reactions-core --remote --command "SELECT COUNT(*) AS n FROM material_blueprint_materials"`. It gives 36 (four blueprints, nine materials each).
4. Fetch the dropped rows again. The commands below clear cursors and expiry times, with these effects:
   - Clearing a transactions stream's cursor makes its next walk start again at the newest transaction. The walk goes back as far as ESI answers (at most `TRACKING_TX_MAX_PAGES`, 50 pages). The updater keeps rows already stored (`ON CONFLICT DO NOTHING`).
   - The jobs stream has no cursor, because every sync reads every job ESI still returns. Clearing its `expires_at` only makes it due at once.
   - Clearing `expires_at` makes the connections due for the cron.

   Run:

   ```bash
   npx wrangler d1 execute reactions-core --remote --command "UPDATE tracking_streams SET cursor = NULL, expires_at = NULL WHERE stream = 'transactions' OR stream LIKE 'transactions:%'"
   npx wrangler d1 execute reactions-core --remote --command "UPDATE tracking_streams SET expires_at = NULL WHERE stream = 'jobs'"
   ```

   The cron then syncs the due connections:
   - It syncs `TRACKING_SYNCS_PER_TICK` (100) connections per tick, every 10 minutes.
   - It syncs each connection at most once per hour (`TRACKING_MIN_INTERVAL_MINUTES`).
   - It syncs only connections of accounts seen in the last 30 days.
   - Each sync rebuilds its account's ledger.

   Wait until the `tracking` job rows show no more due connections. You can also check that `SELECT COUNT(*) FROM tracking_streams WHERE (stream = 'transactions' OR stream LIKE 'transactions:%') AND cursor IS NULL AND status = 'ok'` is 0. A wallet with no transaction at all keeps a null cursor.

   Accounts not seen for 30 days are synced, with the cleared cursor, the next time their user visits. After 30 days their older transactions of fuel block materials are gone from ESI.

5. Mark every ledger for a rebuild: `npx wrangler d1 execute reactions-core --remote --command "UPDATE ledger_state SET dirty = 1"`. Accounts whose sync did not run yet then also get fuel block jobs and lose the "Not tracked" mark on their fuel block materials. The cron rebuilds `TRACKING_LEDGERS_PER_TICK` (10) ledgers per tick.
6. Build and deploy the web preview. Check it with a character that built fuel blocks in the last 90 days:
   - Jobs shows the fuel block job with its inputs and its blocks.
   - Ledger shows the materials bought in the last 30 days as purchases, not as "Not tracked".
   - A reaction job uses the blocks at their cost.
   - Missing prices shows the materials without a purchase.
7. Deploy the web production.

### 3.2.3 (immediate orders) release order

1. Deploy the updater. Rebuilds stop estimating a broker fee for orders the wallet journal shows no fee for.
2. Mark every ledger for a rebuild: `npx wrangler d1 execute reactions-core --remote --command "UPDATE ledger_state SET dirty = 1"`. The cron rebuilds `TRACKING_LEDGERS_PER_TICK` (10) ledgers per tick. Then check that `SELECT broker_fee_source, COUNT(*) FROM ledger_prices WHERE ref GLOB 'transaction:*' GROUP BY 1` has few or no `estimated` rows.
3. Build and deploy the web preview, then the web production. Only the footer version changes.

### 3.2.7 (manufacturing use of materials) release order

Until this release the updater did not store manufacturing jobs of blueprints that use no reaction product, and their materials stayed in the batches as held. ESI returns about 90 days of industry jobs, so do step 4 soon after the release.

1. Apply core migration 0013 with `npx wrangler d1 migrations apply reactions-core --remote`, as above. It only creates the tables `manufacturing_blueprints` and `manufacturing_blueprint_materials`. The running code does not read them.
2. Deploy the updater. This version makes these changes:
   - The SDE import fills both tables.
   - The tracking sync also stores manufacturing jobs of those blueprints.
   - Rebuilds take the tracked materials of those jobs from the batches as a quantity only (`ledger_uses.use_kind` `consumed`, no value).

   Nothing changes before step 3.

3. On `/admin`, click SDE sync **Re-import (force)**. It is done when the `sde` job is `ok`. To check, run `npx wrangler d1 execute reactions-core --remote --command "SELECT (SELECT COUNT(*) FROM manufacturing_blueprints) AS blueprints, (SELECT COUNT(*) FROM manufacturing_blueprint_materials) AS materials"`. It gives about 2,300 blueprints and 8,400 materials (2,344 and 8,462 for SDE build 3421648).
4. Make the jobs streams due. Every connection then reads again every job ESI still returns (90 days) and stores the new manufacturing jobs. After that the blueprints stream reads the ME of the jobs that are still installed. Run:

   ```bash
   npx wrangler d1 execute reactions-core --remote --command "UPDATE tracking_streams SET expires_at = NULL WHERE stream = 'jobs'"
   ```

   The cron syncs `TRACKING_SYNCS_PER_TICK` (100) due connections per tick, only of accounts seen in the last 30 days. Each sync rebuilds its account's ledger. Wait until the `tracking` job rows show no more due connections.

5. After that resync, mark every ledger for a rebuild: `npx wrangler d1 execute reactions-core --remote --command "UPDATE ledger_state SET dirty = 1"`. The cron rebuilds `TRACKING_LEDGERS_PER_TICK` (10) ledgers per tick. Then check that `SELECT COUNT(*) FROM ledger_uses WHERE use_kind = 'consumed'` is above 0 when users built ships, modules or ammunition from tracked materials.
6. Build and deploy the web preview. Check the item page of a mineral or moon material a manufacturing job used. The batch shows "Used in manufacturing: <product>" without a value, and fewer remaining units. The Overview and Jobs figures are as before. Then deploy the web production.

### 3.3.2 (transfer contracts in the ledger) release order

The rebuild now stores the contracts between a user's own characters and corporations, and the ledger pages list only what it stored. Keep steps 2 and 3 close together: the 3.3.1 web shows the stored transfers as sales for 0 ISK. The totals are not affected.

1. Build and deploy the web preview and check it. A ledger does not list its transfer contracts until its rebuild.
2. Deploy the updater, then mark the ledgers with contracts for a rebuild: `npx wrangler d1 execute reactions-core --remote --command "UPDATE ledger_state SET dirty = 1 WHERE user_id IN (SELECT user_id FROM tracked_contracts)"`. The cron rebuilds `TRACKING_LEDGERS_PER_TICK` (10) ledgers per tick.
3. When the first tick has rebuilt its ledgers without errors, deploy the web production. The other ledgers follow by themselves. `SELECT COUNT(*) FROM ledger_state WHERE dirty <> 0` is then near 0.

### Rotating secrets

| Secret                                                  | How                                                                                                                                                                                                                                                                                                                  | Effect                                                                                                                                      |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                                        | Production: `npx cf workers secrets update SESSION_SECRET --worker reactions-web`. Preview: `npx wrangler preview secret put SESSION_SECRET --name preview --worker-name reactions-web`                                                                                                                              | Logins in progress (10-minute state cookie) fail, and users must retry them. Sessions stay valid                                            |
| `EVE_SSO_CLIENT_SECRET` / `EVE_SSO_EXTRA_CLIENT_SECRET` | Regenerate the secret in the developer application. Then set the new value wherever that application appears, in both apps and the preview. Set `EVE_SSO_CLIENT_SECRET` where it is the own app and `EVE_SSO_EXTRA_CLIENT_SECRET` where it is the other one. For the preview use `preview secret put --name preview` | None, once every deployment has the new value                                                                                               |
| `TOKEN_ENCRYPTION_KEY`                                  | Run `secret put` with one new value in both apps and the preview                                                                                                                                                                                                                                                     | All stored refresh tokens become unreadable. The workers mark characters invalid at next use, and users must enable structure markets again |
| `JANICE_API_KEY`                                        | Run `npx wrangler secret put JANICE_API_KEY` in `apps/updater`                                                                                                                                                                                                                                                       | None. Appraisals resume at the next contracts sync                                                                                          |

`cf workers secrets update` and `wrangler secret put` deploy a new version of the worker at once. `preview base-config secret put` only affects Previews created later. `preview secret put --name preview` changes the existing preview.

### SDE updates

SDE updates are automatic. The cron checks `latest.jsonl` every hour and imports a newer build. On `/admin`, SDE sync **Check for new build** does the same now, and **Re-import (force)** re-imports the current build. Every import also downloads the industry bonus data from Hoboleaks (`sde.hoboleaks.space`). When a game update changes rigs or structure bonuses without a new SDE build, **Re-import (force)** imports the new data.

### Admin list

Edit `ADMIN_CHARACTER_IDS` in `apps/web/cloudflare.config.ts`, then deploy the web app and the preview. Production and preview share the list. Admin rights belong to the character id, so remove a character from the list before it is transferred or sold.

### Logs, traces and Issues

```bash
npx wrangler tail reactions-updater
npx wrangler tail reactions-web
```

Both workers send logs (with invocation logs) and traces to the Cloudflare dashboard (Workers & Pages, the worker, Observability). They report errors as real-time Issues. The preview has its own view in the dashboard's Preview selector.
