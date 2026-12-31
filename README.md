# EVE Reactions Calculator v3

The site [reactions.coalition.space](https://reactions.coalition.space) shows the live profit of every EVE Online reaction. Prices come from ESI market orders, with Fuzzwork as fallback, and refresh every 30 minutes. Reaction data comes from the official SDE. The industry bonuses of structures and rigs come from Hoboleaks, and optional contract appraisals from Janice. The site runs on Cloudflare Workers with D1, KV, R2 and Workflows. It is a rewrite of the v2 site.

## Features

- Composite, biochemical (including Molecular-Forged) and hybrid listings by tier, sortable, with profit per slot-day, margin, input cost, output value and job cost.
- Reaction detail: buy-inputs or full-chain production, reprocessed output, material flow, production steps, optimal slot allocation across parallel lines, price timing (inputs bought N days ago) and history charts. A full chain makes an intermediate with its Unrefined reaction and reprocessing when that pays better.
- Home page with the best final products per reactor over the last 7 days (profitable days, market size in slots) and input price moves.
- Settings for structure, rigs, system, taxes, skill, market hubs, buy/sell methods and shipping, shared or per reactor. The site stores them in a small cookie and syncs them to the account when you are logged in. You can share them as a link.
- Planner:
  - Slot targets as lines or units per cycle.
  - Auto-fill, which adds lines in empty slots, and extra runs in the idle time of partly used slots when that adds profit. The planner lists these apart from your own targets, with their extra output.
  - Stock and owned formulas, pasted or read from your EVE inventory. Intermediates you hold start the plan sooner.
  - A material flow of one steady cycle, with reprocessing byproducts drawn back to the material they replace.
  - Shopping lists with market availability, multibuy copy and share links.
- Several named plans side by side, kept in the browser or saved to the account. Plans saved to the account open on every device you log in on.
- "Use what I have": plans up to 12 cycles of reactions that turn the stock you hold into the most value. It buys only fuel blocks and, if you allow it, formulas. It runs in the browser in a Web Worker.
- EVE SSO accounts with several characters.
- Structure markets as private hubs, optionally shared after admin review.
- Inventory from personal and corporation assets and industry jobs, synced daily, with several characters per corporation as fallback readers. You manage the connections on `/account/connections` and pick the places on `/account/inventory`.
- Profit tracking, switched on per connection:
  - A Profits section with Overview, Jobs and Ledger tabs and a page per item. You can add purchases, one by one or as a list, and enter missing prices.
  - Reaction jobs and the manufacturing jobs that use reaction products, with material use from the facility, rigs and blueprint ME.
  - Settings on `/account/tracking` for contract prices, facilities, manufacturing and the default period.
- Public API v2 with JSON and CSV (Google Sheets `IMPORTDATA`), OpenAPI document and interactive reference at `/api`.
- Price history. Refresh snapshots are kept for 90 days. Daily aggregates, ESI regional history and the raw archives in R2 are kept forever.
- Dark mode by default.
- v2 reaction URLs answer 301 to their new pages. API v1 answers 410.

## Repository layout

| Path              | Contents                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | SvelteKit app, worker `reactions-web`: pages, API v2, accounts, admin                                                            |
| `apps/updater`    | Worker `reactions-updater`: cron, price/daily/SDE/history/inventory/tracking workflows, `UpdaterRpc`                             |
| `packages/engine` | `@reactions/engine`: settings, formulas, calculator, slot allocation, sourcing, planner, stock plan (LP), profit tracking ledger |
| `packages/sde`    | `@reactions/sde`: streaming SDE zip parser and normalizer, Hoboleaks industry data                                               |
| `packages/db`     | `@reactions/db`: Drizzle schemas, D1 migrations (core and history), KV types                                                     |
| `packages/eve`    | `@reactions/eve`: ESI, SSO, Fuzzwork, Janice and market.coalition.space clients, token crypto, scopes                            |
| `scripts`         | Local seed, e2e server, dev cron and SDE fixture generators                                                                      |

## Quick start

Requires Node.js 26+.

```bash
npm ci
cp apps/web/.dev.vars.example apps/web/.dev.vars
cp apps/updater/.dev.vars.example apps/updater/.dev.vars
# set SESSION_SECRET in apps/web/.dev.vars:
node -e "console.log(crypto.randomBytes(32).toString('base64'))"
npm run dev -w apps/web   # http://localhost:5173, your own data in .wrangler/state
# or fixture data in a separate state (never .wrangler/state):
npm run seed:local && npm run dev:seeded
```

For live data, run `npm run dev -w apps/updater` and `npm run dev:cron -w apps/updater` in two more terminals. The second one fires the cron every 10 minutes. To log in without EVE SSO, open `http://localhost:5173/auth/dev-login?characterId=90000001`. That character is an admin with the example `.dev.vars`. [docs/development.md](docs/development.md) has the details.

## Common commands

| Command                                               | Purpose                                                                                       |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run lint`                                        | ESLint and Prettier check                                                                     |
| `npm run format`                                      | Prettier write                                                                                |
| `npm run check`                                       | Type checks (svelte-check, tsc)                                                               |
| `npm test`                                            | All vitest projects                                                                           |
| `npx vitest run --project <name>`                     | One project: `engine`, `sde`, `db`, `eve`, `updater`, `web-unit`, `web-components`, `scripts` |
| `npm run build -w apps/web`                           | Production build of the web app                                                               |
| `npm run test:e2e`                                    | Playwright on an isolated seeded server (port 8790)                                           |
| `npm run lhci`                                        | Lighthouse CI on `/` and `/composite`                                                         |
| `npm run db:generate`                                 | Generate migrations from the Drizzle schemas                                                  |
| `npm run db:migrate:local`                            | Apply migrations to the local D1 databases                                                    |
| `npm run seed:local`                                  | Fixture data into `.wrangler/seeded` (never your `.wrangler/state`)                           |
| `npm run dev:seeded`                                  | Web dev server on the seeded state                                                            |
| `node scripts/make-sde-fixture.ts [sdeDir] [outFile]` | Rebuild `sde-mini.zip` from `references/sde/` and the Hoboleaks fixtures                      |
| `npm run check:legacy -- <baseUrl>`                   | Check every v2 URL of a deployed site (301 then 200)                                          |

## Documentation

- [Architecture](docs/architecture.md): components, data flow, databases, KV and R2, settings, accounts, pipelines, engine.
- [Development](docs/development.md): local setup, `.dev.vars`, seeding, running both workers, tests.
- [Deployment](docs/deploy.md): Cloudflare runbook from zero to the Worker Preview (live data only), then the production cutover, rollback, routine operations.
- [Operations](docs/operations.md): admin pages, jobs and schedule, troubleshooting, data retention.
