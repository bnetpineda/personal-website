# personal-website

The personal site of Mark Bennett Pineda and its private finance dashboard. The app is Next.js (App Router) and runs on Cloudflare Workers through [OpenNext](https://opennext.js.org/cloudflare). The password-protected `/admin` area uses its own Cloudflare D1 database through Drizzle. Public usage aggregates live in R2.

## Run it on your computer

You need [Bun](https://bun.com).

```sh
bun install
# copy .env.example to .env.local and fill in the values; never commit them
bun run db:migrate           # local D1 only
bun run dev                  # http://localhost:3000
```

`bun run admin:setup` writes the admin password hash and secrets into `.env.local`. The other checks:

```sh
bun test
FINANCE_DB_TESTS=1 bun test lib/finance lib/db  # disposable D1, no production credentials
python3 -IB scripts/finance-transfer.test.py   # synthetic source and local schema
bun run typecheck
bun run lint
```

## Settings

Locally, settings live in `.env.local`. On the live site they are secrets on the Cloudflare Worker. The names are in `.env.example`: `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `CREDENTIALS_SECRET` (optional), `CRON_SECRET`, `USAGE_SYNC_SECRET`, `COINGECKO_API_KEY`, `AI_GATEWAY_API_KEY`, `AI_CATEGORIZE_MODEL`, `AI_SUMMARY_MODEL`.

Keep the production application values in `.env.live` on your computer. Git ignores that file. `bun run deploy` uploads nonempty application values as Worker secrets and strips secrets from build output before uploading. Keep deployment and transfer credentials outside the file.

## AI usage

`bun run usage:sync` adds up the tokens and API cost of Claude Code, Codex, OpenCode and Antigravity on the computer it runs on, from each tool's own logs, and sends daily totals to the site. No prompts, file names or replies are sent. Add `--dry-run` to see the totals without sending them.

The first run reads every log and can take a few minutes; later runs read only what is new and take seconds. Every call is kept in `~/.local/share/personal-website-usage/ledger.sqlite`, because Claude Code deletes old transcripts. Do not delete that file: it is the only copy of older usage. Prices come from [LiteLLM's public list](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json), refreshed daily.

To add a computer, clone this repository there, run `bun install`, put `USAGE_SYNC_SECRET` (or `CRON_SECRET`) in `.env.local`, run `bun run usage:sync` once, and then schedule it. The hostname names the computer; set `USAGE_MACHINE_ID` to keep the old name after renaming it.

- Linux: a systemd user timer that runs `bun scripts/sync-ai-usage.ts` in the repository.
- Windows: `scripts/usage/schedule.ps1` registers a hidden task that runs every five minutes.

## Cloudflare Workers

The site is one Worker named `personal-website`, built by OpenNext. Static files are served by Cloudflare's asset handling; everything else runs in the Worker. The site uses:

- R2 bucket `personal-website-opennext-cache` for the page cache.
- Private R2 bucket `personal-website-usage` (`AI_USAGE`), separate from the page cache. Each computer posts its own daily totals to `/api/usage/sync` and the site adds them together (see [AI usage](#ai-usage)). The homepage and `/api/usage` read them without connecting to the finance database. A fresh deploy can prerender without usage; a successful sync invalidates the page. To test locally, set `USAGE_SYNC_URL=http://127.0.0.1:8791/api/usage/sync` against `bun run preview`. Never point local tests at the production bucket.
- D1 database `personal-website-opennext-tags` for revalidation tags.
- Separate D1 `personal-website-finance` (`FINANCE_DB`) for the 25 private tables. The `d1/` directory contains the current migrations. `drizzle/` only describes the old source. Never use the cache database as a finance target.
- A Durable Object queue for time-based revalidation.

The [one-time finance transfer](docs/finance-transfer.md) was verified on December 21, 2026. D1 is the source of truth for finance. Keep the session and credential encryption secrets stable. Use D1 migrations for future schema changes; never replay the initial import against a live database.

Video files (`.webm`, `.mp4`) are the one kind of static file the Worker answers itself. Cloudflare sends a whole file even when a browser asks for part of it, and Safari does not play a video sent that way, so `cloudflare/handlers.ts` sends the part that was asked for.

The Workers paid plan ($5 a month) is required: the free plan allows 10 ms of CPU per request, which is not enough for server rendering and password hashing.

```sh
bun run cf:build    # OpenNext build only (a live build, with secrets stripped from the output)
bun run preview     # use .env.local and local bindings at http://127.0.0.1:8791
bun run deploy      # live build, then create the D1 tag table, upload the page cache, upload secrets, deploy
bunx wrangler tail  # live logs
```

`bun run deploy` builds, checks the output, creates the D1 tag table, uploads the prerendered pages to R2, uploads application secrets, then deploys the Worker. If the Workers/R2 token lacks D1 access, set `CLOUDFLARE_D1_API_TOKEN` in the deployment environment for just the tag-table step. Running with `--dry-run` only builds and checks the bundle, without touching D1, R2 or secrets. In CI there is no `.env.live`, so the Worker's existing secrets are left as they are.

### Cron

A Cloudflare Cron Trigger (`triggers.crons` in `wrangler.jsonc`) runs at `0 22 * * *` UTC (06:00 in Manila). Its handler in `cloudflare/worker.ts` calls the Worker's own `GET /api/cron/daily` with `Authorization: Bearer $CRON_SECRET` through a service binding, so the job runs in the placed location.

Each run saves what every step did in the `daily_job_runs` table, and a failed step shows up as an alert in the dashboard. To pause the job, leave the `crons` list empty and deploy. `bun run preview --test-scheduled` runs the Worker against the development database, where opening `http://127.0.0.1:8791/__scheduled?cron=0+22+*+*+*` starts the job once.

Cloudflare does not enforce `export const maxDuration`. A request may keep running while the browser stays connected; CPU time is what is limited (5 minutes per request, set by `limits.cpu_ms` in `wrangler.jsonc`), and work started with `after()` gets about 30 seconds after the response. The 120 s and 300 s numbers in this repo stay as the app's own time budgets.

### Deploy and domain

A push to `master` deploys through GitHub Actions (`.github/workflows/deploy.yml`) once the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exist. Production migrations are still run by hand before pushing a schema change:

```sh
bun run db:migrate:prod
```

`https://www.bnetpineda.dev` is canonical; the apex redirects to it in the Worker. Both are custom domains of the Worker (`routes` in `wrangler.jsonc`), so Cloudflare makes their DNS records and certificates itself. The Worker's `workers.dev` address is turned off.

The domain is registered at Namecheap and uses Cloudflare's nameservers, so its other DNS records, such as mail, are edited in the Cloudflare dashboard, not at Namecheap. Two settings there matter to the site:

- SSL/TLS → Edge Certificates → Always Use HTTPS is on. Static files are served without running the Worker, so the Worker can't redirect those.
- Email Address Obfuscation is off. It adds a script to pages that show an email address.
