# Finance transfer: PostgreSQL → D1 (one-time, offline, fail-closed)

**Completed December 21, 2026.** All 25 tables were verified against the
dedicated D1 target before the switch. The instructions below describe the
original transfer from `feat/cloudflare-finance` at `909849d`. The live
configuration now contains the verified database ID. Do not run the import
or rollback against a database that has accepted live writes.

`scripts/finance-transfer.py` moves the finance data out of PostgreSQL into
a private offline bundle, generates a D1 SQL import + rollback pair, and
canonically verifies actual target rows against the bundle. It is a
one-time cutover tool, not a sync. Only `export` and `verify-source` connect to PostgreSQL.
The tool never reads `.env` files, connects to Cloudflare or deploys.
Use the separate Wrangler steps below for D1. The site's `FINANCE_DB`
placeholder deliberately blocks live deployment until verification.

Scope: all **25 finance tables** frozen in the tool from
`git show 43c17e0d171b1de39ded8a5dac8659cf1ee58e1e:lib/db/schema.ts`
(the pinned last PostgreSQL-era revision — never HEAD, which after the
D1 commit describes the D1 schema). `ai_usage_snapshots` is the only table
excluded; it moves separately to private R2 and is not read or written
here.

## Safety model

- **Single snapshot:** the export runs one `COPY` (UNION ALL over the 25
  tables) inside `BEGIN … ISOLATION LEVEL REPEATABLE READ READ ONLY`, so
  every row comes from one consistent PostgreSQL snapshot. The separate
  catalog cross-check runs immediately before it.
- **Schema pinning:** export aborts unless SHA-256 of
  `git show <pinned-revision>:lib/db/schema.ts` equals the frozen
  constant in the script, **and** the live `public`-schema catalog
  (column names and type categories for all 25 tables) matches the
  embedded spec. The pin is the fixed commit
  `43c17e0d171b1de39ded8a5dac8659cf1ee58e1e`; HEAD is never consulted.
  In a shallow clone that revision may be absent — fetch it explicitly
  (`git fetch --depth=1 origin <sha>`, falling back to
  `git fetch --unshallow origin`) and the check passes; without it the
  tool refuses rather than guessing from a moved-on HEAD.
- **Full-dump guarantee:** the COPY stream ends with a completion
  sentinel the tool requires before writing anything, and the manifest
  records a SHA-256 over each table's raw JSONL archive bytes
  (`archive_sha256`) in addition to the canonical row hash — so a
  truncated stream or a tampered archive (even one that preserves the
  truncated epoch-ms value) fails closed.
- **Private by construction:** outputs must be outside the repository
  (path-checked against cwd, `--schema-repo`, and git toplevels), must not
  already exist, are written `0600` inside a `0700` directory, and appear
  atomically via rename from a staging directory. A failed export leaves
  no partial bundle.
- **No value leakage:** stdout/stderr and errors contain only table/column
  names, counts, and hashes — never row values, encrypted credentials, or
  connection strings. Raw psql stderr is discarded.
- **Credentials:** there is deliberately no `--dsn` value flag. Either
  set explicit libpq variables (including `PGHOST` and `PGDATABASE`), or put the connection string
  in a named environment variable and pass only its name:
  `--dsn-env FINANCE_PG_DSN`. The URL is split into individual libpq
  environment variables. Use an encrypted connection to the production
  primary, and keep the URL out of argv, logs, the Worker and `.env.live`.

## Type mapping (the D1 schema contract)

The `d1/` migrations must declare these SQLite types.
`manifest.json` in the bundle records the spec hash they must match.

| PostgreSQL type | Private export (JSONL) | D1 column type | Notes |
|---|---|---|---|
| `text`, `varchar`, PG enums | exact text | `TEXT` | `account_connections.encrypted_credentials` is preserved byte-exact as text |
| `uuid` | text (lowercase) | `TEXT` | |
| `numeric` (all money/decimals) | exact `::text`, e.g. `10.50` | `TEXT` | **Never `NUMERIC` affinity** — SQLite would coerce `10.50` → `10.5`. The tool never float-parses these values. |
| `integer`/`smallint`/`bigint`, `serial`/`bigserial` | text | `INTEGER` | Existing ids are preserved; SQLite allocates above the greatest inserted id, not the old sequence high-water mark |
| `boolean` | `true`/`false` | `INTEGER` | Stored as `1`/`0` |
| `date` | ISO `YYYY-MM-DD` | `TEXT` | |
| `timestamptz` | **original `::text`** (UTC, ISO style), byte-preserved | `INTEGER` | Epoch milliseconds computed with integer arithmetic, truncating sub-millisecond digits **by floor** — the same field truncation JS `Date` applies when parsing (`…05.123456` → `…123` ms, also pre-1970). Originals with full microsecond precision stay in the private archive; only the D1 value is truncated. |
| `double precision` (`spot_fifo.*`) | `::text` | `REAL` | Verified by IEEE-754 bit pattern; `NaN`/`Infinity` rejected; `+0.0`/`-0.0` unified (SQLite REAL drops the zero sign) |
| `jsonb` | canonical JSON text | `TEXT` | Sorted keys, no spaces; JSON number **lexemes preserved** (`1.50` stays `1.50`) |
| `date[]`, `text[]` | canonical JSON array text | `TEXT` | e.g. `recurring_cash_flows.handled_on` → `["2026-01-01"]` |

Constraints the schema port must also carry (from `schema.ts`, enforced
by the target, checked logically by this tool): primary keys as in the
schema, all foreign keys with their `ON DELETE` actions, NOT NULL
columns, and the UNIQUE/CHECK constraints. Always
quote identifiers in hand-written SQL: `fx_rate_history` has a column
named `"on"`.

## Procedure

Prerequisites: Python 3 (stdlib only), `psql`, `git`, the project's
Wrangler and a dedicated D1 credential. Check quota and pricing before
creating or writing resources. Create the private area outside the repo:

```sh
umask 077
private="$HOME/finance-transfer-private"
mkdir -m 700 "$private"
export WRANGLER_WRITE_LOGS=false WRANGLER_SEND_METRICS=false
```

### 0. Pin check

```sh
python3 scripts/finance-transfer.py check-schema --schema-repo .
```

Prints the schema hash, the 25 tables, and `import_order=…`
(parent-before-child FK order used by the import). Any drift fails here.

### 1. Freeze writers, then export

Before the window, confirm the production branch and check read access and
the expected history. A development branch may also contain data. Never
use the admin JSON backup: it omits credentials, login state and other tables.
Record the current Worker version and binding names. Freeze `/admin` (including
login and page reads that trigger background writes), `/api/cron/daily`, and
other finance writers. Drain in-flight work. Leave the public site and R2
usage sync running. Keep the schema and source frozen through verification.
If interrupted, restore the old Worker and start with a new snapshot next time.

```sh
python3 scripts/finance-transfer.py export \
  --schema-repo . \
  --out "$HOME/finance-transfer-private/export-1" \
  --dsn-env FINANCE_PG_DSN
```

The bundle is `manifest.json` (export id, schema/spec hashes, per-table
row counts and canonical SHA-256s, excluded table) plus one
`<table>.jsonl` per table. Expect `result=PASS`. An all-empty result is
refused as a wrong-database guard.

### 2. Rehearse locally (offline)

```sh
python3 scripts/finance-transfer.py apply-sqlite \
  --export-dir "$HOME/finance-transfer-private/export-1" \
  --sqlite "$HOME/finance-transfer-private/rehearsal.sqlite3" \
  --schema-repo .
python3 scripts/finance-transfer.py verify \
  --export-dir "$HOME/finance-transfer-private/export-1" \
  --sqlite "$HOME/finance-transfer-private/rehearsal.sqlite3" \
  --schema-repo .
```

`apply-sqlite` runs the actual `d1/*.sql` migrations in a new private
file, compares column types, applies the import in one transaction with
foreign keys enforced, runs `foreign_key_check`, and reads back the rows.
Resolve any discrepancy before creating or writing a remote database.

### 3. Generate the D1 import + rollback

```sh
python3 scripts/finance-transfer.py make-import \
  --export-dir "$HOME/finance-transfer-private/export-1" \
  --schema-repo .
```

Writes `import.sql` and `rollback.sql` inside the bundle (`0600`, no
overwrite). One `INSERT` per row, FK-ordered, identifiers quoted, string
literals escaped. The file opens with a guard
(`_finance_transfer_guard`, CHECK value = 1) that is inserted `0` —
aborting the whole atomic import — if **any** finance table is nonempty,
and is dropped within the same import on success, so the generated SQL
itself (not just the preflight queries) refuses non-fresh targets.
Size gates fail closed before writing:
≤ 90,000 bytes per statement by default (D1 limit 100,000), ≤ 2,000,000
bytes per row, ≤ 5 GB total. A single row over the statement limit
cannot be split as literals — do not hand-edit or hand-split the SQL;
escalate instead (a bound-parameter path would be needed).

### 4. Fresh target + import (live)

Run the direct Wrangler commands in steps 4–5 in a private shell with
the D1 credential in `CLOUDFLARE_API_TOKEN`. For the Worker deploy in
step 7 use the Workers/R2 credential as `CLOUDFLARE_API_TOKEN` and the
separate D1 credential as `CLOUDFLARE_D1_API_TOKEN`. Neither is an
application secret.

1. Create a new, private D1 `personal-website-finance` in the correct
   account. Record its ID independently. Never reuse the OpenNext tag
   database. Keep the live Worker disconnected.
2. In `$private/target.jsonc`, configure a separate Wrangler project with
   just one D1 binding `TARGET` pointing at the new ID and database name,
   with `migrations_dir` relative to that file pointing to this checkout's
   `d1/`. Use this config for all remote preparation. Apply migrations
   using `bunx wrangler d1 migrations apply TARGET --remote --config "$private/target.jsonc"`.
3. Check the migration list and count all 25 tables remotely. Require zero
   rows. Import the complete file once, watching for a nonzero exit:

```sh
bunx wrangler d1 execute TARGET --remote --config "$private/target.jsonc" \
  --file="$private/export-1/import.sql" --yes >/dev/null 2>&1
```

Do not print SQL, redirect row output to logs, or use shell tracing. On
failure, inspect the target state with counts before any retry.

### 5. Verify the actual D1 rows

Keep the target isolated. `readback-sql` produces explicit SELECTs for
all 25 tables. It returns the 64-bit login id as text only after checking
its SQLite type. A plain `SELECT *` through JS can round that id.

```sh
# Bash, in the project root. Use a new dump directory for each verification.
set -euo pipefail
mkdir -m 700 "$private/dump"
python3 scripts/finance-transfer.py readback-sql > "$private/queries.tsv"
while IFS=$'\t' read -r table query; do
  bunx wrangler d1 execute TARGET --config "$private/target.jsonc" --remote \
    --json --command "$query" > "$private/dump/$table.json" 2>/dev/null
done < "$private/queries.tsv"
bunx wrangler d1 execute TARGET --config "$private/target.jsonc" --remote \
  --json --command 'PRAGMA foreign_key_check' > "$private/fks.json" 2>/dev/null
python3 -c 'import json,sys; r, = json.load(sys.stdin); sys.exit(0 if r["success"] and r["results"] == [] else 1)' < "$private/fks.json"
python3 scripts/finance-transfer.py verify \
  --export-dir "$HOME/finance-transfer-private/export-1" \
  --target-dir "$HOME/finance-transfer-private/dump" \
  --schema-repo .
```

The verifier accepts a raw JSON array, `{"results": […]}`, or
wrangler's `[{"results": […], …}]` envelope per table, or
`<table>.jsonl` files instead. It compares canonically per the type
table (exact text for money, epoch-ms for timestamps, bit patterns for
REAL, lexeme-preserving canonical JSON), and reports per-table
`missing=`, `extra=`, `mismatched=`, `type_errors=`, `duplicate_pk=`
counts plus foreign-key violations — counts only, no row values.
`result=PASS` with zero differences and no foreign-key violations is
required. If a table exceeds a query's response limit, page it by the
full primary key into one JSONL file and verify again. Never accept a
truncated readback.

### 6. Rollback before cutover

`rollback.sql` deletes exactly the exported primary keys, child tables
first. Apply it to the same fresh target, then confirm all counts are
zero again. Never use this file on a database that has accepted live
writes. If any target rows are unexplained, preserve the database for
investigation and use a new one.

### 7. Cutover

Only after target verification, replace the local `FINANCE_DB` placeholder
in `wrangler.jsonc` with the verified ID. Preserve session, encryption,
cron and usage keys. Run checks and a dry run. While writers remain
frozen, re-read the production source immediately before deployment:

```sh
python3 scripts/finance-transfer.py verify-source \
  --export-dir "$private/export-1" --dsn-env FINANCE_PG_DSN
```

Require `tables=25 result=PASS`. This catches late writes, including
changes within a millisecond, without saving a second export. If the
read fails or anything changed, stop. Re-establish the freeze and repeat
the export, import and verification with a fresh target before deploying.
Keep the freeze in place during the switch. Deploy and verify access
control, authenticated finance pages, balances, exports, cron and R2
usage. Remove obsolete PostgreSQL runtime secrets after the checks pass.
Keep the private bundle and frozen source for recovery.

If the new Worker fails before accepting writes, restore the previous
Worker and its original bindings. After any D1 write (including a page
backfill), freeze both sides and compare changes before switching back;
an unconditional rollback would lose new records.

## Fail-closed catalogue

| Condition | Behaviour |
|---|---|
| `schema.ts` drift (any change vs the frozen hash) | Abort. Review the diff, update `EXPECTED_SCHEMA_SHA256` + `SPECS` deliberately, re-export. |
| Live catalog ≠ spec (tables/columns/type categories) | Abort before copying data. |
| `timestamptz` with sub-millisecond digits | Preserved exactly in the private archive; truncated by floor to epoch-ms in D1 (JS `Date` semantics). |
| Non-finite `float8`, or `NaN`/exponent-shaped `numeric` text | Abort. |
| Row > 2 MB, statement > limit, import > 5 GB | Abort at `make-import`; nothing is written. |
| Output inside the repo, or target path already exists | Abort; existing files are never overwritten. |
| Manifest hash/count/archive mismatch, duplicate PK, FK violation in bundle | Abort at load — the bundle was altered or the source violated its own FKs. |
| Target table nonempty (even with disjoint PKs) | The import's guard aborts atomically; the target is left intact. |
| Target missing/extra/corrupt/typoed-type rows | `verify` exits 1 with per-table counts. |
| Source changed after export | `verify-source` exits 1 with added, removed and changed counts by table. |

Known limits: dates/timestamps must be years 0001–9999; the export is
one frozen snapshot (no incremental catch-up); JSONB key order is
canonicalized (semantics and number lexemes preserved); the catalog
check and the data snapshot are sequential statements, so DDL must stay
frozen during both;
sub-millisecond timestamp digits survive only in the private archive,
not in D1.

## Tests

```sh
python3 scripts/finance-transfer.test.py
```

Synthetic only: a fake `psql` emits the exact COPY payload stream, then
the suite exercises export → SQL generation → local SQLite round-trip →
canonical verification (missing/extra/corrupt detection), FK orphan
rejection both in the bundle loader and in SQLite with enforcement on,
rollback emptying a fresh target, statement-size limits, the
nonempty-target guard, archive-tamper detection, sub-millisecond
truncation, pinned-revision/shallow-clone behaviour, and the
path/overwrite/drift refusals — asserting throughout that a synthetic
canary secret never appears in tool output.

The separate local rehearsal used a private PostgreSQL 17 cluster with
the 24 legacy migrations and 26 synthetic rows spanning all 25 tables.
Real `psql` export, SQLite rehearsal, local Wrangler migrations, SQL
import and Wrangler JSON readback matched, including a login id greater
than 2^53. Foreign-key violations: zero. The generated rollback emptied
the 25 tables. Production requires its own export and verification.
