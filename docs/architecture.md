# Architecture

EVE Reactions Calculator v3 runs as two Cloudflare Workers that share two D1 databases and one KV namespace. The updater also has an R2 bucket:

- `reactions-updater` (`apps/updater`) has a cron handler, six Workflows and an RPC entrypoint. It is the only writer of market, history and reference data, and of the tracked ESI data and ledger results. It runs in production only, because cron triggers and Workflows do not run in Cloudflare Worker Previews.
- `reactions-web` (`apps/web`) has the SvelteKit site, API v2 and the admin pages. It reads the shared data, owns accounts and settings, and calls the updater over a service binding. It has two deployments:
  - Production runs on `reactions.coalition.space`.
  - The Worker Preview `preview` runs on `preview.reactions.coalition.space`. Its configuration is the `isPreview` branch of `apps/web/cloudflare.config.ts`. It has the same D1/KV ids, so it shows the same live data. It has its own vars, secrets and rate-limit namespaces. Its service binding calls the production updater.

The calculations are in `packages/engine` (pure TypeScript). They run on the server for every page, and in the browser on `/planner`.

## Data flow

```mermaid
flowchart LR
  subgraph Sources
    ESI[(ESI)]
    FW[(Fuzzwork aggregates)]
    SDE[(EVE SDE zip)]
    MIRROR[(market.coalition.space)]
    JANICE[(Janice)]
  end
  subgraph Updater["reactions-updater"]
    CRON["cron every 10 min"]
    PR[PriceRefreshWorkflow]
    DW[DailyWorkflow]
    SW[SdeSyncWorkflow]
    HB[HistoryBackfillWorkflow]
    IS[InventorySyncWorkflow]
    TS[TrackingSyncWorkflow]
    RPC[UpdaterRpc]
  end
  subgraph Storage
    CORE[("D1 reactions-core")]
    HIST[("D1 reactions-history")]
    KV[("KV dataset:v1, market:v1")]
    R2[("R2 reactions-archive")]
  end
  subgraph Web["reactions-web (SvelteKit)"]
    LOAD["server loaders + engine"]
    PAGES[Pages]
    API["/api/v2"]
    ADMIN["/admin"]
  end
  CRON --> PR & DW & SW & IS & TS
  CRON -->|adjusted prices, cost indices| CORE
  RPC --> PR & DW & SW & HB & IS & TS
  ESI --> CRON & PR & DW & IS & TS
  FW --> PR
  SDE --> SW
  MIRROR --> HB
  JANICE --> TS
  PR --> CORE & HIST & KV & R2
  DW --> CORE & HIST
  SW --> CORE & KV & R2
  HB --> CORE & HIST
  IS --> CORE & R2
  TS --> CORE
  CORE & HIST & KV --> LOAD
  LOAD --> PAGES & API
  ADMIN -->|service binding| RPC
```

1. The cron (`*/10 * * * *`) refreshes adjusted prices and cost indices directly. It starts workflow instances for prices, the SDE, the daily job, the daily inventory syncs and the hourly profit tracking syncs.
2. Workflows write D1 (latest values in core, time series in history), publish JSON snapshots to KV and archive raw data in R2.
3. Web loaders read KV snapshots (KV `cacheTtl` 60 s plus a 60 s in-memory memo). They read D1 for per-user data and history. Then they run the engine with the visitor's settings.
4. `/admin` triggers jobs and republishes the market snapshot through the `UPDATER` service binding (`UpdaterRpc`).

## Cloudflare resources

| Resource      | Name                                                        | Web binding            | Updater binding    |
| ------------- | ----------------------------------------------------------- | ---------------------- | ------------------ |
| D1            | `reactions-core`                                            | `DB`                   | `DB`               |
| D1            | `reactions-history`                                         | `HISTORY_DB`           | `HISTORY_DB`       |
| KV            | `reactions-cache`                                           | `CACHE`                | `CACHE`            |
| R2            | `reactions-archive`                                         |                        | `ARCHIVE`          |
| Workflow      | `reactions-price-refresh`                                   |                        | `PRICE_REFRESH`    |
| Workflow      | `reactions-daily`                                           |                        | `DAILY`            |
| Workflow      | `reactions-sde-sync`                                        |                        | `SDE_SYNC`         |
| Workflow      | `reactions-history-backfill`                                |                        | `HISTORY_BACKFILL` |
| Workflow      | `reactions-inventory-sync`                                  |                        | `INVENTORY_SYNC`   |
| Workflow      | `reactions-tracking-sync`                                   |                        | `TRACKING_SYNC`    |
| Service (RPC) | `reactions-updater`, `UpdaterRpc`                           | `UPDATER`              |                    |
| Rate limit    | namespace `3001`, 120 per 60 s (preview `3101`)             | `API_RATE_LIMITER`     |                    |
| Rate limit    | namespace `3002`, 30 per 60 s (preview `3102`, 10 per 60 s) | `ACCOUNT_RATE_LIMITER` |                    |

The updater has one optional secret for profit tracking, `JANICE_API_KEY`, which it uses for Janice appraisals of contracts. Without it the updater skips the `janice` step, and a Janice link given on the ledger answers that Janice is not available.

The configs are `apps/web/cloudflare.config.ts` (deployed with `cf`) and `apps/updater/wrangler.jsonc` (deployed with Wrangler).

- The updater's D1 `migrations_dir` points at `packages/db/migrations/{core,history}`. The updater applies the migrations for both workers.
- Neither Worker serves anything on `*.workers.dev`. The updater sets `workers_dev: false`. The web sets `workersDev: false` and `previewUrls: false`.
- The web domain is `{ hostname: 'reactions.coalition.space', production: true, previews: true }`. Production is on `reactions.coalition.space` and Previews are on `<name>.reactions.coalition.space`. Cloudflare manages the wildcard DNS record and certificate.
- The config gate (`scripts/test/wrangler-config.test.ts`, `CUTOVER_DONE`) requires this route. Before the cutover it forbade any route, because deploying a custom domain on `reactions.coalition.space` moves the domain off the Worker that holds it. That Worker was the v2 site.
- Both Workers have `observability` with logs (including invocation logs), traces and real-time Issues.
- The web vars are `EVE_SSO_CLIENT_ID`, `EVE_SSO_EXTRA_CLIENT_ID`, `EVE_SSO_CALLBACK_URL`, `ADMIN_CHARACTER_IDS`, `USER_AGENT_URL`, `USER_AGENT_CONTACT` and `DEPLOY_ENV` (`production` or `preview`).
- The updater vars are `EVE_SSO_CLIENT_ID`, `EVE_SSO_EXTRA_CLIENT_ID`, `USER_AGENT_URL`, `USER_AGENT_CONTACT` and `RYBBIT_SITE_ID`.
- The canonical origin of pages, sitemap and OG URLs is the `SITE_URL` constant in `apps/web/src/lib/site.ts`. It is not a var, so the canonical URLs of the preview are production URLs.

## Databases

The Drizzle schemas are `packages/db/src/schema/core.ts` and `history.ts`. The migrations are in `packages/db/migrations/core` (`0000` to `0016`) and `packages/db/migrations/history` (`0000`). Timestamps are unix milliseconds. Dates are `YYYY-MM-DD` (UTC).

### Core (`reactions-core`)

| Table                                                    | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sde_state`                                              | Imported SDE build, release date, constants                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `types`, `regions`, `systems`                            | Reference data from the SDE. Systems have a `security_band`                                                                                                                                                                                                                                                                                                                                                                                                           |
| `reactions`, `reaction_materials`, `reprocess_materials` | Reaction formulas and reprocessing outputs                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `material_blueprint_materials`                           | Every material of the manufacturing blueprints that make a reaction material. These are the fuel block blueprints, the `Dataset.manufacturing` entries with `makes: 'material'`. Each SDE import replaces these rows together with the reactions. With the reaction tables they give `trackedTypeIds` (`@reactions/db`), the types that are priced and named (core migration 0012)                                                                                    |
| `manufacturing_blueprints`                               | Published manufacturing blueprints that take a tracked material other than a reaction product (ships, modules, ammunition, …), without the fuel block blueprints. Columns: name, product, product name and the product's industry target filters (`product_filters_json`). Each SDE import replaces the rows. They are not in KV `dataset:v1`, because there are thousands of rows. The tracking sync, the ledger rebuild and the web read them (core migration 0013) |
| `manufacturing_blueprint_materials`                      | Those tracked materials of each `manufacturing_blueprints` row, per run at base. This is what the jobs of the blueprint consume. The SDE import replaces them with that row (core migration 0013)                                                                                                                                                                                                                                                                     |
| `market_hubs`                                            | NPC hubs (Jita 4-4, Amarr, Perimeter, Dodixie, Rens, Hek) and structure hubs, with visibility and share status                                                                                                                                                                                                                                                                                                                                                        |
| `latest_prices`                                          | Current buy/sell, 5 % averages, volumes and source (`esi`, `esi_structure`, `fuzzwork`) per hub and type                                                                                                                                                                                                                                                                                                                                                              |
| `adjusted_prices`, `cost_indices`                        | ESI adjusted prices and system cost indices                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `market_stats`                                           | Per region and type: 30-day and 7-day average daily volume, 5-day and 30-day average price                                                                                                                                                                                                                                                                                                                                                                            |
| `users`, `user_sessions`, `characters`                   | Accounts, sessions (hashed tokens) and characters. A character has scopes, an encrypted refresh token, and its corporation and alliance (daily cron step)                                                                                                                                                                                                                                                                                                             |
| `planner_plans`                                          | Planner plans saved to the account, at most 20 each (`MAX_ACCOUNT_PLANS`). A row has the plan id (a UUID from the browser), the name, the state as a share code and a `revision` that every save raises (core migration 0016)                                                                                                                                                                                                                                         |
| `structure_links`                                        | Which account linked which structure through which character, and whether the user asked to share it                                                                                                                                                                                                                                                                                                                                                                  |
| `inventory_sources`                                      | Connections per account: a character or corporation owner, the preferred reading character, division names and sync status (core migration 0007). Core migration 0010 added the Inventory and Profit tracking switches (`inventory_enabled`, `tracking_enabled`), the tracking sync status columns (`tracking_*`), and the counted corporation wallet divisions and their names (`wallet_divisions_json`, `wallet_names_json`)                                        |
| `inventory_source_readers`                               | Reader pool of each corporation source. These are the account's characters that the user added as readers ("<Corporation> via <Character>"), with the time they were added (core migration 0009)                                                                                                                                                                                                                                                                      |
| `inventory_locations`, `inventory_items`                 | Per source: stations and structures holding relevant assets, and quantities per location, bucket and type. The buckets are `hangar`, `deliveries`, `div1` to `div7`, and `jobs` for formulas installed in reaction jobs                                                                                                                                                                                                                                               |
| `inventory_selection`                                    | Per source: the location buckets the account counts as stock                                                                                                                                                                                                                                                                                                                                                                                                          |
| `tracking_streams`                                       | Status, cursor, ESI `Expires` and last error per connection and stream. The streams are `jobs`, `transactions`, `journal`, `orders`, `contracts` and `blueprints`. Corporations have `transactions:<n>` and `journal:<n>` per wallet division (core migration 0010)                                                                                                                                                                                                   |
| `tracked_jobs`                                           | Reaction jobs read from ESI, per account and job id. Also the manufacturing jobs (`activity_id` 1) whose blueprint uses reaction products, makes a fuel block or consumes another tracked material (`manufacturing_blueprints`). Each row has the blueprint item (`blueprint_id`). Manufacturing rows also have its ME, read from the owner's blueprints (`blueprint_me`, null = not read; core migration 0011)                                                       |
| `tracked_facilities`                                     | Per account, the facilities of its jobs as EVE describes them (core migration 0011). The tracking sync's lookups give the kind (`structure`, `station`, `unknown` = lookup refused or failed), name, system and type (`checked_at`, `next_check_at`). The inventory sync reads the installed rigs from corporation assets (`rigs_json`, null = not read; `rigs_read_at`)                                                                                              |
| `manual_entries`                                         | Purchases the user entered on the Ledger tab (date, type, quantity, unit price, note; core migration 0011)                                                                                                                                                                                                                                                                                                                                                            |
| `tracked_transactions`, `tracked_journal`                | Per account, the wallet transactions of tracked types (`trackedTypeIds`) and the journal rows of the tracked ref types. Corporation rows have their wallet division                                                                                                                                                                                                                                                                                                   |
| `tracked_orders`                                         | Open and historical market orders, per account                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `tracked_contracts`, `tracked_contract_items`            | Finished item exchange contracts with every item, their Janice code and stored appraisal                                                                                                                                                                                                                                                                                                                                                                              |
| `price_corrections`                                      | Unit prices the user corrected (transaction, contract item or job input). Rebuilds and syncs keep them                                                                                                                                                                                                                                                                                                                                                                |
| `ledger_lots`, `ledger_uses`                             | Ledger results: FIFO lots (origin, unit cost, price source) and what used them (reaction or fuel block job, sale, manufacturing job). A `manufacturing` use also stores what one unit counted for (`unit_value`). A `consumed` use is another tracked material that a manufacturing job took. It is a quantity only, with `unit_value` null                                                                                                                           |
| `job_results`                                            | Ledger results per reaction job and fuel block job: input and job cost, output, sold, used, manufactured (quantity and value) and unsold quantities, unit cost, realized profit, flags                                                                                                                                                                                                                                                                                |
| `ledger_prices`, `ledger_unallocated_fees`               | Ledger results: every priced trade and contract item with its price source, and the broker fee rows that no order used                                                                                                                                                                                                                                                                                                                                                |
| `users.tracking_json`, `ledger_state`                    | `users.tracking_json` has the tracking settings: contract price rule, the structure type and rigs of each facility where EVE could not tell them, assumed blueprint ME, how manufacturing use counts, and default period. `ledger_state` has the last ledger rebuild and the `dirty` flag per account                                                                                                                                                                 |
| `job_runs`                                               | One row per job run: kind, status (`running`, `ok`, `partial`, `failed`), detail JSON, and for workflows the step in progress (`progress_json`, `progress_at`)                                                                                                                                                                                                                                                                                                        |
| `http_cache`                                             | ETag and expiry of conditional ESI/SDE requests                                                                                                                                                                                                                                                                                                                                                                                                                       |

### History (`reactions-history`)

| Table                  | Contents                                                                                         | Kept                               |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `price_snapshots`      | Per hub and type, the first refresh of each UTC day and every later refresh that changed a value | 90 days (after archive and rollup) |
| `price_daily`          | Daily average, close, low and high per hub and type                                              | Forever                            |
| `esi_market_history`   | ESI regional daily history (average, high, low, volume, orders)                                  | Forever                            |
| `adjusted_price_daily` | Daily copy of adjusted prices                                                                    | Forever                            |
| `cost_index_daily`     | Daily copy of reaction cost indices                                                              | Forever                            |
| `archive_manifest`     | Per day: number and size of R2 price archives                                                    | Forever                            |

## KV keys (`CACHE`)

| Key                       | Written by                                                                                    | Contents                                                                                                                                                                                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dataset:v1`              | SDE sync                                                                                      | The normalized dataset: reactions, types, constants, manufacturing blueprints and industry bonus data. The dataset lists the blueprints using reaction products with only those materials. It lists the fuel block blueprints (`makes: 'material'`) with every material |
| `market:v1`               | Price refresh, adjusted price and cost index cron steps, `UpdaterRpc.publishMarketSnapshot()` | `MarketSnapshot`: public enabled hubs, `[buy, sell, buyVolume, sellVolume]` per hub and type, adjusted prices, update times                                                                                                                                             |
| `esi:online:<YYYY-MM-DD>` | ESI downtime gate (`apps/updater/src/esi-downtime.ts`)                                        | When (unix ms) the first `/status` check found the server back after that day's downtime. The key expires after 2 days                                                                                                                                                  |

The updater never writes private structure hubs to KV. The web reads their prices from D1 for the linked users only.

## R2 layout (`reactions-archive`)

| Key                                                              | Contents                                                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `prices/raw/YYYY/MM/DD/<snapshotAt>.json.gz`                     | All price rows of one refresh (all hubs, private included), gzipped JSON                                                                         |
| `sde/<build>/dataset.json`                                       | Parsed SDE build, read by the later SDE sync steps                                                                                               |
| `inventory-staging/<instanceId>/<page>.json`, `jobs-<page>.json` | Asset and industry job pages of one running inventory sync. Its `write` step deletes them. A bucket lifecycle rule deletes leftovers after 1 day |

Only the updater binds the bucket. The bucket is private and nothing serves it publicly.

## Price and history pipeline

### Cron steps (every 10 minutes)

Each step runs in isolation and logs one line `[scheduled] <step>: <outcome>`. Job runs log their start (with cron, manual or retry) and end as `[job] …`. Every workflow step logs its start, duration and result as `[<run id>] step n/total <name>: …`. `StepTracker` in `apps/updater/src/progress.ts` writes those lines, and it also writes the step into `job_runs.progress_json`.

1. `adjusted-prices`: when the cached `/markets/prices` response has expired, the step sends a conditional GET. On new data it upserts `adjusted_prices` for tracked types and republishes `market:v1`.
2. `cost-indices`: the step does the same for `/industry/systems` into `cost_indices`.
3. `prices`: the step first settles stale `running` price runs. Then it starts `reactions-price-refresh` instance `prices-<slot>` when the latest run started at least 30 minutes ago (`PRICE_REFRESH_MINUTES`). A failed run does not delay the next one.
4. `sde-check`: once per hour (minutes 0 to 9) the step sends a conditional GET for the SDE `latest.jsonl`. A newer build starts `reactions-sde-sync` instance `sde-<build>`.
5. `daily`: from 11:20 UTC, once the first SDE import exists, the step starts `reactions-daily` instance `daily-<today>` once per day.
   - When the day's latest run failed (`job_runs` status `failed`), the next tick starts `daily-<today>-retry-<n>`, up to 3 runs a day (`DAILY_MAX_TRIES`).
   - Before the first import it logs `skipped (no SDE imported yet)`.
6. `affiliations`: once a day the step looks up the corporation and alliance of every character of an account seen in the last 30 days (`AFFILIATION_ACTIVE_DAYS`).
   - It runs on the first tick from 12:20 UTC (after downtime) whose UTC day has no `ok` or `partial` run from 12:20 on and none still running (`AFFILIATION_RUN_STALE_MINUTES`, 15). When a run failed, or ESI's downtime made the cron skip the day's 12:20 tick, the next tick tries again. A manual run from 12:20 on counts as the day's run.
   - It calls public ESI `POST /characters/affiliation` and `POST /universe/names` with up to 100 ids per request (`ESI_BULK_CHUNK`), and writes the results to `characters` in one statement.
   - Characters in a chunk ESI refuses keep their previous values. When ESI does not resolve a name, the stored name stays while the id is unchanged.
   - A new character has no corporation until the next daily run.
7. `inventory`: on every tick, the step marks inventory syncs `running` for more than 15 minutes (`INVENTORY_RUN_STALE_MINUTES`) as `error` ("sync did not finish").
   - From 12:00 UTC (`INVENTORY_DAILY_MINUTE_UTC`, after downtime) it then starts up to 100 syncs per tick (`INVENTORY_SYNCS_PER_TICK`), least recently attempted first. They are `reactions-inventory-sync` instances `inventory-<sourceId>-<date>`.
   - It picks sources that are not `running` or `denied`, that were not attempted since today 12:00 UTC, whose account was seen in the last 30 days (`PRIVATE_HUB_ACTIVE_DAYS`) and whose ESI data has expired (`data_expires_at` empty or past). A source whose data has not expired takes no slot. It starts on a later tick, once the data has expired.
   - A tick that starts syncs records one `job_runs` row (kind `inventory`, detail `started`, `skipped`, `busy`). The syncs themselves are not job runs. Their outcome is stored on the source.
8. `tracking` (`apps/updater/src/cron/tracking.ts`): on every tick, the step marks tracking syncs `running` for more than 15 minutes (`TRACKING_RUN_STALE_MINUTES`) as `error` ("sync did not finish").
   - Then it starts up to 100 syncs (`TRACKING_SYNCS_PER_TICK`), least recently attempted first. They are `reactions-tracking-sync` instances `tracking-<sourceId>-<ms>`.
   - It picks connections with tracking on that are not `running` or `denied`, whose account was seen in the last 30 days (`PRIVATE_HUB_ACTIVE_DAYS`) and that were last attempted at least 60 minutes ago (`TRACKING_MIN_INTERVAL_MINUTES`). The connection must also have a counted stream whose `expires_at` is empty or past, or no stream yet.
   - Counted streams (`countedStreams` in `packages/db/src/tracking-streams.ts`, which also has the rule as SQL and the rule for wallet divisions; both apps use it) are the personal ones. For a corporation they are `jobs`, `orders`, `contracts` and the `transactions:<n>`/`journal:<n>` of its counted wallet divisions. `blueprints`, `divisions` and `affiliations` never make a connection due.
   - Then it rebuilds up to 10 dirty ledgers (`TRACKING_LEDGERS_PER_TICK`).
   - A tick that found due connections or rebuilt ledgers records one `job_runs` row (kind `tracking`, counts `started`, `skipped`, `busy`, `ledgersRebuilt`, `ledgersFailed`). The row is `partial` when a rebuild failed. The syncs themselves are not job runs. Their outcome is stored on the connection and its streams.

A gate stops ESI requests during ESI's daily downtime. Every updater ESI request goes through `esiClient` (`apps/updater/src/http.ts`), which checks the gate (`esiAvailable` in `apps/updater/src/esi-downtime.ts`) before each attempt.

- From 10:55 UTC the updater sends no request. From 11:00 UTC one `GET /status` per minute and isolate (`fetchServerStatus`, not gated) decides when ESI is back.
- ESI is back when `/status` shows more than 100 players (`ESI_ONLINE_MIN_PLAYERS`), no VIP mode, and a `start_time` after 10:55 UTC that day. The start time matters because the server shutting down at 11:00 still reports its players.
- From 12:00 UTC (`ESI_RESTART_WAIVED_MINUTE_UTC`) the start time is not required, so the gate opens again on a day without a restart.
- The updater keeps the confirmation per UTC day in the isolate and in KV `esi:online:<date>`.
- A closed gate throws `EsiDowntimeError` (`packages/eve/src/esi.ts`) without a request. Callers rethrow it and do not count it as an ESI failure, so it causes no Fuzzwork fallback, no failed type, and no `error` stream or source.
- While the gate is closed the cron skips every ESI step (`skipped (ESI downtime)`). `sde-check` still runs.
- A workflow step that hits the closed gate ends with a wait marker instead of failing, so it keeps its retries. `StepTracker` sleeps 2 minutes (`ESI_DOWNTIME_WAIT`) and runs the body again as step `<name> (after ESI downtime <n>)`. It does this up to 45 times (`ESI_DOWNTIME_MAX_WAITS`, about 90 minutes). Then the step fails as usual.
- Manual inline runs (adjusted prices, cost indices, affiliations) answer "ESI is in its daily downtime (from 10:55 UTC until the server is back). Try again later."

Staleness limits count only active time. The price run limit (25 minutes) and the inventory and tracking sync limits (15 minutes) leave out the part of a run that fell in today's or yesterday's downtime window. That window runs from 10:55 UTC until the confirmation time in `esi:online:<date>`, or until now while unconfirmed.

- `esiPausedMs` gives the paused part of a run for the price check.
- `esiActiveCutoff` gives the `started_at` cutoff for the sync settle statements. It walks back from now and skips the windows.
- Example: a run started at 10:50, with ESI back at 11:08, is stale from 11:18 (15 minutes) or 11:28 (25 minutes), not at 11:05 or 11:15.

### PriceRefreshWorkflow

- `plan`: lists the enabled NPC hubs grouped by region, and the structure hubs due for a refresh. Those are the public ones, and the private ones with a linked user seen in the last 30 days.
- `region-<id>`: fetches the ESI region orders for every tracked type (6 concurrent requests) and aggregates them per hub (station by location, Perimeter by system). When a type fails, or the step skips it because the ESI guard has tripped, its price comes from Fuzzwork (`source = fuzzwork`).
- `structure-<hubId>`: tries the linked characters (valid token with the structure scopes) until one can read the market. When all fail, public hubs fall back to Fuzzwork and private hubs keep their previous prices. The step skips a hub deleted after the `plan` step.
- `publish`: writes KV `market:v1` and the R2 archive, and sets `job_runs` to `ok`, or to `partial` when any price came from Fuzzwork or is missing.

### DailyWorkflow

- `history-<regionId>`: fetches ESI `/markets/{region}/history` for every tracked non-formula type. It inserts only days newer than the stored maximum. The first run stores the full history ESI returns. Then the step recomputes `market_stats`.
  - A type stays missing after an ESI error, or when the step skips it because the ESI error limit runs low (fewer than 20 errors left, or 420/429).
  - Steps `history-<regionId>-retry-<n>` retry those types after workflow sleeps of 2, 5 and 15 minutes (`HISTORY_RETRY_WAITS`). Each round fetches only the types still missing.
  - The run is `partial` only when types are still missing after the last round (`failedTypeIds` per region in the result). When a whole run misses a type, the next day's run fetches its days.
- `rollup-days`: lists the days to roll up and verify. They are the days from the day after the newest `archive_manifest` date to yesterday, at most 90 days back and never before the oldest snapshot. The next run therefore also covers the days of a missed daily run.
- `rollup-prices`: writes `price_daily` of those days from `price_snapshots`.
- `rollup-indices`: writes today's `adjusted_price_daily` and `cost_index_daily`.
- `archive-verify`: counts those days' R2 archives into `archive_manifest`.
- `retention`: deletes `price_snapshots` older than 90 days for days that are rolled up. A refresh of such a day has no R2 archive when its run failed before `publish`. The step first archives that refresh from the day's snapshot rows, so every refresh keeps its R2 copy.
- `prune`: deletes expired `user_sessions` rows and finished `job_runs` rows older than 90 days (`JOB_RUN_RETENTION_DAYS`). Running rows stay.

### Market history import (HistoryBackfillWorkflow)

Only `/admin` starts this workflow (Market history import, **Import now**). For every tracked non-formula type it requests `https://market.coalition.space/api/v1/history-aggregate/{type_id}` from 2025-02-01 to today. One request covers all regions. The workflow sends 3 concurrent requests and handles 25 types per step.

Per hub region and type it replaces the stored `esi_market_history` rows inside the returned date range. It keeps newer ESI days and the regions the mirror lacks. Then it recomputes `market_stats` per region.

### SdeSyncWorkflow

- `download-parse`: downloads the game client industry data from Hoboleaks (`https://sde.hoboleaks.space/tq/industrymodifiersources.json` and `industrytargetfilters.json`), then the SDE archive. It stream-parses the archive and validates that there are at least 100 reactions, all constants and at least one industry rig and structure. Then it stores the dataset in R2.
- `write-reference`: writes `types`, `regions` and `systems`.
- `write-reactions`: replaces the reaction tables, `material_blueprint_materials`, `manufacturing_blueprints` and `manufacturing_blueprint_materials` in one batch.
- `publish`: writes KV `dataset:v1` and `sde_state`.

A failed Hoboleaks request (HTTP error, 60 s timeout, unexpected shape) fails the step like a failed archive download. The step retries, then the import fails and the published dataset stays.

`Dataset.industry` (`buildIndustryData` in `@reactions/sde`) joins the SDE dogma with the industry data:

- `filters`: the target filters, which are product group and category ids.
- `rigs`: every published rig with a manufacturing or reaction material bonus.
  - A Hoboleaks entry names the structure attribute the rig modifies. The rig's dogma effect that modifies that attribute gives the value (a `PostPercent` of −2.4 becomes 0.024).
  - Each rig lists its bonuses per target filter. `null` means every product.
  - Each rig has its rig size and the structure groups it fits, from `canFitShipGroupNN`.
  - Each rig has hi/low/null security multipliers. An absent one is 1. Wormhole uses the nullsec one.
- `structures`: every published structure with such a bonus that the industry data lists for those activities, and every published structure of a group that such a rig fits (Athanor, Tatara, citadels).
  - The bonus comes from the structure's own attribute (0.99 on Raitaru, Azbel and Sotiyo is a 1 % bonus).
  - Each structure has its rig size and slots (`upgradeSlotsLeft`).
- `productFilters`: the filter ids of every reaction product and manufacturing blueprint product.

When a bonus value cannot be derived, the import skips the bonus with warning `UNDERIVED_INDUSTRY_BONUS:<type>:<activity>:<attribute>` (`sde_state.warnings_json`).

### InventorySyncWorkflow

This workflow reads one `inventory_sources` row from ESI (params `{ sourceId, trigger: 'manual' | 'daily' }`). It passes asset pages (`inventory-staging/<instanceId>/<page>.json`) and industry job pages (`jobs-<page>.json`) between steps through R2. Step results are counts and names only.

A step gets its access tokens from the issuing SSO app (`apps/updater/src/tokens.ts`, shared with the structure price step). A later step of the same run reuses a token that stays valid for at least another minute (`withRunTokens`). `invalid_grant`, HTTP 401 and undecryptable tokens mark the character `token_status = 'invalid'`. The updater stores the rotated refresh token.

- `prepare`: claims the source when the trigger did not, picks the reader, and reads page 1 of the assets and of the industry jobs.
  - Personal sources: when the scopes lack `assets`, the source becomes `denied`. When asset page 1 answers 403, the source becomes `denied` (access revoked) and the step deletes the items.
  - Corporation sources are read only by their reader pool. The pool is `inventory_source_readers` joined to `characters` of the source's own account, so a stray row never uses another account's token. The step never uses characters outside the pool.
  - The preferred reader (`character_id`, the one that last worked) comes first, then the others in the order they were added.
  - One bulk `POST /characters/affiliation` looks up the pool members. The step writes the result back to `characters` like the affiliations job.
  - The step tries the readers in order. It skips a reader, with a note, in these cases:
    - The reader lacks Corporation assets.
    - The reader is not in the corporation, because the character left. The step sends no ESI asset call for it.
    - The reader's token is invalid or cannot be refreshed.
    - Asset page 1 answers 403 (no Director role).
  - The first reader whose page 1 succeeds reads the whole sync and becomes `character_id`. The `ok` source keeps the notes on skipped readers in `last_error`.
  - When no reader works, the source becomes `denied` ("No character can read <corporation>: <reason>; <reason>") and the step deletes the items. When a reader's refresh failed for a transient reason, the step retries instead.
  - Readers are a fallback only. The sync must not ask ESI before its `Expires` time, so it never rotates characters to get fresher data.
  - More than 500 pages (`INVENTORY_MAX_PAGES`) end the sync as `error` ("too many assets").
  - Then the step reads and stages page 1 of the industry jobs with the same reader. It calls `GET /characters/{id}/industry/jobs`, or `GET /corporations/{id}/industry/jobs`, which needs the Factory Manager role.
  - A jobs 403 skips the jobs, and the step tries no other reader for them. The sync goes on and ends `ok` with the note "Industry jobs not readable: <character> needs the Factory Manager role" in `last_error`. Other job failures fail the sync like an asset page.
- `pages-<k>`: reads 10 further asset pages per step (`INVENTORY_PAGES_PER_STEP`) and stages them the same way. Every page must answer page 1's `Last-Modified`. A different value means that ESI refreshed the assets during the sync. A page of a newer ESI snapshot would mix two inventories, so it ends the sync as `error` at once, without step retries, with "ESI updated the assets during the sync. The next sync tries again." The source keeps its previous items.
- `jobs`: runs only when the corporation jobs have more than one page. It reads pages 2 onwards and stages them the same way. They must match job page 1's `Last-Modified` in the same way ("ESI updated the industry jobs during the sync. …").
- `names`: resolves the staged rows and looks up the locations without a name.
  - The step uses `resolveInventory` with `inventoryTypeIds` of KV `dataset:v1`, plus `jobsInventory` for the jobs.
  - Every active, paused or ready reaction job counts its formula once in bucket `jobs` at the job's station or structure. ESI reports reaction jobs as `activity_id` 9. The step also accepts the SDE's 11.
  - It looks up stations through public ESI, and structures with the token. A structure without docking access gets kind `unknown`, and the next sync retries it.
  - For corporations it also reads the hangar division names. When that fails, the stored ones stay.
- `write`: does all of the following in one D1 batch, then deletes the staged pages.
  - It replaces the source's `inventory_items` and upserts `inventory_locations`, with one `json_each` statement per 2,000 rows. The deletes take the kept keys in JSON arrays of 10,000, because D1 caps a bound value at 2 MB.
  - It deletes locations that are no longer in the assets or jobs. Locations with `inventory_selection` rows stay with their selections.
  - It sets the source `ok` with these columns:
    - `last_synced_at`
    - `data_as_of`: ESI `Last-Modified` of the assets.
    - `data_expires_at`: ESI `Expires`.
    - `character_id`: the reader that worked, unless the user took it out of the pool during the sync.
    - `item_count`: the number of item rows.
    - `last_error`: the reader and jobs notes joined with "; ", or NULL.
  - For corporations, when the dataset has industry data, it stores the rigs of the corporation's own structures in the account's `tracked_facilities` (`fittedStructures` in `@reactions/eve`).
    - A structure of `Dataset.industry.structures` is an asset in space (`location_type` `solar_system`) whose `item_id` is the structure id. Its rigs are the assets located in it with flag `RigSlot0` to `RigSlot7`. Only rigs of `Dataset.industry.rigs` count.
    - What the assets show replaces each structure's `rigs_json` (`[]` when it has none of those rigs any more). The step also sets `rigs_read_at`.
    - Type and system fill a row that has none. A new row has kind `structure`.
    - When the rigs, type or system changed for a structure where one of the account's jobs ran, the step marks the ledger dirty.
    - Storing the rigs does not affect the inventory tables.

Any other failure (after the step retries) sets the source `error` with `last_error` and keeps the previous items. The workflow deletes the staged pages.

A successful sync stores `data_expires_at` (ESI `Expires` of asset page 1, core migration 0008). Before that time:

- `Sync now` on `/account/connections` answers "ESI has no newer data for <owner> before <time> UTC." without calling the updater.
- `UpdaterRpc.triggerInventorySync` refuses with `{ notBefore }`.
- The daily pass leaves the source out.

Only one sync runs per source. The RPC, the cron pass and a workflow started without a claim all use `claimInventorySource` (`apps/updater/src/inventory.ts`). It does two things in one transaction:

1. It marks a stale `running` row (`sync_started_at` 15 or more minutes ago) as `error` ("sync did not finish").
2. It sets `running`, `run_id`, `sync_started_at` and `last_attempt_at`. It does not do this while the source is still `running` or, for the RPC and the pass, while its `data_expires_at` is in the future.

When the instance of a claim cannot be created, the updater releases the claim as `error`. Every step checks that its run still holds the source (`run_id`), so a superseded run stops without writing.

These RPC methods start inventory syncs:

- `UpdaterRpc.triggerInventorySync(sourceId)` starts `inventory-<sourceId>-manual-<ms>` or answers `{ busy: true }` or `{ notBefore }`.
- `UpdaterRpc.triggerInventoryPass()` (`/admin` Inventory sync **Sync now**) runs the cron pass now as run `inventory-manual-<ms>`. It ignores the 12:00 UTC gate and today's attempts. It still skips `running` and `denied` sources, sources whose ESI data has not expired and inactive accounts. It starts at most 100 syncs, with instances `inventory-<sourceId>-manual-<ms>`.

Reader pools are per account. A pool row only ever links a source to a character of the same account, and every write path checks this in SQL.

"Add a connection" (`/account/connections`) has two groups:

- "Personal assets" lists "<Character>: personal assets" for characters with Personal assets whose assets are not a source yet.
- "Corporation assets" lists "<Corporation> via <Character>" for every character with Corporation assets that is not in the pool of the account's source for its corporation.

The page takes each such character's corporation from `characters.corporation_id`/`corporation_name`. Without a stored one it sends one public ESI bulk lookup (`/characters/affiliation` + `/universe/names`) and writes the result back to `characters`. When ESI cannot place a character, the page lists it disabled as "<Character> (corporation unknown)".

- When the user chooses a corporation the account has no source for, the page creates the source and starts a sync. That character becomes the preferred reader and only pool member.
- When the user chooses a corporation the account already has, the page adds the character to that pool without a sync or an ESI asset call ("<Character> will also be used to read <Corporation>."). Another account's source of the same corporation never counts.
- At the source limit the page offers only pool joins.

The connection card on `/account/connections` shows "Read with <preferred>" and "Also: <other pool members>". "Change readers…" posts `?/removeReader` (`sourceId`, `characterId`) per pool member while the pool has more than one. When the user takes out the preferred reader, another pool member becomes the preferred reader. The user cannot remove the last member and removes the source instead.

Removing a character (`removeCharacter`, also on an owner-hash change) deletes its pool rows (cascade). Before that, each corporation source that prefers the character gets another member of that source's pool as its preferred reader. Members with a working token and known membership come first, then the order added decides. When the pool has no other member, the cascade also deletes the source.

### TrackingSyncWorkflow

This workflow (`apps/updater/src/workflows/tracking-sync.ts`) reads one profit tracking connection from ESI. A connection is an `inventory_sources` row with `tracking_enabled = 1`. The params are `{ sourceId, trigger: 'manual' | 'hourly' }` and the instance is `tracking-<sourceId>-<ms>`. Each step refreshes its tokens like the inventory sync. A token that can no longer be refreshed ends the sync `error` with the token sentence.

- Claims (`apps/updater/src/tracking.ts`): only one sync runs per connection. `claimTrackingSource` first marks a `running` sync started 15 or more minutes ago as `error` ("sync did not finish"). Then it sets `tracking_status = 'running'`, `tracking_run_id`, `tracking_started_at` and `tracking_last_attempt_at`. When the claimed instance id was already used, the sync ends `error` with "This sync had already run. The next sync tries again.". The claim refuses with one of these answers:
  - `busy`: a sync is running.
  - `missing`: no such connection exists, or tracking is off.
  - `{ notBefore }`: every stream is still fresh. The value is the earliest stream `expires_at`. Only the RPC and the cron get this answer. The updater must not ask ESI before its `Expires`.
- Streams (`countedStreams`): each stream has a `tracking_streams` row (status, cursor, `expires_at`, `last_synced_at`, `last_error`).
  - A personal connection has `jobs`, `transactions`, `journal`, `orders` and `contracts`.
  - A corporation has `jobs`, `orders` and `contracts`, plus `transactions:<n>` and `journal:<n>` for each counted wallet division n (`wallet_divisions_json`, null means all seven).
  - The `blueprints` stream is not among them. Its row exists only after a sync has read it once. It is due only with `jobs` or while a manufacturing job waits for its blueprint's ME. It never makes a connection due for the cron or the claim on its own.
  - Two more rows are requests, not streams: `divisions` (the corporation's `/corporations/{id}/divisions`) and `affiliations` (the reader pool's `POST /characters/affiliation`). They store only the `Expires` of their last answer, so the sync does not repeat either request before then. They never make a connection due either.
- `prepare`: claims the connection when the trigger did not, creates missing stream rows and picks the due streams (no row, or `expires_at` empty or past). When none is due, the sync ends `fresh` without any request. Then the step picks the reader:
  - A personal connection reads with its character, which needs Profit tracking. Without it the connection is `denied` with "<Character> has not allowed Profit tracking".
  - A corporation reads with its reader pool, as the inventory sync does: the preferred reader first, then the others in the order added. One bulk affiliation lookup shows who is in the corporation. The step does not repeat it before its `Expires` in the `affiliations` row. Until then the stored `characters.corporation_id` decides who is in the corporation.
  - The step skips a reader, with a note, when it has not allowed Corporation profit tracking, is not in the corporation, has an invalid token or its token could not be refreshed.
  - With no usable reader the connection is `denied` with "No character can read <owner>: <notes>". For an empty pool the note is "no character is set to read it". When a refresh failed for another reason, the step retries instead.
- `stream-<name>`: one step per due stream, with an access token that is new or reused from an earlier step of the run.
  - `jobs`: reads reaction jobs and manufacturing jobs, completed ones included. The manufacturing jobs are those whose blueprint is in the dataset's `manufacturing` list (blueprints using reaction products and the fuel block blueprints) or in `manufacturing_blueprints` (blueprints consuming another tracked material). For corporations it reads up to 50 pages (`TRACKING_MAX_PAGES`). Every row stores `activity_id` and `blueprint_id`. A stored `blueprint_me` stays.
  - `transactions`: walks back with `from_id` to the stored cursor, at most 50 pages (`TRACKING_TX_MAX_PAGES`). It stores tracked types only (`trackedTypeIds` of KV `dataset:v1`). A personal stream leaves out trades made for a corporation.
  - `journal`: reads pages from 1 until a page reaches the cursor, at most 50. It stores tracked ref types only.
  - `orders`: reads open orders plus order history. A personal stream leaves out corporation orders.
  - `contracts`: reads every contract page. For finished item exchanges not stored yet it fetches the items, at most 50 per step (`TRACKING_CONTRACT_ITEMS_PER_STEP`). It stores each with every item and the first Janice code of the title. When a contract's code is already appraised, the step copies the stored appraisal.
  - `blueprints`: runs last. It covers the connection's manufacturing jobs, fuel block jobs included, that are active, paused or ready with `blueprint_me` null. It reads blueprint pages from 1 until it found every wanted `blueprint_id` or reached the last page, at most 50. Their `material_efficiency` becomes the jobs' `blueprint_me`. With no such job the step makes no request and changes nothing.
  - A stream step stores the newest id as cursor. As `expires_at` it stores the latest ESI `Expires` of the pages it read. For orders this is the later of the open orders and the history.
  - Page-cap rule: when the page cap cuts off a transactions or journal walk, or a contracts step has items left, the step keeps the old cursor but still stores that `Expires`. The next sync after that time continues. It ignores stored rows and leaves no gap.
- A 403 on a stream marks only that stream `denied`. The others go on. The stream's `last_error` depends on the stream. For a corporation it names the role the reader needs:
  - Jobs: "<Character> needs the Factory Manager role".
  - Orders: "<Character> needs the Accountant or Trader role".
  - Transactions and journal: "<Character> needs the Accountant or Junior Accountant role".
  - Blueprints: "<Character> needs the Director role".
  - Contracts and every personal stream: "ESI denied access".
- Other ESI failures ("ESI answered HTTP <status> for <what>. The next sync tries again.") retry the step. After the retries the stream ends `error` and the sync goes on.
- `janice`: runs only with `JANICE_API_KEY` set and the `contracts` stream fetched. It fetches appraisals (`GET /appraisal/{code}`, 15-second timeout, answer shape checked) for the account's stored contracts whose code has none yet.
  - It fetches each code once, at most 20 per sync (`TRACKING_JANICE_PER_STEP`). Codes never tried come first, then failed ones by retry time. It stores the appraisal on every contract with that code.
  - The step logs a failure without the code and stores it in `janice_json` as `{"failures":n,"retryAt":ms}`. It tries the code again after 6 hours (`JANICE_RETRY_MIN_HOURS`). The wait doubles after each failure in a row, up to 30 days (`JANICE_RETRY_MAX_DAYS`).
- `divisions` (corporations only): writes the wallet division names of `/corporations/{id}/divisions` into `wallet_names_json` (`{"2":"Industry"}`). It sends no request before the `Expires` of the last answer. The `divisions` row stores that time, also for a refusal. After any failure the stored names stay.
- `facilities`: looks up the account's job facilities (any connection's `tracked_jobs`) that have no `tracked_facilities` row or whose `next_check_at` passed.
  - It looks up at most 20 per sync (`TRACKING_FACILITY_LOOKUPS_PER_SYNC`). Facilities never looked up come first, then the longest due. Later syncs look up the rest.
  - The step first takes each facility for 15 minutes by moving `next_check_at` in one conditional upsert, so a sync of another connection of the account does not ask ESI again. It sends one request per facility per due time, and never asks again with another character.
  - NPC stations (`isStationId`) use public `/universe/stations/{id}`. Other ids use `/universe/structures/{id}` with the reader's token (`lookUpFacility`).
  - A facility that was found gets kind `station` or `structure`, name, system, type and `checked_at`. Its next lookup is in 30 days (`FACILITY_RECHECK_DAYS`), never before `Expires`.
  - When ESI refused the lookup (403 when the character may not dock, 404) or it failed, the facility gets kind `unknown` and keeps the name, system, type and rigs found before. The retry is after 1 day (`FACILITY_RETRY_MIN_DAYS`). The wait doubles after each failure in a row, up to 30 days. The retry is never before `Expires`.
  - Without a token (its refresh failed) the step looks up only stations.
  - The step logs its own failure and the sync goes on. It does not change stream statuses, and facilities never make a connection due.
- `ledger`: rebuilds the account's ledger when that is due (`ledgerRebuildDue`, see "Ledger rebuild" below). The step logs a failed rebuild and marks the ledger dirty for the cron. Then the connection ends `ok` (`tracking_synced_at` is now, `tracking_last_error` is the reader notes or NULL). It ends `error` with the first stream's message when every fetched stream failed.

A failure outside the stream steps ends the sync `error`. The error text is the sentence the step threw on purpose (ESI, reader and token sentences), else "Something went wrong on our side. It will be retried.", and the updater logs the cause. When steps had stored rows before the sync stopped, the updater marks the ledger dirty for the cron, because the `ledger` step did not rebuild with them.

The RPC `triggerTrackingSync(sourceId)` answers `{ instanceId }`, `{ busy: true }` or `{ notBefore }`.

### Ledger rebuild

`rebuildLedger(env, userId, now)` (`apps/updater/src/ledger.ts`, row mapping in `ledger-rows.ts`) rebuilds one account's ledger from scratch. The same input always gives the same result. It runs for dirty ledgers in cron step 8, through RPC `rebuildLedger(userId)` after a correction or a settings change, and at the end of a tracking sync when a rebuild is due. A rebuild is due when the ledger is dirty (every write of a sync that changed rows marks it in the same batch) or was never rebuilt, the last rebuild is 24 hours old, or an active or paused job ended since then. The web's `requestLedgerRebuild` marks the ledger dirty before calling the RPC, so the cron rebuilds the ledger after a failed or lost call. A failure answers `{ error: 'unavailable' }`.

- Inputs: all are scoped to the user.
  - The raw `tracked_*` rows of connections with Profit tracking on.
  - `price_corrections`.
  - `users.settings_json` and `users.tracking_json`. Invalid or missing settings mean the defaults.
  - KV `dataset:v1`. Without a dataset the rebuild fails.
- Own parties: every character of the account plus the owner ids of the account's corporation connections. Trades and contracts between own parties are transfers.
- Orders availability: a connection counts as available when its `orders` stream is `ok`. A transaction there without a matching order is an instant trade (no broker fee). Elsewhere a missing order means an estimated broker fee.
- Material modifier per job: comes from the job's facility (`resolveFacility` in `@reactions/engine`).
  - What EVE tells takes precedence (`facilitiesFromEve` in `ledger-rows.ts`). It is the `tracked_facilities` row, with an NPC station as type 0 (no structure bonus) and rigs from corporation assets. The security band is that of the row's system, else of the facility's system in the account's `inventory_locations`.
  - The facility's entry in the tracking settings (`facilities`: `structureTypeId`, `rigs`) fills only what EVE could not tell.
  - The bonus is per product (`facilityMaterialBonus`): the structure's role bonus for the activity × every installed rig that applies, each times the rig's security multiplier for the band (no band means highsec).
  - A rig applies when its bonus targets the activity and its target filter (game client industry data, `Dataset.industry`) matches the job's product. That is the reaction product, or the blueprint's product for manufacturing. A product of `manufacturing_blueprints` takes the filters stored there (`withProductFilters`).
  - Reactions use `jobMaterialModifier`:
    - Structure and rigs known: that bonus.
    - Structure unknown, or no industry data in the dataset: the account profile of the job's reactor with its ME rig. A formula not in the dataset uses the composite profile. The band is the facility's when known (highsec keeps the profile's), else the profile system's.
    - Structure known but rigs not: its role bonus × the profile's ME rig.
  - Manufacturing jobs use `manufacturingMaterialModifier`: the blueprint's ME × the facility bonus. The ME is `blueprint_me`, else `blueprintMe` of the settings for that blueprint, else 10 (`DEFAULT_BLUEPRINT_ME`). Unknown rigs count as no rigs. An unknown structure has no role bonus.
- Reference prices (`apps/updater/src/reference-prices.ts`): come from the contract rule's hub and basis (`buy`, `sell` or `split`).
  - The rebuild uses the rule's hub while the user can still use it, else `jita`. The hub must be enabled, and public or a private structure hub the user has linked.
  - The lookup takes the UTC day asked and then each earlier day, up to 7 days back (`REFERENCE_LOOKBACK_DAYS`). For each day it takes the hub's `price_daily` average, else the hub region's `esi_market_history` average. When no day has a price, it takes the hub's current `latest_prices`.
  - Labels: "Jita 4-4 buy on 2026-10-10", "Jita 4-4 region average on 2026-10-10", "Jita 4-4 buy (current)".
  - Buy prices are the same lookup at the same hub with the basis forced to `buy`. They value job inputs without a purchase and reaction output taken by manufacturing.
  - The rebuild prefetches both for every tracked contract item at its issue day. It also prefetches them at the job's start day for every material of a reaction job, every material of a fuel block job and every reaction-product material of another manufacturing job.
- Tracked types: `trackedTypeIds` of the dataset. They are `inventoryTypeIds` plus the fuel block blueprints and every material of them (`Dataset.manufacturing` entries with `makes: 'material'`).
  - `inventoryTypeIds` is every reaction's formula, materials (including fuel blocks) and product, plus the reprocessed outputs of the Unrefined and Prismaticite products. Inventories and the planner keep `inventoryTypeIds`.
  - The SDE import names and prices the same set as the ledger tracks (`types`). `trackedTypeIds` of `@reactions/db` reads it from the reaction tables and `material_blueprint_materials`.
  - The rebuild still prices trades and contract items of any other type (modules, ships, ...). It writes them to `ledger_prices` with source kind `untracked` ("Not tracked: not used by any reaction or fuel block", `needs_review` 0). They make no lots and no sales, and never need review. The rebuild ignores corrections on them.
  - `manufacturing_blueprints`, outside the dataset, lists the manufacturing blueprints that take a tracked type other than a reaction product (minerals, moon materials, isotopes, …) with those materials. They add no tracked type.
- Market trades: engine `priceTrades`.
  - Sales tax: the `transaction_tax` journal rows of the same wallet (connection and division) at the same second as the sale, shared by that second's sales. Without such rows it is the account's sales tax % ("estimated").
  - Broker fee: the engine matches the transaction to an order of the same wallet, type, side, location and price, issued before it. A buy without such an order takes a buy order of any location, because a ranged buy order fills at the seller's station.
  - The engine divides the order's `brokers_fee` and SCC surcharge (`market_provider_tax`) rows at its `issued` second over its filled units.
  - A matched order without fee rows pays none when the wallet's stored journal reaches from the order's `issued` to the transaction. This is an immediate order, filled when placed, which pays no broker fee. Its journal row is the payment, `market_escrow`, on character and corporation wallets alike. Before the journal reaches that far, the engine estimates the fee.
  - Without a matching order the trade is instant (no fee) when the connection's orders are readable. Otherwise the fee is the account's broker fee % ("estimated").
  - Fee rows that no matched order uses go to `ledger_unallocated_fees` (the Ledger's "Other market fees"). The exception is a row where every order of that wallet issued within 1 s of it is of an untracked type. That is a fee of something the ledger does not track, and it counts nowhere.
  - Example of a source text: "Market sale on <time>: broker fee from the order, sales tax from the journal".
- Contracts: engine `priceContract`, from the user's side.
  - When both sides are own parties, the contract is a transfer. It gets one `ledger_prices` row per tracked item type (or a single row when it moved none) with `transfer` 1, source kind `transfer` and no price. The ledger page reads the other items from `tracked_contract_items`, for the entries it shows: corporations transfer thousands of things no reaction uses, and every row stored here is read again at each rebuild. It makes no lot or sale. A transfer without items gets no row, so the ledger does not list it.
  - ISK in is price − reward when an own party issued it (also as `for_corporation` of an own corporation), and the negative of that when an own party accepted it.
  - Items in only is a purchase. Items out only is a sale. With both, the engine values tracked items at reference prices and marks them for review ("Items went both ways: valued at <label>, check"). It values untracked items at reference prices without review.
  - The engine splits the total over the items (`allocateTotal`, whole cents summing to the total) by the first rule that applies:
    1. No tracked item, so every item is untracked: the engine splits by reference prices when every item has one, else by quantity.
    2. One item type: "Only item type in the contract: exact price".
    3. A Janice appraisal holding every type: "Janice appraisal <code> (<market>, <pricing>, <time>)". Untracked items keep kind `untracked`.
    4. Tracked and untracked items together: each tracked item gets its reference price × `expectedPct` ("Contract with untracked items: valued at <label> × <pct>", source kind `contract_mixed`). When that is more than the total, the engine scales them all down together. A tracked item without a reference price gets 0 and review. The untracked items share what is left.
    5. The contract price rule: the engine splits by reference prices. An implied % within `expectedPct ± tolerancePct` gives "Matches <label> × <pct>". Outside it gives "Outside your rule (<pct> of <label>): check".
    6. Otherwise review: "No reference price for this item: check".
  - A correction of a tracked item keeps its price. The engine splits the rest of the total over the other items.
- Janice link given by the user: the form is under a contract's items on `/profits/ledger` ("Price with a Janice appraisal", `ContractJaniceForm.svelte`).
  - Action `?/contractJanice` takes the fields `ref` (`contract:<contractId>`) and `link`. It is rate limited like the corrections (`lib/server/contract-janice.ts`). It answers 404 when the contract is not the user's. It reads the first Janice link of the text (`parseJaniceCodes`) and answers 400 when there is none.
  - Then it calls RPC `setContractJanice(userId, contractId, code)` (`apps/updater/src/contract-janice.ts`), because the updater holds `JANICE_API_KEY`. The RPC fetches the appraisal (`fetchJaniceAppraisal`), stores `janice_code` and `janice_json` on that contract only, marks the ledger dirty and rebuilds it.
  - On a failure the RPC stores nothing. The failures are `unknown` for a Janice 404, `failed`, and `unavailable` without the key. The page shows each inline.
  - No column marks the choice. A `janice_code` other than the title's first code is the user's (`isUserJanice`). It stays, because the sync never writes a stored contract again (`ON CONFLICT DO NOTHING`) and the `janice` step only fills codes without a valid appraisal.
  - `?/removeContractJanice` works only for a user's code, else it answers 404. It restores the title's code with the appraisal another contract of the account has for it. Without such an appraisal the next `janice` step fetches it. When the title has no code, the contract has none and the contract rule applies. Then the action requests a rebuild (`requestLedgerRebuild`).
- FIFO: engine `buildLedger`. Lots are per type across all places and owners. Events run in time order, with acquisitions before uses at the same time.
  - Purchases entered by hand (`manual_entries`) are lots of origin `manual` (`manual:<entryId>`) at their date and unit price.
  - A reaction job consumes its computed inputs (runs, quantities, material modifier) from the oldest lots acquired before its start. The engine values a shortfall at the buy price at job start ("No purchase found: buy value at job start (<label>)"). When there is no such price, the text is "No purchase found and no buy value at job start (<time>)" and the engine marks the input for review.
  - The job's output becomes a lot at `end_date` with unit cost (input cost + job cost) ÷ output quantity, so the cost of an intermediate counts in later jobs.
  - A cancelled (or reverted) job loses its inputs and its cost. It has no output, and its realized profit is −(input cost + job cost).
  - A fuel block job (manufacturing, `activity_id` 1, of a blueprint with `makes: 'material'`) is a producing job like a reaction. At its start it takes all its blueprint's materials, with the same shortfall rule. The quantities come from `requiredQuantity` with `manufacturingMaterialModifier` (blueprint ME and the facility's manufacturing bonuses). It uses `use_kind` `job` and gets a `job_results` row. Its blocks become a lot (origin `job`) that later reactions use FIFO. It has no sale or profit of its own unless its blocks are sold.
  - Any other manufacturing job takes its blueprint's reaction-product materials (`requiredQuantity` with its modifier) from the oldest lots at its start, whatever happened to the job later. The engine ignores a shortfall, because the stock was not tracked. It realizes the taken units at once, at the buy price of that day (`manufacturingUse: 'buy_value'`, the default) or at their cost (`'zero'`). They count on the reaction job that made them as `manufactured_qty` / `manufactured_value`.
  - At the same start that job takes its blueprint's other tracked materials (`manufacturing_blueprint_materials`, `consumingMaterials` of `runLedger`, same quantity rule) from the oldest lots as a quantity only. The use has `use_kind` `consumed`, with no value, no profit, no job result and no price lookup. The engine ignores a shortfall, with no estimate and nothing on the Missing prices page. Only the batches' remaining units change. Blocks of a fuel block job consumed this way stay in that job's `unsold_qty`, so no job figure changes.
- Results: one D1 batch replaces the user's `ledger_lots`, `ledger_uses`, `job_results`, `ledger_prices` and `ledger_unallocated_fees`.
  - Each insert statement has 500 rows. The delete of rows no longer in the result takes the kept keys in JSON arrays of 10,000, because D1 caps a bound value at 2 MB.
  - The batch sets `rebuilt_at` in `ledger_state` to the time this rebuild loaded its rows. The cron stamps each user with the time it starts that rebuild.
  - When a rebuild that loaded later already stored its results, this rebuild writes nothing.
- Dirty ledgers: `ledger_state.dirty` is 0, 1 or 2.
  - 0 means clean. 1 means a change is waiting (`markLedgerDirty` and the web's `requestLedgerRebuild` set it). 2 means a rebuild loaded that change.
  - The rebuild's load batch turns 1 into 2, and its final upsert clears only 2. A change marked while a rebuild runs therefore stays 1.
  - `rebuildDirtyLedgers` (cron step 8) rebuilds up to 10 per tick with `dirty <> 0`. Waiting changes (1) come before rebuilds that did not finish (2), so a ledger whose rebuild keeps failing never delays the others. Within each group, ledgers never rebuilt come first, then the least recently rebuilt. It skips accounts with a running tracking sync, because that sync rebuilds the ledger at its end.
  - The cron logs a failure, and the ledger stays dirty.
- Which rows count on the web (`apps/web/src/lib/server/tracked-rows.ts`): results stay until the next rebuild, so every query on them applies the conditions of this module. They cover tracking switched on (`trackedSource`, `trackedRef`), prices that count (`countedPrice`: no transfer, no untracked item) and the job kinds (`reactionJob`, `fuelBlockJob`, `ledgerJob`, `fuelBlockLot`).

## Settings model

The settings are a zod schema in `packages/engine/src/settings.ts`. The schema has global values (mode, cycle days, slot allocation, reprocessing yields) and reactor profiles (structure, rigs, system, taxes, skill, market hubs and methods, shipping). Mode `shared` uses one profile. Mode `per_reactor` keeps one each for biochemical (including Molecular-Forged), composite and hybrid.

The app stores only the difference from `DEFAULT_SETTINGS`. The stored value is versioned (`v: 1`) JSON, compressed with deflate-raw and encoded base64url. Decoding is size-bounded. Settings codes may inflate to at most 64 KiB, and planner share codes to at most 512 KiB.

| Where             | Storage                                                                                           | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anonymous visitor | `rc_settings` cookie (HttpOnly, 1 year)                                                           | No cookie at all while settings equal the defaults or after a reset                                                                                                                                                                                                                                                                                                                                                                                                   |
| v2 visitor        | v2's per-setting cookies (`brokers`, `inMarket`, …, `_composite`/`_biochemical`/`_hybrid` copies) | On a page request without `rc_settings`, `apps/web/src/lib/server/legacy-cookies.ts` converts the values that differ from v2's own defaults into `rc_settings`. v2 wrote its defaults on every visit, so they are not the visitor's choices. The conversion skips invalid values one by one and drops `space`, `cycles` and `partner`. Every page request deletes every v2 cookie. An existing `rc_settings` or valid account settings take precedence over v2 values |
| Logged in         | `users.settings_json` (+ `settings_updated_at`)                                                   | Source of truth when logged in. Login rewrites the cookie from it. A first login stores the current cookie settings in the account                                                                                                                                                                                                                                                                                                                                    |
| Share link        | `/settings?import=<encoded>`                                                                      | Shows a preview with the differences highlighted. Only the explicit Apply (POST) changes settings                                                                                                                                                                                                                                                                                                                                                                     |

Other client state is `rc_theme` (dark by default), `rc_views` and the planner's plans (see below).

| Cookie     | Written by                                                                                               | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rc_theme` | The theme toggle (1 year, readable by the page)                                                          | `dark` or `light`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `rc_views` | The reaction lists and home boards, only when the visitor picks something (1 year, readable by the page) | `composite:chain.home-biochemical:single.sort:marginPct-desc` is an example. It has the view per tier section and home board, and one sorting for all lists (`apps/web/src/lib/components/listing/views.ts`). The root layout passes the cookie to the page, so the first HTML shows the picked tab. In the browser the page reads `document.cookie` instead, because a navigation does not load the layout data again. The page ignores unknown values. Saving, resetting or importing settings deletes the cookie when the default view, the default output or "unrefined in chains" changes |

The theme toggle flips the `dark` class of `<html>` in place. `isDark()` (`apps/web/src/lib/theme.svelte.ts`) is a reactive reader of that class, backed by one `createSubscriber` `MutationObserver`. The ApexCharts components (`ProfitChart`, `BatchChart`, `ChartFigure`) read it, so a toggle recreates their charts in the new colours (tooltips included) without a reload.

Planner share links (`/planner?s=<code>`) carry the plan plus the sharer's settings as the same sparse diff (`settings` field). Links without that field, or with invalid settings, use the viewer's settings.

- `/planner` decodes the code on the server and compares the settings after `normalizeSettings`. When they differ from the viewer's, it resolves them like the viewer's own (systems, cost indices, hubs), so the viewer sees the sharer's numbers. Hubs the viewer cannot access fall back to Jita with `HUB_UNAVAILABLE`.
- A notice then offers "Use my settings" (the same plan re-encoded without settings) and "Review these settings" (the `/settings?import=` preview).
- The planner shows an opened share link as an extra plan next to the visitor's own. Its first edit (or "Keep this plan") stores it in the browser. Picking another plan before that closes it.

The planner keeps several named plans open side by side and shows one at a time (`lib/planner/planBook.svelte.ts`, `PlanBar.svelte`). Each plan is stored in one place:

- In the browser: `localStorage` `planner:plans:v1` (`lib/planner/plans.ts`), which every edit writes. The single plan of older releases (`planner:v1`) becomes the first one. `planner:active` holds the plan shown last.
- On the account: only after "Save to account", which moves the plan out of the browser.
  - The page sends edits one second after the last one with `PUT /planner/plans/<id>` (`lib/server/plans.ts`). When the page is hidden or left, it sends them at once. Leaving the page waits for the answer.
  - Each request has the revision it is based on. When another tab or device saved or deleted the plan meanwhile, the answer is 409 and the visitor picks a version. Nothing is overwritten unasked.
  - After a failed save the page keeps the edits, offers "Try again" and asks before the visitor leaves.
  - The page sends the state as a share code, which keeps large pasted lists under the 64 KiB request limit.

## Accounts and ESI feature scopes

- Login (`/auth/login`) uses EVE SSO and asks for no scopes. The browser has the session token in the `rc_session` cookie. D1 stores only its SHA-256 hash. Sessions last 30 days and renew when fewer than 15 days remain.
- An account can hold several characters (`purpose=add_character`).
- The user grants extra permissions per feature (`purpose=feature&feature=<name>`). The character authenticates again, with the feature's scopes added to the ones it already has. `/auth/login` grants only features a page offers (`OFFERED_FEATURES`: `structures`, `assets`, `corp_assets`, `tracking`, `corp_tracking`).
- `/account`'s Permissions dialog (no-JS page `/account/permissions/<id>`) logs a character in again with exactly the chosen features: `purpose=features&characterId=<id>&features=a,b`. The scopes are the union of the features' scopes. No features means no token.
- After that login the callback stores the reduced scopes, and `applyFeatureChange` (`apps/web/src/lib/server/auth/feature-change.ts`) switches off what the removed features controlled:
  - Personal Inventory and Profit tracking.
  - Corporation switches that no pool member can read any more.
  - The character's place in corporation reader pools. When it was the only member, that connection's switches go off.
  - The character's structure links.
- `purpose=feature` (the Allow links) still adds one feature.

The registry is `ESI_FEATURES` in `packages/eve/src/scopes.ts`:

| Feature         | Scopes                                                                                                                                                                                                                                                                                     | Offered in the UI |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| `login`         | none                                                                                                                                                                                                                                                                                       | yes               |
| `structures`    | `esi-markets.structure_markets.v1`, `esi-universe.read_structures.v1`, `esi-search.search_structures.v1`                                                                                                                                                                                   | yes               |
| `assets`        | `esi-assets.read_assets.v1`, `esi-industry.read_character_jobs.v1`, `esi-universe.read_structures.v1`                                                                                                                                                                                      | yes               |
| `corp_assets`   | `esi-assets.read_corporation_assets.v1`, `esi-corporations.read_divisions.v1`, `esi-industry.read_corporation_jobs.v1`, `esi-universe.read_structures.v1`                                                                                                                                  | yes               |
| `tracking`      | `esi-characters.read_blueprints.v1`, `esi-contracts.read_character_contracts.v1`, `esi-industry.read_character_jobs.v1`, `esi-markets.read_character_orders.v1`, `esi-universe.read_structures.v1`, `esi-wallet.read_character_wallet.v1`                                                  | yes               |
| `corp_tracking` | `esi-contracts.read_corporation_contracts.v1`, `esi-corporations.read_blueprints.v1`, `esi-corporations.read_divisions.v1`, `esi-industry.read_corporation_jobs.v1`, `esi-markets.read_corporation_orders.v1`, `esi-universe.read_structures.v1`, `esi-wallet.read_corporation_wallets.v1` | yes               |

`ALL_ESI_SCOPES` (all sixteen scopes) is the scope list to enable on the EVE developer applications. Inventory uses the asset, division and industry job scopes. Profit tracking uses the wallet, contract, market order, industry job and blueprint scopes. A corporation's blueprints need the Director role.

A feature counts as granted only with every one of its scopes. A character granted Profit tracking before the blueprint scopes joined it must therefore grant it again.

Both workers store refresh tokens encrypted with AES-GCM. They share `TOKEN_ENCRYPTION_KEY`, because both refresh and rotate the tokens.

Production and the preview log in with different SSO applications (`EVE_SSO_CLIENT_ID`). Every deployment also holds the other application (`EVE_SSO_EXTRA_CLIENT_ID`/`EVE_SSO_EXTRA_CLIENT_SECRET`).

- A feature grant stores the issuing application in `characters.sso_client_id` (core migration 0005). NULL means the deployment's own application.
- Every refresh (web `getAccessToken`, updater structure step) uses that application's credentials (`ssoCredentialsFor` in `@reactions/eve`).
- When the deployment has no credentials for a token's application, the refresh marks the token invalid with `SSO_APP_UNKNOWN`, without a request.

Admins are the accounts holding a character listed in `ADMIN_CHARACTER_IDS`. `/admin` answers 404 to everyone else. Admin rights follow the character id, so a transferred character keeps them until the list changes.

Users never see SQL, stack traces, internal ids or raw exception text.

- The columns shown on user pages (`characters.last_error`, `inventory_sources.last_error`) receive only sentences from `packages/eve/src/errors.ts`. These are token states, "EVE Online did not answer. It will be retried.", "ESI answered HTTP <status> for …", reader notes, or else "Something went wrong on our side. It will be retried.". The cause goes to the worker logs with `console.error`.
- `market_hubs.last_error` keeps the diagnostic reason per candidate (`character <id>: …`) for `/admin` and `/admin/hubs`, which show it raw.
- User pages render every stored error through `userFacingError` (`@reactions/eve/errors`), which also replaces older raw rows with the generic sentence.
- When EVE has rotated a refresh token, the refresh stores the new one with up to two retries (`retryWrite`). When that still fails, the refresh throws and does not record the database error.

### Analytics identity

The web identifies logged-in visitors in Rybbit (`apps/web/src/lib/analytics.ts`, called from the root layout). The user id is `users.user_id`. `analyticsIdentity()` (`apps/web/src/lib/server/analytics.ts`) builds the traits from the session and the settings. The same two queries that load the session also load `AccountFacts`: account creation time, features granted to any character, and the main character's corporation and alliance.

The traits are:

- `username`/`name`: the main character, which is the account's first character.
- `main_character_id`, `corporation`, `alliance`, `is_admin`, `characters`, `account_created`, `features`, `structure` and `security`.
- `input_hub` and `output_hub`: `structure` for a structure market, never its id.
- `per_reactor`, `slots`, `unrefined` and `custom_settings`.

The web sends per-reactor values that differ as `mixed`. The security band is the only extra lookup (memoised per isolate). The browser sends one identify per login or trait change (`localStorage.rc_analytics_identity`) and clears the id on logout.

The custom events are `multibuy_copy` (`items`), `share_link_copy` (`kind`: settings, planner), `planner_autofill` (`scope`) and `planner_add_target` (`data-rybbit-event` attributes).

Traits are never `null`. Rybbit drops the whole trait update when any value is `null`, while still answering `{"success":true}` (checked on ry.zm.gl, 2026-10-09). `affiliationTraits` in `@reactions/eve`, shared by web and updater, gives these values instead:

- A corporation not looked up yet is `unknown`, and its alliance is `unknown` too.
- The alliance of a character without an alliance is `none`.
- An alliance id whose name was not resolved is `unknown`.

Corporation and alliance come from the `characters` affiliation columns.

- The SSO callback (`handleCallback`, every login purpose) looks up the account's characters that were never looked up (`affiliation_updated_at` null, so new characters). It does this before redirecting, so the first page after a login already sends the right `corporation`/`alliance`.
- That lookup is one public ESI bulk lookup (`lookUpAffiliations` in `apps/web/src/lib/server/affiliations.ts`, `/characters/affiliation` + `/universe/names`), bounded to 3 s with no retries. After an ESI or database failure it writes nothing and the login proceeds. The lookups never throw. Dev logins never call ESI.
- The updater's daily affiliations job (from 12:20 UTC) refreshes the characters of accounts seen in the last 30 days. When a stored affiliation changes, the updater sends the account's new `corporation`/`alliance` traits to Rybbit's identify endpoint (production only). Rybbit is therefore current before the user's next visit.

## Structure markets

1. A logged-in user enables "Structure markets" for a character on `/account` (feature re-auth with the structure scopes).
2. On `/account/structures` the user searches structures the character can see (up to 20 results) and adds one (at most 5 per account). Adding probes the market once, and a 403 refuses the link. Search and add share the per-account limit `ACCOUNT_RATE_LIMITER` with the other account actions (30 per minute in production, 10 in the preview). Over the limit the form answers 429 "Too many requests. Wait a minute and try again.".
3. The structure becomes a private hub `structure-<id>` that only its linked users can use. Prices arrive with the next price refresh.
4. The user may switch on sharing. The hub then becomes `pending` in the `/admin/hubs` review queue. Approve makes it a public hub, which enters `market:v1`. Reject keeps it private.
5. Removing the last link deletes a private hub with its prices and history. It disables a public hub with `last_error = NO_CONTRIBUTOR`.

A settings profile that names a hub the visitor cannot access falls back to Jita 4-4 with the warning `HUB_UNAVAILABLE`.

## Engine (`packages/engine`)

- `calculateReaction(reaction, ctx, { view, outputMode })`: calculates one reaction as a single step (buy inputs) or as a full chain (`view: 'chain'`, intermediates built from raw inputs). It sells the product or its reprocessed materials (`outputMode: 'reprocessed'`). Results contain inputs, outputs, job costs (EIV, cost index, facility tax, SCC), fees, shipping, profit, margin and profit per slot-day, plus warnings.
- Unrefined routes in chains: `unrefined.ts`, setting `unrefinedInChains: 'never' | 'best'` (default `never`, API v2 query parameter of the same name). A chain intermediate that is also a reprocessed output of an Unrefined reaction can be made by that reaction plus reprocessing. These are the 17 composite intermediates.
  - `unrefinedCandidates` picks the types whose route is cheaper or faster per unit, at most `MAX_UNREFINED_CANDIDATES` = 6. It credits byproducts at the better of purchase cost and net sale value.
  - `chooseUnrefined` evaluates every combination of the candidates on the chain exactly as displayed. For a single slot it uses `calculateReaction`. For optimal slots it uses `optimizeChainLines`, with the line count picked per combination.
  - It keeps the combination with strictly higher profit per slot-day. While the chain still loses money, the combination must also lose less per final unit. Otherwise a longer chain would only divide the same loss over more slot-days. Ties keep fewer substitutions. Without a regular profit (missing price) it substitutes nothing.
  - The runs are the fewest unrefined runs whose reprocessed output (`reprocessOutputs` rounding, unrefined yield) covers the need. The target's leftover is chain surplus.
  - Byproducts replace purchases of their type by later jobs (see the order rules below). The engine splits a partly covered purchase. It sells the rest at the output hub with fees and shipping, and the sale counts in profit.
  - The engine memoises choices per `CalcContext`.
  - The result shapes are `ChainNode.reprocess` (`ChainReprocess`: replaced reaction, yield, outputs with used/sold, surplus), `StepMaterial` source `byproduct`, and `ReactionResult.viaUnrefined`. `CalcOptions`, `LineOptions` and `PlanInput` accept a fixed `viaUnrefined`.
  - The planner uses the union of each target's choice. Byproducts replace purchases one cycle later. In the steady state they come from the previous cycle, and in the build-up from the jobs of the cycle before. The planner sells the excess. Buy instead of build takes precedence over substitution.
- Views and the setting: `single`, `chain` and `unrefined` are fixed wherever a tab or `view=` picks them.
  - `chain` is always the regular chain and `unrefined` always uses the routes `chooseUnrefined` picks. Visitors can therefore compare lists, reaction pages and API `view=chain|unrefined` side by side.
  - The "Using unrefined" tab (`?view=unrefined`) exists where `unrefinable(reaction, dataset)` holds, which means that some chain intermediate has an unrefined route. This depends on the structure of the chain, so links do not change with prices. When no route gives a higher profit, the tab shows the regular chain with a note.
  - `unrefinedInChains` (default `never`) only matters where no view is chosen. `chainFor(row, settings)` (row.unrefined when `best`, else row.chain) ranks the home Full chain board and the listing/API `best`. The planner (`planReactions`, `suggestFillPlan`, API `POST /plan`) builds with the routes.
  - With `best`, the visitor's default tab becomes Using unrefined where it exists (`DefaultTabs.unrefined`, `tabsFor`). Tier sections and reaction pages without `?view=` open on it. Links to it need no query, and links to Full chain spell out `?view=chain`. Home items ranked with routes link to it.
- Byproduct order in a single-slot chain (`assignByproducts`): a byproduct only replaces purchases of jobs that start after the producing unrefined job has finished, never that job's own inputs or its sub-jobs.
  - The engine assigns uses most valuable first (units × the buyer's purchase price plus fees, ties in job order). Each use adds a dependency edge (`waitsFor`). When two unrefined jobs could supply each other, the engine takes only the more valuable direction.
  - `ChainNode.step` = 1 + the highest step of its sub-jobs and of the producers it waits for (`chainDepth` = the root's step). Production steps, flow chart columns and "reprocessed in step N" labels use it.
  - Example: in Fermionic Condensates, Unrefined Prometium (step 1) gives Cadmium to Unrefined Dysporite (step 2), whose own Mercury is sold.
  - Optimal slots and the planner reuse the previous cycle's byproducts (own included) in the steady cycle. Cycle 1 buys in full.
  - `listReactions` over 119 reactions with optimal slots takes about 14 ms with the setting off, because it also computes the Using unrefined variant. With the setting on it takes about 9.5 ms. With a single slot it takes about 2 to 2.5 ms.
- `calculateAllocated(...)` with `slotAllocation: 'optimal'` (`allocation.ts`): `optimizeChainLines` tries 1 to `settings.maxParallelLines` final-product lines running in parallel slots, or a fixed count of 1 to 10 via `lines`.
  - The setting is Max parallel lines, 1 to `MAX_PARALLEL_LINES` = 10, default 4. The API v2 query parameter is `maxLines`. The `maxLines` option overrides the setting, and the memo key uses the effective cap.
  - It ranks the line counts by profit per slot-day with surplus valued at the output price. It prefers fewer lines within 0.5 % of the best.
  - The result reports slots, utilisation, phases and initial investment.
- Input sourcing (`sourcing.ts`, `InputSourcing`): for buy-order and instant purchases, the engine buys the total need per type across the whole calculation at the input hub, up to its listed volume. It prices the rest at the fallback hub (`inputFallbackHub`, Jita by default), with the warning `INPUT_VOLUME_SHORT`.
- Listing (`listing.ts`): the listing pages, the home boards and the API use `listReactions` and `rankRows`. `listReactions(ctx, filter, allocation, { unrefined })` computes the Using unrefined variant unless `unrefined: false`. The home boards pass `unrefinedInChains === 'best'`, because they show no such tab and rank with it only when the setting is on. This halves their composite work for default visitors.
- Planner (`planner.ts`): `planReactions` turns slot targets (lines or quantities per cycle) into reactions to run, shopping lists, initial investment and phases. `suggestFillPlan` fills free slots with the best candidates, optionally capped by a share of daily volume.
  - Each `PlanReaction` has `product` and `materials`. `materials` is one cycle's consumption per material. Its `producer` is the plan reaction building the material, or null when the plan buys it.
  - `slots` counts its jobs. `occupancy` says what they take up: the slots they run in, how many of those other reactions share, the idle time and the runs that still fit.
  - Each line of `purchasesPerCycle` and `outputsPerCycle` names its market: `hubId`, that region's `dailyVolume` and the line's share of it. `PlanInput.dailyVolumes` has the volumes by hub id.
  - On the page, `PlanSession` (`apps/web/src/lib/planner/planSession.svelte.ts`) holds the rules of a saved plan: what its absent fields mean, which stock it uses, the plans computed from it and auto-fill. `Planner.svelte` has the form, sharing and saving.
  - The planner's material flow draws these per steady cycle (`layoutPlanFlow` in `apps/web/src/lib/planner/flow.ts`, the shared `layoutFlow` and `FlowDiagram.svelte`). It shows bought materials first, then reactions by depth, and targets last.
  - A back edge goes from each unrefined job to the bought material its byproduct replaces next cycle (`reprocess.byproducts[].used`). The back edges are in a lane below the diagram. Material boxes show bought and reused amounts.
- Start-up (planner and optimal slots): the planner itemises every one-time cycle until the first steady one (`PlanPhase` `{ cycle, label: 'step_0' | 'build_up' | 'steady', blueprintTypeIds, slots, purchases, jobCost }`). The phases' purchases add up to `initialPurchases`.
  - The planner prices two start-ups and uses the one with the lower initial investment (`PlanResult.startup` / `ChainAllocation.startup`: `mode: 'buy' | 'step0'` with both investments). Ties go to `buy`.
  - `buy` keeps the normal timing. In the first cycle it buys what later cycles get from the previous cycle's reprocessing.
  - `step0` adds a one-time cycle 0, so that the first cycle does not buy those byproducts. Cycle 0 runs the cheapest subset of first-cycle unrefined jobs, with their first-cycle runs. Only jobs that use no built material and whose byproducts another first-cycle job buys can be in it. Its main material stays as pipeline stock (`startup.step0.stock`). A job reusing only its own byproduct never causes a step 0.
  - The steady cycle is the same either way.
  - Initial investment = purchases of all start-up cycles up to and including the first steady one + their job costs + formulas. The planner subtracts stock of bought types from the purchases (earliest first) and prices the purchases together. The investment is null when a purchase or a formula to buy has no price. Chain allocations buy no formulas.
  - `PlanReaction.reprocess` (`replaces`, `byproducts` with `used`, `sold`, `usedBy[{ blueprintTypeId, fromCycle }]`) replaces `reprocessedFor`.
  - On the owner's data step 0 never has the lower investment (Fermionic Condensates: buy 4.10B over 2 cycles vs step 0 4.53B over 3 at defaults). Ferrogel and Fermionic Condensates are the only chains where it is an option.
- Planner schedule (`scheduleFrom` in `planReactions`): gives the runs per node and cycle (`total`, of which `reprocess`).
  - Every target starts in the same cycle. That is the first cycle that the stock and the jobs before it can supply (tried from cycle 1).
  - Stock of a type the plan builds (`PlanInput.stock`) covers its consumers' earliest demand. Every other job runs just in time. In cycle c it runs what its consumers need in c + 1 beyond that stock, capped at its steady runs. Whole cycles of stock shift starts. A remainder reduces the first runs and, through their consumption, the inputs' runs.
  - The steady cycle is the first cycle in which every job runs its steady runs. It is at the latest `maxDepth + 1`, the steady cycle without stock. From then on every job runs its steady runs, so stock never lengthens the start-up.
  - Without stock this is the earlier timing: each job one cycle before its first consumer, and every target in the steady cycle. A job supplying consumers at different depths runs only what the next cycle needs.
  - The planner prices partial cycles from their own runs (`jobAt`: purchases, byproducts, job cost, slots). `PlanReaction.firstCycle` is the first cycle with runs.
  - The planner values stock at market value. Steady figures and profit ignore it.
  - `PlanResult.unusedStock` is the stock of types the plan buys or makes that is left after the start-up, in the material order. For built types it is the stock not drawn up to the steady cycle. For bought types it is the stock beyond the start-up purchases. For target products it is all of it. The list leaves out types the plan never touches.
- Planner horizon (`PlanResult.horizon`, the planner's "Shopping list for N cycles"): `{ cycles, purchases, jobCost, unusedStock }` for cycles 1 to N, after step 0 when the chosen start-up has one. N is `PlanInput.horizonCycles`, 1 to `PLAN_MAX_HORIZON_CYCLES` = 52, rounded down. The default is the first steady cycle.
  - The horizon runs the same just-in-time schedule (`scheduleFrom(start, end)`, same target start) out to cycle `N + maxDepth + 1`. Cycles 1 to N therefore include the demand of every cycle they make for. Stock of a built type keeps reducing its producer's runs (and, through their consumption, the inputs' runs) past the start-up. Draws up to cycle N + 1 count as used, because they save runs of cycle N.
  - Stock of bought types then covers the earliest purchases of all N cycles. The planner prices and sources the purchases together like `initialPurchases` (in the material order). `unusedStock` is what is left, like `PlanResult.unusedStock`.
  - No other field depends on the horizon. Without stock left after the start-up, the default N equals the start-up (`initialPurchases`, the phases' job costs). With such stock, the horizon uses it to save later runs, while the start-up keeps its steady timing.
  - The planner page passes the state's `shoppingCycles`. While "Subtract my stock" is off (`shoppingUseStock: false`), it plans the same N cycles a second time with `stock: {}` for the list.
  - The API (`POST /api/v2/plan`) leaves `horizon` out of its response.
- Stock plan (`stockplan.ts`, the planner's "Use what I have"): `planFromStock({ ctx, totalSlots, stock, ownedFormulas, maxCycles?, allowUnownedFormulas?, nodeCap?, timeLimitMs?, onIncumbent? })` plans 1 to `STOCK_PLAN_MAX_CYCLES` = 12 cycles of reactions that turn held stock into more value.
  - Purchases: the plan buys nothing but fuel blocks and, with `allowUnownedFormulas`, formulas. A formula costs the planner's formula price, counted in full. The plan never buys unpriced formulas, or fuel blocks without a price at the input hub. Fuel bought at the fallback hub without a price there counts 0 in `fuelCost`, with warning `UNPRICED_FUEL`.
  - Candidates: the closure of reactions whose non-fuel inputs are held or made by another candidate, with an owned (or buyable) formula and a priced product. When no other candidate uses a candidate's product, `planFromStock` drops the candidate if one run adds no value. It also drops it if it needs a bought formula worth more than all its runs could add.
  - Default `maxCycles`: `STOCK_PLAN_DEFAULT_MAX_CYCLES` = 4 (owner's choice). The planner hides cycles after the last one with jobs.
  - Values come from `stockUnitValue`. Unpriced held types count 0 (`unpricedStock`, warning `UNPRICED_STOCK`).
  - Intermediates are types a candidate of the closure consumes. Those the plan makes and still holds after the last cycle count at their production cost. That is the inputs' value plus job cost per unit, at most market (market minus the producer's margin). An intermediate therefore only adds value when a later job turns it into something else. Jobs draw held stock first, so the produced units left are `min(produced, held + produced − consumed)` per type. Untouched stock keeps its value.
  - Totals: `totals.valueProduced` counts that way. `valueConsumed` is held stock and earlier products the jobs use (bought fuel is in `fuelCost`). `valueAdded = valueProduced − valueConsumed − fuelCost − jobCost − formulaCost`. `slotDays` = Σ slots used × cycle days. `profitPerSlotDay = valueAdded ÷ slotDays` (null without slots).
  - Model variables: runs `x[r,c]`, integer slots `y[r,c]` (`x ≤ runs per cycle × y`, `Σ y ≤ totalSlots`, `y ≤ owned + bought`), fuel bought, integer formulas bought, and one left-over column per intermediate.
  - Model constraint: per type and cycle, cumulative consumption (material modifier, plus one unit per job for rounding) ≤ stock + earlier output + fuel bought.
  - Model objective: value held at the end − ISK spent, with a negligible preference for earlier cycles.
  - The left-over minimum is not linear. Per intermediate the model takes one side: `produced` where held stock covers the consumption, else `held + produced − consumed`. Both are at least the true count. The model starts from "held covers it" for held types and switches to what the root relaxation does, at most 4 times.
  - Solver (`lp.ts`): a dense two-phase tableau simplex, and depth-first branch and bound.
    - The simplex scales rows and objective to a largest coefficient of 1. It takes the most negative reduced cost, and Bland's rule after a degenerate pivot. It uses a Harris ratio test with a relative pivot tolerance.
    - Branch and bound takes formulas first with the lower child first, then slots with the upper child first. It does not explore nodes that cannot beat the incumbent by more than `STOCK_PLAN_GAP` = 0.1 %.
    - The search stops at the node cap (5,000) or the optional `timeLimitMs`. It then returns `optimal: false` with the best plan found, never an error.
  - First incumbents: the root relaxation in whole slots. Each reaction gets the slots its runs need. Where a cycle has too many, the solver drops the emptiest last slots, or in a second try the least valuable ones. The solver uses these slots as caps, solves again, rounds up within the caps and fixes the result.
  - Exact pass: every better solution gets one (`splitIntoSlots` and `requiredQuantity` cycle by cycle). It lowers runs until they fit what is held. It uses held fuel before buying, and prices the fuel bought over all cycles together with `InputSourcing`. Each exact plan worth more than the previous one goes to `onIncumbent` (with `optimal: false`), and `planFromStock` returns the best.
  - When the search stops before any incumbent, the plan is the root relaxation in whole slots. It is empty when even the root was not solved. Item lists are in the material order.
  - With many held types and slots the relaxation stays 1 % to 2 % above every whole-slot plan, so the search cannot prove optimality and runs to the limit.
  - Time to the first plan (root plus rounding) on the owner's inventory (66 held types, 589 formulas, 150 slots): 34/21/32/48/67 ms for 4/6/8/10/12 cycles. It is 73 ms at 12 cycles with bought formulas. Every run was optimal within 0.11 s.
  - Time to the first plan on the real SDE fixture holding every raw material, with every formula ×5 and 150 slots: 102/217/1,035/397/618 ms for the same cycles. With bought formulas it is 123/247/837/2,629 ms and about 15 s at 12 cycles. The dense root relaxation takes most of this time.
- "Use what I have" in the browser (`apps/web/src/lib/components/planner/Planner.svelte`, `apps/web/src/lib/planner/stockPlanner.ts`): `planFromStock` runs in a Web Worker (`stockPlan.worker.ts`), so the page never freezes. On the server and in tests it runs on the calling thread.
  - `timeLimitMs` is the planner state's search time (`stockSearchSeconds`, 10 to 60 s, default 10,000 ms).
  - The worker posts every better plan the search finds (`onIncumbent`) as `{ id, plan, final: false }`, and the result as `final: true`. The page shows each one at once with a "Looking for a better plan…" status until the final plan. A final plan with `optimal: false` gets the "best plan found within the search's time limit" note.
  - Edits wait 250 ms. A change while a run is in progress terminates the worker and starts again, so the worker plans only the latest inputs. Until the new run's first plan the previous plan stays visible, dimmed, with a "Planning…" status.
  - `groupByRole` in `apps/web/src/lib/inventory/groups.ts` groups the item lists by `inventoryRole`: fuel blocks, raw materials, intermediates, products, then other. The material order applies within a group. The lists are consumed, produced, held at the end, unpriced stock, and the target planner's "Stock not used".
  - Measured on a real inventory (66 held types, 589 formulas, 150 slots), the plan appears 70 to 160 ms after page load for 1 to 4 cycles, with and without bought formulas. Before the worker and the rounding heuristic the page froze 0.4 to 10 s.
- Start-up note (`startupSummary` in `apps/web/src/lib/startup.ts`): `StartupNote.svelte` renders it on the planner and on reaction pages with optimal slots. It has a heading with the decision ("No step 0" or "Step 0, once before cycle 1", none when no step 0 was possible) and one bullet per point:
  - What step 0 runs and saves, the two initial investments, and the stock it leaves.
  - That every unrefined reaction runs each cycle.
  - Every byproduct a steady cycle reuses (`startup.reused`). These are the materials a steady cycle gets from the previous cycle's reprocessing. The start-up buys them until they exist.
  - Why the planner did not use the other start-up. Either it is more expensive, or the investments are unknown because something the start-up buys is unpriced.

  Without reuse and without a step 0 option there is no note. The planner's "Unrefined routes" box lists only "regular → unrefined" and the step 0 marker. The arrow is `role="img"` with `aria-label="replaced by"`, so copied text has no hidden words. The material flow shows where byproducts go.

- Material order (`sortMaterials` and `compareMaterials` in `packages/engine/src/constants.ts`): every material list, inputs and outputs, has this order:
  1. Fuel blocks (SDE group 1136).
  2. Raw moon materials (group 427) by class R4, R8, R16, R32, R64. `MOON_MATERIAL_CLASS` lists the 20 types, because the SDE has no class attribute. The SDE import warns `UNCLASSIFIED_MOON_MATERIAL:<typeId>` for a moon material missing there.
  3. Other raw materials (made by no reaction).
  4. Intermediates (made by a reaction and used by another).
  5. Anything else (final products).

  Within each of these the order is by name, then by type id. It applies to:
  - Chain job materials. A chain's sub-jobs follow their job's material order.
  - `ReactionResult.inputs`, `outputs` and `surplus`.
  - The planner's reaction materials, every purchase list, `outputsPerCycle`, `surplusPerCycle` and stock lists.
  - "Use what I have" item lists and API v2 recipes.
  - Each group of the role-grouped item tables (`groupByRole`).

  Production steps order their purchases like `inputs`. Both material flows draw fuel blocks at the top of their column (`FlowGraph.top`). Multibuy text (`lineItemsMultibuy`) keeps list order.

- Chain material flow (`layoutChainFlow` in `apps/web/src/lib/components/detail/flow.ts`):
  - In one line (single slot) a reprocessing byproduct is an edge from the unrefined job to the later job using it.
  - With optimal slots (`ChainNode.runsPerSlot` set) the flow shows the steady cycle, where every job uses the previous cycle's byproducts, and is drawn like the planner's. The material node on the left counts the byproduct as `reused`. One edge per consumer merges its bought and reused rows. A back edge goes from the unrefined job to the node (kind `byproduct` when nothing of it is bought).
- Material flow drawing (`layoutFlow` in the same file, `FlowDiagram.svelte`): everything an item sends across the gap between two columns shares one vertical trunk, with a branch to each consumer. Lines therefore only cross at right angles.
  - The layout chooses column order and trunk order for few crossings. Fuel blocks stay on top. A line that skips a column has its own lane in it. A strip before each column stays free for the quantities.
  - The gaps need room for their trunks and grow with the width of the card up to `FLOW_GEOMETRY.maxGap`. The server renders the narrowest layout.
  - Line colours (`--color-flow-1` to `-6`) only distinguish neighbouring lines.
  - Pointing at a box highlights its path (`flowPath`: all it is made of and all it ends up in). A click keeps it highlighted.
- Runs per slot (`formatRunsPerSlot`, `formatSlotRuns`, `runsPerSlotTitle` in `apps/web/src/lib/format.ts`): uneven slots appear as `slots × runs` groups, the most common first (`26 × 61 + 4 × 62`). The planner, slot allocation, production steps, start-up cycles and the listing Slots tooltip show them (`SlotsSummary.reactions[].runsPerSlot` is the full array).
- Profit tracking ledger (`ledger/`, pure):
  - `priceTrades`: market transactions with sales tax and broker fees.
  - `priceContract`: a contract from the user's side, split over its items.
  - `allocateTotal`: splits a total into whole-cent unit prices.
  - `buildLedger`: FIFO lots, uses and job results.
  - `runLedger`: prices, then builds. The updater and `seed:local` use it.
  - `expectedProfit`: realized profit plus the unsold units at today's net unit value, null when they cannot be valued.

## Web app

- Bindings (D1, KV, rate limiters, the `UPDATER` service): `hooks.server.ts` reads `env` from `cloudflare:workers` into `locals.env` on every request, because SvelteKit 3 with adapter-cloudflare 8 has no `platform`. Loaders, actions and endpoints use `locals.env`, and tests pass a fake env the same way. Lib modules are imported as `#lib/<path>.js`.
- Pages:
  - `/`, `/composite`, `/biochemical` and `/hybrid`.
  - `/<reactor>/<slug>`: detail with chain, reprocessing, optimal slots, price timing and history charts.
  - `/planner` and `/settings`.
  - The account pages with tabs (`AccountTabs.svelte` in `routes/account/+layout.svelte`):
    - `/account`: characters.
    - `/account/connections`: characters and corporations whose assets are read, with readers, Sync now and Remove.
    - `/account/inventory`: places and "What you have". It has "Paid", the average unit cost of the remaining ledger lots, when the user has a profit tracking ledger.
    - `/account/tracking`: profit tracking settings.
    - `/account/structures`.
  - The Profits section (navbar link "Profits") with tabs from `routes/profits/+layout.svelte`:
    - Overview `/profits`.
    - Jobs `/profits/jobs` (+ `/profits/jobs/<jobId>`).
    - Ledger `/profits/ledger`, with `/profits/ledger/<typeId>` item pages, `/profits/ledger/add` to add purchases (one form and a list import) and `/profits/ledger/reconcile` for missing prices (job inputs without a purchase and contract items to check).
    - Anonymous visitors and accounts without a connection with Profit tracking on see `ProfitsGate.svelte` instead of the page. The check is in `lib/server/profits-access.ts`. Page loads use `profitsContext`. The JSON endpoints `/profits/data/*` use `profitsApiContext`, which answers 401/403.
    - Every table is a 10-row `PagedTable.svelte`. Its Next/Previous fetch the page's `/profits/data/<table>` endpoint and swap the rows in place. Without JS they are plain links (`lib/paging.ts`).
  - `/admin`, `/admin/hubs`, `/about` and `/api` (Scalar reference).
  - A root error page (`+error.svelte`) handles 404 and other errors with links back to the listings.
  - External links open in a new tab with `rel="noopener"`. There is no `noreferrer`, so the destination sees the referring origin under `Referrer-Policy: strict-origin-when-cross-origin`.
- Profit tracking settings (`/account/tracking`, `lib/server/tracking-settings.ts`): the page has contract prices, then Facilities, then Manufacturing (use of reaction output, assumed blueprint ME) and the default period. Blueprint names come from `manufacturing_blueprints`, else the dataset.
  - Facilities is one form listing every facility of the tracked reaction and manufacturing jobs (tracking-on connections), and a count of facilities needing input. Per facility it shows:
    - What EVE told (`lib/server/facilities.ts` `facilityPlaces`). This is `tracked_facilities`, then the account's `inventory_locations` for name and system. The page resolves it for a job like the updater's `facilitiesFromEve`.
    - A structure select, where EVE could not tell the structure. It lists the structures of `Dataset.industry` with a role bonus for, or a fitting rig of, an activity of the facility's jobs. "NPC station or other" is 0.
    - Selects of fitting rigs, up to the structure's rig slots, where the inventory sync did not read the rigs from corporation assets.
    - The resulting material bonus per product kind (`facilityMaterialBonus`), labeled by the product's industry target filter. Products of `manufacturing_blueprints` use the filters stored there.
  - The save (`facilitySettingsFromForm`) validates structure, fit and slot count and merges into `TrackingSettings.facilities`. It drops rigs picked for another structure (`rigsFor-<id>`), so the form works without JS. Without industry data in the dataset the user can pick only the Upwell industry structures.
  - The job page (`/profits/jobs/<jobId>`) shows the job's material bonus as the ledger computes it (`jobMaterialBonus`). It shows the structure and applied rigs with their band, or the reactor settings' ME rig.
  - On an item page (`/profits/ledger/<typeId>`) a batch's uses list a `consumed` use as "Used in manufacturing: <product>" with its date and units, without a value. The product name comes from `manufacturing_blueprints`. When it is unknown, the text is "Used in a manufacturing job".
- Home (`/`, selection in `apps/web/src/lib/server/home.ts`): "Best to build" has one board per reactor with final products only. The composite board has tier `composite`, the biochemical board has `booster_*` and `molecular_forged`, and the hybrid board has `polymer`.
  - The ranking is by mean profit per slot-day over the latest 7 days with data before the snapshot's UTC day (`HOME_DAYS`). The page reads 8 days, so a late rollup still leaves 7.
  - Each day is one listing priced with that day's `price_daily` averages at the visitor's profile hubs (`getDailyHubPrices`), with the current cost indices and adjusted prices. Where a hub has no row, it uses the region's ESI average, and the page marks the window as approximate. A listing at averaged prices equals the mean of the daily profits.
  - A board lists a product when the average is above 0, the product was profitable on at least half of the days, and the output region absorbs at least one slot. The last test takes `HOME_MAX_SHARE_PCT` (10 %) of the lower of the 30-day and 7-day average daily volume, divided by one slot's daily output. It does not filter regions without statistics. Each board has up to 10 products.
  - "Input prices" compares the 5-day and 30-day average prices (`market_stats`) of the raw materials of these products' full chains in the input hub's region. It ignores moves under 1 %, and shows 10 rising and 10 falling.
- Old v2 URLs answer 301 to the new pages: `/<reactor>/<legacyType>/<productTypeId>` (including the v2 biochemical pages `/biochemical/simple/<id>` and `/biochemical/chain/<id>`), `/hybrid/<productTypeId>` and numeric slugs. While the dataset is not loaded, `/<reactor>/<legacyType>/<id>` answers a temporary 307 to the reactor listing instead. `/api/v1/*` answers 410.
- API v2 (`/api/v2`): `meta`, `hubs`, `systems`, `systems/{id}`, `reactions`, `reactions/{slug}`, `profits`, `profits/{slug}`, `prices`, `prices/history`, `cost-indices`, `POST plan`, `openapi.json`. Tabular endpoints support `format=csv`. `API_RATE_LIMITER` limits requests per IP (120 per minute). The endpoint reads the `POST plan` body as a stream and refuses it above 64 KiB (413).
- Request hardening (`hooks.server.ts`):
  - Page form posts over 64 KiB answer 413, and posts without `Content-Length` answer 411.
  - Every response has `X-Content-Type-Options`, `Referrer-Policy`, `Content-Security-Policy: frame-ancestors 'none'` and `Strict-Transport-Security` (one year, subdomains). With `DEPLOY_ENV=preview` it also has `X-Robots-Tag: noindex, nofollow`.
  - Requests under `/api/` never read the session or settings cookies and never write cookies.
- Historical views (`?date=`, price timing, charts) read `price_daily` and `price_snapshots`. Days without hub data fall back to the region's ESI average, and the page marks them as approximate. ESI history lists only days with trades. A type without trades that day therefore takes its latest regional average of the 7 days before (`REGIONAL_CARRY_DAYS`, `regionalAveragesByDate` in `apps/web/src/lib/server/prices.ts`, used by `getDailyHubPrices` and the profit chart's `getProfitSeries`). When that average is older, the type has no price.
