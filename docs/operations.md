# Operations

This page covers the day-to-day running of the production site. Deployment and rollback are in [deploy.md](deploy.md). The data flow is in [architecture.md](architecture.md).

## Admin access

Admins are the accounts that have a character listed in `ADMIN_CHARACTER_IDS` (`apps/web/cloudflare.config.ts`). Log in with EVE SSO. The account menu then shows **Admin**. Everyone else gets a plain 404 on the admin pages. Both pages are `noindex`.

Admin rights are bound to character ids only. Before an admin character is transferred or sold, remove its id from `ADMIN_CHARACTER_IDS` and redeploy the web app. Otherwise the new owner becomes an admin at their next login.

Never use the dev `TOKEN_ENCRYPTION_KEY` from `.dev.vars.example` in production, because it is public in the repository.

## `/admin`

| Section                    | Shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jobs                       | One row per job of the registry, also before its first run ("Never run"). The registry is `apps/web/src/lib/admin/jobs.ts`, keyed by `JOB_KINDS` in `packages/db/src/jobs.ts`, so every kind the updater records has a row. A new kind does not compile without one. The row shows the latest run: how it was started (cron, manual, retry), status (`running`, `ok`, `partial`, `failed`), start, duration (or "running N") and detail (error message, else counts). It also has the run button(s) and **History** |
| SDE                        | Imported build, release date, import time                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Latest prices by source    | Row count of `latest_prices` per source (`esi`, `esi_structure`, `fuzzwork`) and total                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Structure hubs with errors | Structure hubs whose `last_error` is set, with the error and last success                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**History** opens a window with the job's 25 newest runs (newest `started_at` first), with the same columns. Each run button calls the updater over the `UPDATER` service binding and shows a notice. These are the run buttons:

| Job (`job_runs.kind`)               | Button(s)                              | Starts                                                                                                                                                                                        | Run id                                   |
| ----------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Prices (`prices`)                   | Refresh now                            | `reactions-price-refresh`                                                                                                                                                                     | `prices-manual-<ms>`                     |
| Adjusted prices (`adjusted_prices`) | Fetch now                              | Runs inline in the RPC call. It fetches ESI `/markets/prices` even while the cached response is fresh. The request sends the stored ETag, and a 304 ends `ok` with "ESI returned no new data" | `adjusted_prices-manual-<ms>`            |
| Cost indices (`cost_indices`)       | Fetch now                              | The same for `/industry/systems`                                                                                                                                                              | `cost_indices-manual-<ms>`               |
| SDE sync (`sde`)                    | Check for new build, Re-import (force) | `reactions-sde-sync`. The first button starts it when a newer build exists (otherwise "skipped", no row). The second starts it for the current build even if already imported                 | `sde-<build>`, `sde-<build>-manual-<ms>` |
| Daily (`daily`)                     | Run for today                          | `reactions-daily` for today (UTC)                                                                                                                                                             | `daily-<date>-manual-<ms>`               |
| Market history import (`history`)   | Import now                             | `reactions-history-backfill`                                                                                                                                                                  | `history-backfill-manual-<ms>`           |
| Market snapshot (`market_snapshot`) | Publish now                            | Runs inline. It rewrites KV `market:v1` from the hub table and latest prices. The updater also records a run when `/admin/hubs` publishes after hub changes                                   | `market_snapshot-manual-<ms>`            |
| Affiliations (`affiliations`)       | Fetch now                              | Runs inline. It refreshes the affiliations at once and sends the traits of every covered account to Rybbit                                                                                    | `affiliations-manual-<ms>`               |
| Inventory sync (`inventory`)        | Sync now                               | Runs inline. It starts the daily inventory pass at once and ignores the 12:00 UTC gate and today's attempts. Each source it starts is a `reactions-inventory-sync` instance                   | `inventory-manual-<ms>`                  |
| Profit tracking (`tracking`)        | Run now                                | Runs inline. It starts the tracking pass (cron step 8) at once. Each connection it starts is a `reactions-tracking-sync` instance. The pass then rebuilds up to 10 dirty ledgers              | `tracking-manual-<ms>`                   |

Manual runs never collide with cron ids. When the latest run of a job is still running, its button asks for confirmation but does not block the start. You can therefore always restart a run stuck as `running`.

### Following a running job

While any row is `running`, the page refreshes itself every 10 seconds ("Updating every 10 s"). A running workflow row shows:

- The step in progress, for example `Step 3 of 14: types-1`, with a progress bar. Until the plan step knows the total, the row shows `Step 1: plan`.
- `last activity N min ago`, which is when the current step started. Each step writes `job_runs.progress_json` and `progress_at`.
- The live Workflows status when it is not running or queued, for example `Workflow errored: <error>`.
- **Possibly stuck** in two cases. In the first, nothing happened for 15 minutes (a step may take up to 10 minutes plus retries). In the second, the workflow already ended (errored, terminated, complete, unknown) while the row still says running.

The next cron tick settles price runs automatically (see below). The hourly SDE check and the daily cron step mark `sde` and `daily` runs `failed` when their instance errored, was terminated or no longer exists. For other kinds, or an `sde` or `daily` instance that is still running, check the updater logs and terminate the instance with `npx wrangler workflows instances terminate <workflow> <run id>` if needed.

## `/admin/hubs`

"Waiting for review" lists structure markets that users asked to share:

- **Approve**: the hub becomes public. The site lists it for everyone, and `market:v1` includes it. The action records the reviewing admin character and time.
- **Reject**: the hub stays private for its linked users.

"All hubs" lists every hub with visibility, share status, enabled flag, order, contributors (character names) and last success or error:

- **Enable / Disable** (public hubs): the updater does not refresh disabled hubs, and the site does not offer them.
- **Move up / Move down** (public hubs): changes the order in hub selects. The action renumbers public hubs 1 to n.
- **Revoke public** (public structure hubs): makes the hub private again and sets its share status to `rejected`.
- **Delete** (structure hubs, with confirmation): removes the hub, its links, latest prices and history.

You cannot revoke or delete NPC hubs (Jita 4-4, Amarr, Perimeter, Dodixie, Rens, Hek). You can only disable and reorder them.

Changes to public hubs republish `market:v1` at once through the updater. If the updater does not answer, the page still saves the change, and the notice says public prices show it after the next price refresh. Pages cache the snapshot for up to about a minute.

## Jobs and schedule

The updater cron runs every 10 minutes (`*/10 * * * *`). Each tick runs these steps in order. When a step fails, the updater logs it and still runs the next one.

Read the log lines with `npx wrangler tail reactions-updater` or in the Workers dashboard. Observability in the dashboard keeps logs, traces and real-time Issues for both workers. These are the log lines:

| Prefix        | Example                                                                            | When                                                                          |
| ------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `[scheduled]` | `[scheduled] prices: started prices-1791363600000`                                 | each cron step of each tick                                                   |
| `[rpc]`       | `[rpc] triggerHistoryBackfill: starting history-backfill-manual-1791406566111`     | an admin button called the updater                                            |
| `[job]`       | `[job] prices-1791363600000 started (prices, cron)`, `[job] … ok after 75.2s: {…}` | a run starts (with cron, manual or retry) and ends (status, duration, result) |
| `[<run id>]`  | `[history-backfill-manual-…] step 3/14 types-1: done in 2.8s {"rows":33368,…}`     | each workflow step starts, ends (duration, result) or fails (error)           |
| `[esi]`       | `[esi] online again: 25000 players`                                                | a `/status` check after the daily downtime (see ESI daily downtime)           |

| Job (`job_runs.kind`)               | Schedule                                                                                                                                                                                                                             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Adjusted prices (`adjusted_prices`) | Every tick. It fetches only when the cached ESI response expired                                                                                                                                                                     | Writes ESI `/markets/prices` into `adjusted_prices` (tracked types) and republishes `market:v1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Cost indices (`cost_indices`)       | Every tick. It fetches only when the cached ESI response expired                                                                                                                                                                     | Writes ESI `/industry/systems` into `cost_indices` and republishes `market:v1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Price refresh (`prices`)            | Every 30 minutes (`PRICE_REFRESH_MINUTES`), workflow `reactions-price-refresh`                                                                                                                                                       | Fetches the orders of every tracked type at every enabled hub (ESI, Fuzzwork fallback) and at structure markets. Writes `latest_prices`, `price_snapshots`, KV `market:v1` and the R2 archive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| SDE sync (`sde`)                    | Checked hourly (minutes 0 to 9), workflow `reactions-sde-sync` when a new build exists                                                                                                                                               | Downloads the industry bonus data from Hoboleaks and the SDE, and parses them. Replaces the reference and reaction tables and KV `dataset:v1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Daily (`daily`)                     | Once per day from 11:20 UTC, workflow `reactions-daily`. It waits until the first SDE import exists (`skipped (no SDE imported yet)`)                                                                                                | Stores new ESI regional history days, market stats, yesterday's `price_daily` and today's index snapshots. Checks the archive and applies the snapshot retention. Prunes old `job_runs` and expired sessions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Market history import (`history`)   | Manual only (`/admin`)                                                                                                                                                                                                               | Replaces regional history from 2025-02-01 with market.coalition.space data and recomputes market stats                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Affiliations (`affiliations`)       | Once a day, on the first tick from 12:20 UTC whose day has no `ok`/`partial` run yet. The next tick retries a failed run or a tick skipped for the ESI downtime. Skipped ticks write no row. "Fetch now" on `/admin` runs it at once | Calls ESI `POST /characters/affiliation` and `POST /universe/names` (100 ids per request) for the characters of accounts seen in the last 30 days. Writes the result into the `characters` corporation and alliance columns, which the Rybbit traits use. The run is `partial` when ESI refused a chunk. When the var `RYBBIT_SITE_ID` is not empty (`"1"` in `wrangler.jsonc`, empty in local `.dev.vars`), the job sends changed traits to Rybbit (`POST /api/identify`). It does this for accounts whose main character's corporation or alliance trait changed. The inventory and tracking syncs do the same. "Fetch now" sends the traits of every covered account (back-fill). The row's `rybbit` counts `sent` and `failed`. The updater logs failures as `[rybbit] …`, and they never fail the job |
| Inventory sync (`inventory`)        | Every tick from 12:00 UTC, up to 100 sources per tick, each once a day. Only ticks that start syncs write a row                                                                                                                      | Starts one workflow `reactions-inventory-sync` per asset source (`inventory-<sourceId>-<date>`) of accounts seen in the last 30 days. The workflow writes ESI assets into `inventory_items` and `inventory_locations`. The outcome is on the source (`status`, `last_error`). The row counts `started`, `skipped`, `busy`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Profit tracking (`tracking`)        | Every tick, up to 100 connections per tick, each at most once an hour and only when an ESI stream expired. Ticks that find nothing due and rebuild no ledger write no row                                                            | Starts one workflow `reactions-tracking-sync` per connection with tracking on (`tracking-<sourceId>-<ms>`) of accounts seen in the last 30 days. The workflow writes industry jobs, wallet transactions and journal, market orders and contracts into the `tracked_*` tables. It then fetches Janice appraisals and rebuilds the ledger. After starting the syncs, the tick rebuilds up to 10 dirty ledgers. The outcome is on the connection (`tracking_status`, `tracking_last_error`) and its streams. The row counts `started`, `skipped`, `busy`, `ledgersRebuilt`, `ledgersFailed`. It is `partial` when a rebuild failed                                                                                                                                                                            |

Workflow steps retry 3 times (30 s delay, exponential backoff) with a 10-minute timeout each.

The updater writes rows for `adjusted_prices` and `cost_indices` only when new data arrived or the fetch failed. Other ticks write no row.

## Troubleshooting

### Price runs stuck or skipped

The symptom is one of these:

- The updater logs `prices: skipped (<run id> still running)` for a long time.
- `/admin` shows a `prices` run "running" for more than 25 minutes.

The cron settles this itself on every tick:

- When the workflow instance of a running row errored, was terminated or no longer exists, the cron marks the row `failed` at once.
- When an instance is still "running" after 25 minutes (`PRICE_RUN_STALE_MINUTES`), the cron terminates it and marks it `failed` ("abandoned").

A failed run does not delay the next one. The next tick starts a new run. Its id is `prices-<slot>-retry-<ms>` when the slot id is taken.

If you need to intervene:

```bash
cd apps/updater
npx wrangler workflows instances list reactions-price-refresh
npx wrangler workflows instances describe reactions-price-refresh <instance id>
npx wrangler workflows instances terminate reactions-price-refresh <instance id>
```

The next tick marks a terminated run `failed`. Then use Prices **Refresh now** if you do not want to wait.

### "The updater worker did not answer"

The `/admin` buttons show `<Job> not started: the updater worker did not answer (<reason>)`. `/admin/hubs` saves the change but says it applies after the next price refresh.

1. Check that the updater is deployed under the name `reactions-updater`: `npx wrangler deployments list --name reactions-updater`.
2. The web service binding targets `reactions-updater` with entrypoint `UpdaterRpc`. If the updater was renamed or redeployed without that export, redeploy the updater, then the web app.
3. Read the error in `npx wrangler tail reactions-web` and `npx wrangler tail reactions-updater` while pressing the button.

"the UPDATER binding is missing" means the web worker was deployed without the `UPDATER` binding of `apps/web/cloudflare.config.ts`.

### Missing data states

| What you see                                                                                     | Cause                                                                                              | Fix                                                                               |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Home or listing: "Market data is not available yet..."                                           | KV `dataset:v1` or `market:v1` is missing (before the first SDE import or price refresh)           | Run SDE sync **Re-import (force)**, then Prices **Refresh now**                   |
| API: 503 `INTERNAL` "Reference data is not available yet." / "Market data is not available yet." | Same                                                                                               | Same                                                                              |
| `/api/v2/meta`: `sdeBuild` or `pricesUpdatedAt` is `null`                                        | Same                                                                                               | Same                                                                              |
| "n/a" rows, warning "No market price for ..."                                                    | A type has no price at the chosen hub                                                              | Usually transient (thin market, Fuzzwork miss). Check `prices` detail on `/admin` |
| "A market hub in your settings is not available to you, so Jita 4-4 prices are used instead."    | The hub was disabled, revoked or deleted, or the visitor logged out                                | Expected. The visitor picks another hub                                           |
| "No reaction cost index is known for ..."                                                        | `cost_indices` has no row for the system                                                           | Wait for the next cost index fetch. Check the `cost_indices` job                  |
| "Some inputs have no adjusted price, so the job cost is underestimated."                         | `adjusted_prices` lacks a type (for example right after an SDE import)                             | The next adjusted price fetch fixes it, because the SDE import clears its cache   |
| History chart days marked "≈", note about the region's average                                   | There is no hub price for that day, so the chart uses the region's ESI average                     | Expected for days before the first price refresh                                  |
| Home: "No daily price history yet."                                                              | No `price_daily` rows (and no ESI history) for the last 8 days                                     | Wait for the daily job's rollup, or run Daily **Run for today**                   |
| Home: "Market statistics are not available yet." and boards not filtered by market size          | No `market_stats` for the region yet                                                               | Wait for the daily job, or run Daily **Run for today**                            |
| Legacy v2 URL answers 307 to the listing instead of 301                                          | No dataset loaded, so the reaction cannot be looked up                                             | Run SDE sync **Re-import (force)**                                                |
| Structure search or add: "Too many requests. Wait a minute and try again." (429)                 | More than 30 account actions per minute on one account, 10 on the preview (`ACCOUNT_RATE_LIMITER`) | Expected. Wait a minute                                                           |
| API v2: 429 `RATE_LIMITED`                                                                       | More than 120 API requests per minute from one IP (`API_RATE_LIMITER`)                             | Expected. The client retries after 60 s (`Retry-After`)                           |

### Structure hubs with errors

- A character's token is marked invalid. The reason is an expired grant, revoked access, an unreadable token, or a token from an EVE SSO application whose id or secret the worker lacks. The user enables the feature again on `/account`.
  - Only the worker logs show the cause (`[tokens] character <id>` in the updater, `Token refresh of character <id>` in the web worker).
  - A log line with `SSO_APP_UNKNOWN` means the application's credentials are missing. Check `EVE_SSO_CLIENT_ID`/`EVE_SSO_EXTRA_CLIENT_ID` and their secrets on the updater and both web deployments.
- `NO_CONTRIBUTOR`: the last user linked to a public structure hub left, and the hub is disabled. Delete it on `/admin/hubs` or wait for a user to link it again. Adding it enables it again.
- The updater refreshes private structure hubs only while a linked user was seen in the last 30 days.
- When a structure hub is deleted while a price refresh is running, that run skips the hub and does not fail.

### ESI throttling

The ESI client tracks rate-limit and error-limit headers. In each of these cases the price refresh prices the remaining types of that region step from Fuzzwork instead, and the run ends `partial`:

- Fewer than 10 % of the rate limit remain.
- Fewer than 20 errors remain.
- ESI answers 420 or 429.

The client retries requests that fail with 5xx, 420 or 429 once. It waits as long as `Retry-After` says, up to 30 seconds (`MAX_RETRY_WAIT_SECONDS` in `packages/eve/src/esi.ts`). It does not wait out a longer `Retry-After`. The guard gets that response at once, and the Fuzzwork fallback applies.

The daily job's market history works the same way, without a fallback:

- The job cannot fetch some types, because of ESI errors or because it skips them once fewer than 20 errors remain. It fetches these again after 2, 5 and 15 minutes. ESI's error window resets every minute. The longer waits cover ESI's unstable minutes after downtime.
- The run ends `partial` only when some types are still missing after that. Its detail lists them per region (`failedTypeIds`).
- The error limit counts errors per source IP, which Cloudflare Workers share, so other ESI users' errors can also lower it.
- Missed days are not lost. The next run stores every day newer than the newest stored one.

If more than half of the `prices` runs of a day end `partial`, lengthen the interval between price refreshes to 60 minutes:

1. In `apps/updater/src/config.ts`, set `PRICE_REFRESH_MINUTES = 60`.
2. Run `npx vitest run --project updater`, then deploy the updater.

### ESI daily downtime (10:55 to about 11:10 UTC)

EVE's server, and with it ESI, goes down every day at 11:00 UTC, usually for 5 to 20 minutes. The updater sends no ESI request from 10:55 UTC until a `GET /status` reports all of these:

- more than 100 players
- a live server (not VIP mode)
- a server start after 10:55 UTC that day

The updater checks from 11:00 UTC, at most once per minute per isolate. The start time matters because right after 11:00 the server that is shutting down still reports its players. From 12:00 UTC the start time is no longer required, so a day without a restart does not keep ESI closed. The updater still sends requests to Fuzzwork, SSO, Hoboleaks, Janice and the history mirror during the downtime. Expect these log lines:

| Time (UTC)    | Log line                                                                                   | Meaning                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| 10:55 to back | `[scheduled] adjusted-prices: skipped (ESI downtime)`, the same for every ESI step         | The tick ran only `sde-check`. The skipped steps run on the next open tick                              |
| 10:55 to back | `[<run id>] step 2/9 region-10000002: waiting for ESI (daily downtime)`                    | A workflow step hit the downtime. It sleeps 2 minutes and runs again, and this uses none of its retries |
| from 11:00    | `[esi] still down (server not restarted yet)`, `(no status)`, `(40 players)`, `(VIP mode)` | A `/status` check found the server not back yet                                                         |
| about 11:10   | `[esi] online again: 25000 players`                                                        | ESI is open again for the rest of the UTC day (KV `esi:online:<date>`, kept 2 days)                     |
| after that    | `[<run id>] step 2/9 region-10000002 (after ESI downtime 3): started`                      | The waiting step runs again                                                                             |

A step still waiting after 45 waits (about 90 minutes, `ESI_DOWNTIME_MAX_WAITS`) fails as usual. Its job run ends `failed`. An inventory or tracking sync ends `error`.

Manual runs from `/admin` that call ESI inline (adjusted prices, cost indices, affiliations) answer "ESI is in its daily downtime (from 10:55 UTC until the server is back). Try again later." Their row ends `failed`. Buttons that start a workflow still start it, and the workflow waits.

The skipped ticks lose nothing. These jobs start on the next open tick:

- price refreshes
- the daily job (any tick from 11:20 UTC)
- affiliations (the first tick from 12:20 UTC without a finished run that day)
- inventory and tracking

The cron does not settle a run as stuck because it waited out the downtime. The stale limits (25 minutes for price runs, 15 for inventory and tracking syncs) do not count the time from 10:55 UTC to the moment ESI was confirmed back.

To reopen ESI by hand after a long outage, put the KV key `esi:online:<today>` with the current time in unix ms as its value. The updater reads the key before every `/status` check, and the stale limits count from that time.

### SDE import failed

A failed validation stops the import without retries and leaves the previous data in place. The `sde` job shows the reason. These fail the validation:

- fewer than 100 reactions
- a reactor without reactions
- missing constants
- no industry rig or structure bonuses

Download or parse errors retry 3 times. This includes a failed or timed out Hoboleaks download (`Hoboleaks download failed: HTTP <status> for <url>`) and a Hoboleaks file of an unexpected shape. The previous data stays in place.

The hourly check starts a failed build again as `sde-<build>-retry-<n>`, until 3 cron runs of it have failed (`SDE_MAX_TRIES`). After that it gives up on the build. Once the cause is fixed (or Hoboleaks answers again), use SDE sync **Re-import (force)**, which also works before the check gives up.

The import skips industry bonuses that it cannot derive from the SDE dogma. It lists them as `UNDERIVED_INDUSTRY_BONUS:<type>:<activity>:<attribute>` in the SDE warnings.

### Inventory syncs stuck or failing

One sync per source runs at a time. A source `running` for 15 minutes or more (`INVENTORY_RUN_STALE_MINUTES`) no longer blocks. The next cron tick, or the next sync request for the source, marks it `error` ("sync did not finish"). A new sync can then start. The cron starts one only the next day, because the source's attempt counts for today. To stop an instance that is still working:

```bash
cd apps/updater
npx wrangler workflows instances list reactions-inventory-sync
npx wrangler workflows instances terminate reactions-inventory-sync <instance id>
```

The user sees these states on the source (`inventory_sources.last_error`):

- `denied`: the sync deletes the items. The daily pass skips denied sources until the user starts a sync again.
  - Personal: the character lacks the feature's scopes or ESI answered 403 (access revoked).
  - Corporation: no character of its reader pool works. The pool is the characters the user added as "<Corporation> via <Character>". The message names each one and why ("needs the Director role", "is not in the corporation", "has an invalid token", "has not allowed Corporation assets"). Adding another character of the corporation through "Add a connection" (`/account/connections`) puts it in the pool.
- `ok` with notes, which are one or both of these:
  - A corporation sync fell back to another pool member. The notes say why it skipped earlier readers.
  - "Industry jobs not readable: <character> needs the Factory Manager role". ESI answered 403 for the corporation's industry jobs, so formulas installed in its reaction jobs are missing. The assets are synced. Giving the character the role (Directors have it) fixes it at the next sync.
- `error`, with one of these messages:
  - "The token of <character> is invalid": the character's token is marked invalid. The user adds the feature again on `/account`.
  - "too many assets": the source has more than 500 asset pages (`INVENTORY_MAX_PAGES`).
  - "ESI updated the assets during the sync. The next sync tries again." (or the industry jobs): ESI refreshed its cached assets between the pages of one sync, which would mix two snapshots. The sync stops at once (no step retries) without writing.
  - Other errors are ESI or D1 failures after the step retries. The previous items stay (shown as stale), and the next daily pass tries again.
- "ESI has no newer data for <owner> before <time> UTC.": the user pressed `Sync now` before the `Expires` time of the last sync (`data_expires_at`). ESI forbids asking earlier, so the updater starts nothing.

The sync stages asset and industry job pages in R2 under `inventory-staging/<instance id>/` and deletes them when it ends. The bucket's lifecycle rule (deploy step) deletes anything left after 1 day.

### Profit tracking syncs

One tracking sync per connection runs at a time. It is independent of the inventory sync. A connection `running` for 15 minutes or more (`TRACKING_RUN_STALE_MINUTES`) no longer blocks. The next cron tick, or the next sync request for the connection, marks it `error` ("sync did not finish"). To stop an instance that is still working:

```bash
cd apps/updater
npx wrangler workflows instances list reactions-tracking-sync
npx wrangler workflows instances terminate reactions-tracking-sync <instance id>
```

- `denied` connection (`inventory_sources.tracking_last_error`): the cron skips denied connections until the user starts a sync again.
  - Personal: "<Character> has not allowed Profit tracking".
  - Corporation: "No character can read <owner>: …" with each reader and why ("has not allowed Corporation profit tracking", "is not in the corporation", "has an invalid token"). For an empty pool the reason is "no character is set to read it".
- Denied stream (`tracking_streams.status = 'denied'`, ESI answered 403): only that stream stops, and the others sync. `last_error` names the corporation role the reader lacks. Giving the role (or the scopes again) fixes it at the next sync.
  - Jobs: "<Character> needs the Factory Manager role".
  - Orders: "<Character> needs the Accountant or Trader role".
  - Wallet transactions and journal: "<Character> needs the Accountant or Junior Accountant role".
  - Contracts and personal streams: "ESI denied access".
- Stream `error`: the stream shows "ESI answered HTTP <status> for <what>. The next sync tries again." after the step retries. The connection is `error` only when every fetched stream failed.
- `notBefore`: while every stream is still fresh, `UpdaterRpc.triggerTrackingSync` starts nothing and answers `{ notBefore }` (the earliest stream `expires_at`). ESI forbids asking earlier. A sync that finds no stream due ends without requests.
- Dirty ledgers (`ledger_state.dirty` 1 or 2): the cron rebuilds up to 10 per tick. A `tracking` row with `ledgersFailed` above 0 ends `partial`. A rebuild needs KV `dataset:v1`. A ledger is dirty for one of these reasons:
  - A change is waiting. The web marks the ledger dirty before every `rebuildLedger` call.
  - A rebuild at the end of a sync or through the RPC failed. The updater logs it as `[tracking] ledger rebuild of connection <id>: …`, `[rpc] rebuildLedger: …` or `[ledger] rebuild of <user> failed: …`.
- Janice key absent: without the updater secret `JANICE_API_KEY` the sync skips the `janice` step. The ledger then splits contracts with several item types by the contract price rule instead of their appraisal.
  - After you add the key, the next sync that reads contracts fetches the codes without an appraisal (at most 20 per sync).
  - The updater logs failed appraisals as `[tracking] <n> Janice appraisals of connection <id> failed (status <statuses>)`, without the codes. It retries each code after 6 hours. The wait doubles after each failure in a row, up to 30 days.

### D1 usage (rows read and written)

Cloudflare includes 25 billion rows read and 50 million rows written per month across both databases, and bills more than that. Every row an `INSERT`, `UPDATE` or `DELETE` changes counts as one write, plus one per index entry. For example, a new row of a table with a primary key and one index costs 3. In November 2026, before 3.2.14, the measured usage was 81 billion reads and 157 million writes in a month. In December 2026 it was about 1.1 billion reads and 5.3 million writes in 31 days, with 70 accounts using Profit tracking. Ledger rebuilds made about 70 % of the reads of `reactions-core`. These points keep it low:

- `price_snapshots` stores a (hub, type) row at the first refresh of each UTC day. Afterwards it stores one only when one of its values changed (about 6.5 % per refresh). A pair's price at a time is its latest row at or before that time, within 36 hours. The readers are:
  - `getPriceBookNear`, which looks up only the reaction's hubs and types through the primary key, about 3 rows per pair
  - `/api/v2/prices/history?resolution=snapshot`, which gives every refresh time the latest value at or before it
  - the daily rollup into `price_daily`, which weights each row by the refresh times it covers
  - the R2 archive, which is a full snapshot read from `latest_prices`
- Queries on `esi_market_history`, `price_daily` and `adjusted_price_daily` pass type ids (`json_each`) so they use the primary key. The daily market stats read the primary key type by type.
- The tracking sync rebuilds the ledger only in one of these cases:
  - The sync stored changes. Each write that changes rows also marks the ledger dirty, so a retried step still counts.
  - The ledger is dirty or was never rebuilt.
  - An active job ended since the last rebuild.
  - The last rebuild is 24 hours old.
- The cron's dirty-ledger rebuild skips accounts with a tracking sync running, because that sync rebuilds at its end.
- A rebuild writes only the result rows whose values changed and deletes only rows that are gone.
- A rebuild reads the result rows it stored before, several times each. So a transfer contract stores only its tracked item types: one account had 10,500 transfers with 120,000 item types.
- A condition that looks up another row for each row (`EXISTS`, a join) doubles the rows read. The big queries of the rebuild use `IN (SELECT …)` lists instead, which are read once.
- Upserts (`upsertClause`, inventory items, the SDE import, the history import, `cost_index_daily`) skip unchanged rows. Refresh times (`latest_prices.observed_at`, `cost_indices.updated_at`, `adjusted_prices.updated_at`, `market_stats.updated_at`) change only when the row changes.
- A workflow run refreshes each character's access token once.

To see what reads and writes the most, run `npx wrangler d1 insights reactions-history --time-period 7d --sort-by reads --limit 10`. You can also use `reactions-core` and `--sort-by writes`. Totals per month are on the Cloudflare dashboard under D1.

## Data retention

| Data                                                           | Kept                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `price_snapshots` (every refresh)                              | 90 days. The daily job deletes an older day once it is rolled up into `price_daily`. Before that it archives to R2 any refresh of that day without an archive, so every refresh keeps its R2 copy                                                                                                                                                                          |
| `price_daily`                                                  | Forever                                                                                                                                                                                                                                                                                                                                                                    |
| `esi_market_history`                                           | Forever (the history import replaces rows inside its date range)                                                                                                                                                                                                                                                                                                           |
| `adjusted_price_daily`, `cost_index_daily`, `archive_manifest` | Forever                                                                                                                                                                                                                                                                                                                                                                    |
| R2 `prices/raw/...` and `sde/<build>/dataset.json`             | Forever                                                                                                                                                                                                                                                                                                                                                                    |
| R2 `inventory-staging/...`                                     | Until the sync ends. Leftovers stay 1 day (bucket lifecycle rule)                                                                                                                                                                                                                                                                                                          |
| Private structure hub prices and history                       | Deleted with the hub (last link removed, or admin delete)                                                                                                                                                                                                                                                                                                                  |
| Accounts, characters, links, planner plans                     | Until the user removes them or deletes the account                                                                                                                                                                                                                                                                                                                         |
| Inventory sources, locations, items, selections                | Until the user removes the source, its character or the account. Each sync replaces the items                                                                                                                                                                                                                                                                              |
| Profit tracking data (`tracking_streams`, `tracked_*`)         | Until the user removes the connection, its character or the account. The first sync reaches back as far as ESI does: 30 days of wallet transactions, journal and contracts, 90 days of industry jobs. `price_corrections` and the ledger results belong to the account and are deleted with it. Each rebuild makes the results match and writes only the rows that changed |
| Expired `user_sessions` rows                                   | Deleted by the daily job                                                                                                                                                                                                                                                                                                                                                   |
| `job_runs`                                                     | The daily job deletes finished rows older than 90 days (`JOB_RUN_RETENTION_DAYS`). Running rows stay                                                                                                                                                                                                                                                                       |
