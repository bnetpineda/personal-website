#!/usr/bin/env python3
"""Synthetic-only self-test for finance-transfer.py.

Runs a fake `psql` that emits the exact COPY payload stream the real tool
expects, then exercises export -> SQL import -> local SQLite round-trip ->
canonical verification, plus the fail-closed paths. All data is fabricated
in a temporary directory outside the repository and deleted afterwards.
No live PostgreSQL, D1, or credentials are involved. The canary string
below must never appear in any tool output.
"""

import contextlib
import hashlib
import io
import importlib.util
import json
import os
import shutil
import sqlite3
import stat
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
spec = importlib.util.spec_from_file_location("finance_transfer", HERE / "finance-transfer.py")
ft = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ft)

CHECKS = 0
CANARY = "synthetic-canary-do-not-print"
TS = "2026-01-02 03:04:05.123456+00"  # sub-ms: preserved in archive, truncated on transfer
TS2 = "2026-01-03 04:05:06+00"
HOLDING_ID = "11111111-1111-4111-8111-111111111111"
CASHFLOW_ID = "22222222-2222-4222-8222-222222222222"
CASHFLOW2_ID = "33333333-3333-4333-8333-333333333333"
RECURRING_ID = "44444444-4444-4444-8444-444444444444"
LIABILITY_ID = "55555555-5555-4555-8555-555555555555"
RULE_ID = "66666666-6666-4666-8666-666666666666"


def check(cond, label):
    global CHECKS
    CHECKS += 1
    assert cond, label


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        rc = ft.main(list(args))
    text = out.getvalue() + err.getvalue()
    check(CANARY not in text, "canary leaked into tool output")
    return rc, out.getvalue(), err.getvalue()


def srow(table, **kw):
    t = ft.TABLES[table]
    row = {c.name: None for c in t.cols}
    row.update(kw)
    assert set(kw) <= set(t.names()), f"test fixture bug in {table}"
    return row


def synthetic_rows():
    return {
        "holdings": [srow("holdings", id=HOLDING_ID, asset_class="crypto", name="Synthetic BTC",
                          symbol="BTC", quantity="0.5000", avg_cost="100.25", currency="PHP",
                          price_source="manual", last_price="120.50", price_updated_at=TS,
                          archived="false", created_at=TS, updated_at=TS2)],
        "fx_rates": [srow("fx_rates", currency="USD", rate_to_php="56.10", as_of="2026-01-01", updated_at=TS)],
        "fx_rate_history": [srow("fx_rate_history", currency="USD", rate_to_php="55.90", **{"on": "2026-01-01"})],
        "categories": [srow("categories", id="7", kind="expense", name="Synthetic food", color="#A1B2C3",
                            monthly_budget="10.50", sort_order="3", archived="false",
                            created_at=TS, updated_at=TS)],
        "liabilities": [srow("liabilities", id=LIABILITY_ID, kind="credit_card", name="Synthetic card",
                             balance="99.99", currency="PHP", credit_limit="1000.00", interest_rate="3.500",
                             due_day="15", archived="false", created_at=TS, updated_at=TS)],
        "net_worth_snapshots": [srow("net_worth_snapshots", snapshot_date="2026-01-01", assets_php="1000.00",
                                     liabilities_php="99.99", net_worth_php="900.01", invested_php="60.25",
                                     by_class='{"crypto":1.50,"cash":2}', updated_at=TS)],
        "portfolio_snapshots": [srow("portfolio_snapshots", provider="binance", snapshot_date="2026-01-01",
                                     value_usd="10.00", cost_usd="8.00", pnl_usd="2.00", source="balances",
                                     updated_at=TS)],
        "login_attempts": [srow("login_attempts", id="9007199254740993", ip_hash="synthetic-hash",
                                success="true", created_at=TS)],
        "account_connections": [srow("account_connections", provider="binance",
                                     encrypted_credentials=CANARY + "\n\"quoted\" ünïcødé 'apos' \\ backslash",
                                     enabled="true", include_in_net_worth="false",
                                     snapshot='{"balance":1.2300,"ok":true}', last_synced_at=TS,
                                     credentials_expire_on="2027-01-01", created_at=TS, updated_at=TS2)],
        "statement_balances": [srow("statement_balances", provider="wise", account="Synthetic acct",
                                    currency="USD", amount="42.00", as_of="2026-01-01",
                                    created_at=TS, updated_at=TS)],
        "imported_entries": [srow("imported_entries", id="77777777-7777-4777-8777-777777777777", provider="binance",
                                  account_key="acct", external_id="ext-1", occurred_on="2026-01-01",
                                  kind="trade", amount="1.5", currency="BTC", description="Synthetic trade",
                                  realized_pnl="0.10", trade='{"qty":2,"price":0.10}', status="posted",
                                  category_id="7", categorized_by="manual", twin_cash_flow_id=CASHFLOW_ID,
                                  created_at=TS, updated_at=TS)],
        "investment_syncs": [srow("investment_syncs", id="88888888-8888-4888-8888-888888888888", account_key="acct",
                                  scope="spot", from_date="2026-01-01", to_date="2026-01-02", cursor="cur",
                                  last_synced_at=TS, enabled="true", created_at=TS, updated_at=TS)],
        "investment_reports": [srow("investment_reports", id="99999999-9999-4999-8999-999999999999", provider="binance",
                                    file_hash="abc123", accounts='["acct-a","acct-b"]',
                                    from_date="2026-01-01", to_date="2026-01-02", entries="3", created_at=TS)],
        "category_rules": [srow("category_rules", id=RULE_ID, contains="synthetic", kind="expense",
                                category_id="7", auto_post="false", enabled="true",
                                created_at=TS, updated_at=TS)],
        "spot_fifo": [srow("spot_fifo", account_key="acct", as_of="", symbol="BTCUSDT", base_asset="BTC",
                           quote_asset="USDT", bought="2.5", sold="0", remaining="2.5", cost="12.25",
                           realized="-0.0", unmatched="0", external_fees="1")],
        "spot_fifo_meta": [srow("spot_fifo_meta", account_key="acct", as_of="", source_count="4",
                                source_hash="deadbeef", ignored_bases='["USDT"]', payment_assets="[]")],
        "category_budgets": [srow("category_budgets", category_id="7", month="2026-01", amount="500.00",
                                  created_at=TS, updated_at=TS)],
        "goals": [srow("goals", id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name="Synthetic goal",
                       measure="manual", target="1000.00", saved="10.00", archived="false", sort_order="1",
                       created_at=TS, updated_at=TS)],
        "admin_state": [srow("admin_state", id="1", session_epoch="2", updated_at=TS)],
        "ai_summaries": [srow("ai_summaries", id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", model="synthetic-model",
                              input_hash="hash", summary='{"z":1,"a":[true,null]}', created_at=TS)],
        "daily_job_runs": [srow("daily_job_runs", id="cccccccc-cccc-4ccc-8ccc-cccccccccccc", started_at=TS,
                                finished_at=TS2, steps='{"sync":{"count":2,"ok":true}}')],
        "auto_taught_payees": [srow("auto_taught_payees", id="dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                                    payee="Synthetic payee", payee_key="synthetic payee", kind="expense",
                                    category_id="7", rule_id=RULE_ID,
                                    rule_before='{"enabled":true,"categoryId":7,"autoPost":false}',
                                    entries_before="[]", created_at=TS)],
        "notification_dismissals": [srow("notification_dismissals", key="synthetic-key", dismissed_at=TS)],
        "recurring_cash_flows": [srow("recurring_cash_flows", id=RECURRING_ID, kind="expense", amount="25.00",
                                      currency="PHP", category_id="7", description="Synthetic rent",
                                      frequency="monthly", start_on="2026-01-01",
                                      handled_on='["2026-01-01"]', auto_post="true", paused="false",
                                      created_at=TS, updated_at=TS)],
        "cash_flows": [
            srow("cash_flows", id=CASHFLOW_ID, kind="expense", occurred_on="2026-01-01", amount="10.50",
                 currency="PHP", amount_php="10.50", category_id="7", description="Synthetic spend",
                 account="GCash", recurring_id=RECURRING_ID, recurring_on="2026-01-01",
                 liability_id=LIABILITY_ID, created_at=TS, updated_at=TS),
            srow("cash_flows", id=CASHFLOW2_ID, kind="income", occurred_on="2026-01-02", amount="100.00",
                 currency="USD", amount_php="5610.00", category_id="7", description="Synthetic income",
                 created_at=TS, updated_at=TS2),
        ],
    }


STUB = r'''#!/usr/bin/env python3
import csv, json, sys
SPEC = __SPEC_LITERAL__
ROWS = __ROWS_LITERAL__
ORDER = list(SPEC.keys())
FMT = {"text": "text", "uuid": "uuid", "numeric": "numeric", "int": "integer",
       "bool": "boolean", "date": "date", "timestamptz": "timestamp with time zone",
       "float8": "double precision", "jsonb": "jsonb", "array_text": "text[]",
       "array_date": "date[]"}
args = sys.argv[1:]
if "--version" in args:
    print("psql (synthetic stub)")
    raise SystemExit(0)
if "-c" in args:
    for tname, cols in SPEC.items():
        for cname, typ in cols:
            fmt = typ[5:] if typ.startswith("enum:") else FMT[typ]
            print(tname + "\t" + cname + "\t" + fmt)
    raise SystemExit(0)
script = sys.stdin.read()
assert "COPY (" in script and "REPEATABLE READ" in script and "READ ONLY" in script
out = []
for idx, tname in enumerate(ORDER):
    for row in ROWS.get(tname, []):
        vparts, nparts = [], []
        for cname, typ in SPEC[tname]:
            s = row[cname]
            if s is None:
                vparts.append("null"); nparts.append("true")
            else:
                nparts.append("false")
                if typ == "jsonb" or typ.startswith("array"):
                    vparts.append(s)
                else:
                    vparts.append(json.dumps(s, ensure_ascii=False))
        payload = '{"v":[' + ",".join(vparts) + '],"n":[' + ",".join(nparts) + "]}"
        out.append((idx, tname, payload))
if '__done__' in script:
    out.append((99, '__done__', '{}'))
out.sort(key=lambda r: (r[0], r[2]))
w = csv.writer(sys.stdout, lineterminator="\n")
w.writerow(["ord", "tbl", "payload"])
for idx, tname, payload in out:
    w.writerow([idx, tname, payload])
'''


def write_stub(path: Path, rows):
    spec_jsonable = {t.name: [(c.name, c.typ) for c in t.cols] for t in ft.SPECS}
    stub = STUB.replace("__SPEC_LITERAL__", repr(spec_jsonable)).replace("__ROWS_LITERAL__", repr(rows))
    path.write_text(stub, encoding="utf-8")
    path.chmod(0o755)


def rewrite_manifest_hash(export_dir: Path, table_name: str, rows):
    t = ft.TABLES[table_name]
    by_pk = {}
    for r in rows:
        crow = ft._canonical_row(t, r)
        by_pk[ft._pk_key(t, crow)] = crow
    mpath = export_dir / "manifest.json"
    manifest = json.loads(mpath.read_text(encoding="utf-8"))
    manifest["tables"][table_name]["sha256"] = ft._hash_canonical(t, by_pk)
    manifest["tables"][table_name]["archive_sha256"] = hashlib.sha256(
        (export_dir / f"{table_name}.jsonl").read_bytes()).hexdigest()
    manifest["tables"][table_name]["rows"] = len(rows)
    mpath.write_text(json.dumps(manifest, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def main():
    os.environ["PGHOST"] = "/synthetic-only/no-such-socket"
    os.environ["PGDATABASE"] = "synthetic"
    os.environ["TEST_SOURCE"] = f"postgresql://qa%40name:{CANARY}%21@pg.invalid/unit?sslmode=require&channel_binding=require"
    pg = ft._child_env("TEST_SOURCE")
    check(pg["PGHOST"] == "pg.invalid" and pg["PGDATABASE"] == "unit"
          and pg["PGUSER"] == "qa@name" and pg["PGPASSWORD"] == CANARY + "!"
          and pg["PGSSLMODE"] == pg["PGCHANNELBINDING"] == "require"
          and "TEST_SOURCE" not in pg, "source URL decoded into libpq variables")
    tmp_root = Path(tempfile.mkdtemp(
        prefix="finance-transfer-test-",
        dir="/tmp/opencode" if Path("/tmp/opencode").is_dir() else None,
    ))
    try:
        rows = synthetic_rows()
        check(set(rows.keys()) == set(ft.TABLES.keys()), "fixture covers all spec tables")
        bin_dir = tmp_root / "bin"
        bin_dir.mkdir()
        stub = bin_dir / "psql"
        write_stub(stub, rows)

        # check-schema: passes on the real repo HEAD, fails closed on drift.
        rc, out, err = run("check-schema", "--schema-repo", str(REPO))
        check(rc == 0 and "result=PASS" in out and "source_revision=43c17e0" in out,
              "check-schema passes at pinned revision")
        saved = ft.EXPECTED_SCHEMA_SHA256
        try:
            ft.EXPECTED_SCHEMA_SHA256 = "0" * 64
            rc, out, err = run("check-schema", "--schema-repo", str(REPO))
            check(rc == 1 and "schema drift" in err, "check-schema fails on drift")
        finally:
            ft.EXPECTED_SCHEMA_SHA256 = saved

        # Pin is to a fixed revision, not HEAD: HEAD may move to the D1 era
        # schema while the pinned legacy revision still validates; a shallow
        # clone lacking the revision fails closed until it is fetched.
        pinrepo = tmp_root / "pinrepo"
        (pinrepo / "lib" / "db").mkdir(parents=True)
        git_env = dict(os.environ, GIT_AUTHOR_NAME="Synthetic Test",
                       GIT_AUTHOR_EMAIL="synthetic@example.invalid",
                       GIT_COMMITTER_NAME="Synthetic Test",
                       GIT_COMMITTER_EMAIL="synthetic@example.invalid")

        def git(*a, cwd):
            return subprocess.run(["git", "-c", "commit.gpgsign=false", *a], cwd=cwd,
                                  env=git_env, capture_output=True, text=True)

        schema_file = pinrepo / "lib" / "db" / "schema.ts"
        check(git("init", "-q", cwd=pinrepo).returncode == 0, "pinrepo init")
        schema_file.write_text("legacy-schema\n", encoding="utf-8")
        git("add", "-A", cwd=pinrepo)
        check(git("commit", "-qm", "legacy", cwd=pinrepo).returncode == 0, "pinrepo legacy commit")
        rev_legacy = git("rev-parse", "HEAD", cwd=pinrepo).stdout.strip()
        schema_file.write_text("d1-era-schema\n", encoding="utf-8")
        git("add", "-A", cwd=pinrepo)
        check(git("commit", "-qm", "d1 era", cwd=pinrepo).returncode == 0, "pinrepo d1-era commit")
        saved_sha, saved_rev = ft.EXPECTED_SCHEMA_SHA256, ft.SOURCE_REVISION
        try:
            ft.EXPECTED_SCHEMA_SHA256 = hashlib.sha256(b"legacy-schema\n").hexdigest()
            ft.SOURCE_REVISION = rev_legacy
            rc, out, err = run("check-schema", "--schema-repo", str(pinrepo))
            check(rc == 0 and f"source_revision={rev_legacy}" in out,
                  "pinned revision validates despite HEAD having moved on")
            shallow = tmp_root / "pinrepo-shallow"
            check(subprocess.run(["git", "clone", "-q", "--depth", "1", f"file://{pinrepo}", str(shallow)],
                                 capture_output=True).returncode == 0, "shallow clone created")
            rc, out, err = run("check-schema", "--schema-repo", str(shallow))
            check(rc == 1 and "not available" in err, "shallow clone without pin fails closed")
            fetched = git("fetch", "-q", "--depth=1", "origin", rev_legacy, cwd=shallow)
            if fetched.returncode != 0:
                fetched = git("fetch", "-q", "--unshallow", "origin", cwd=shallow)
            check(fetched.returncode == 0, "pinned revision fetchable into shallow clone")
            rc, out, err = run("check-schema", "--schema-repo", str(shallow))
            check(rc == 0, "pinned revision validates after fetch into shallow clone")
        finally:
            ft.EXPECTED_SCHEMA_SHA256, ft.SOURCE_REVISION = saved_sha, saved_rev

        # Fail-closed output paths.
        repo_out = HERE / "definitely-not-created-by-test"
        check(not repo_out.exists(), "precondition: repo probe path absent")
        rc, out, err = run("export", "--out", str(repo_out), "--psql", str(stub), "--schema-repo", str(REPO))
        check(rc == 1 and not repo_out.exists(), "export refuses output inside repository")
        existing = tmp_root / "existing"
        existing.mkdir()
        sentinel = existing / "sentinel.txt"
        sentinel.write_text("sentinel", encoding="utf-8")
        rc, out, err = run("export", "--out", str(existing), "--psql", str(stub), "--schema-repo", str(REPO))
        check(rc == 1 and sentinel.read_text(encoding="utf-8") == "sentinel", "export refuses existing output dir")

        # Export from the stub psql.
        export_dir = tmp_root / "export-1"
        rc, out, err = run("export", "--out", str(export_dir), "--psql", str(stub), "--schema-repo", str(REPO))
        check(rc == 0 and "result=PASS" in out, "export succeeds")
        check(stat.S_IMODE(export_dir.stat().st_mode) == 0o700, "export dir is 0700")
        check(stat.S_IMODE((export_dir / "manifest.json").stat().st_mode) == 0o600, "manifest is 0600")
        check(not (export_dir / "ai_usage_snapshots.jsonl").exists(), "ai_usage_snapshots excluded")

        data = ft.load_export(export_dir)
        check(sum(len(v) for v in data.rows.values()) == 26, "export row total")
        nw = data.rows["net_worth_snapshots"][0]["by_class"]
        canon = data.canonical["net_worth_snapshots"]
        only = next(iter(canon.values()))
        check(only["by_class"] == '{"cash":2,"crypto":1.50}', "jsonb canonical keeps number lexemes, sorts keys")
        check(nw == '{"cash":2,"crypto":1.50}', "export stores canonical jsonb text (lexemes preserved)")
        holdings_text = (export_dir / "holdings.jsonl").read_text(encoding="utf-8")
        check(TS in holdings_text, "sub-ms timestamptz original preserved exactly in archive")

        # An unchanged target alone cannot detect a late write on the source.
        verify_source = ("verify-source", "--export-dir", str(export_dir), "--psql", str(stub),
                         "--schema-repo", str(REPO))
        rc, out, err = run(*verify_source)
        check(rc == 0 and "tables=25 result=PASS" in out, "frozen source matches the export")
        late = synthetic_rows()
        late["holdings"][0]["price_updated_at"] = TS.replace("123456", "123457")
        late["cash_flows"].pop()
        late["notification_dismissals"].append(srow("notification_dismissals", key=CANARY, dismissed_at=TS2))
        write_stub(stub, late)
        rc, out, err = run(*verify_source)
        check(rc == 1 and "result=FAIL" in out and "table=holdings removed=0 added=0 changed=1" in out
              and "table=cash_flows removed=1" in out and "table=notification_dismissals removed=0 added=1" in out,
              "source recheck catches edits within one millisecond, deletes and new keys")
        write_stub(stub, rows)

        # SQL import generation + statement limit.
        sql_out = tmp_root / "import.sql"
        rb_out = tmp_root / "rollback.sql"
        rc, out, err = run("make-import", "--export-dir", str(export_dir), "--sql-out", str(sql_out),
                           "--rollback-out", str(rb_out), "--schema-repo", str(REPO))
        check(rc == 0, "make-import succeeds")
        sql_lines = sql_out.read_text(encoding="utf-8").splitlines()
        stmts = [ln for ln in sql_lines if any(ln.startswith(f'INSERT INTO "{t.name}"') for t in ft.SPECS)]
        check(len(stmts) == 26, "one INSERT per row")
        check(all(len(s.encode("utf-8")) <= 90000 for s in stmts), "statements within D1 limit")
        check(any(ln.startswith('CREATE TABLE "_finance_transfer_guard"') for ln in sql_lines),
              "nonempty-target guard present in generated SQL")
        _buf, _nstmt = "", 0
        for _ln in sql_lines:
            _buf += _ln + "\n"
            if sqlite3.complete_statement(_buf):
                _nstmt += 1
                _buf = ""
        check(_nstmt == 29 and not _buf.strip(),
              "generated SQL file splits into 29 complete terminated statements")
        check(CANARY in sql_out.read_text(encoding="utf-8"), "synthetic credential is in the private SQL file")
        rc, out, err = run("make-import", "--export-dir", str(export_dir), "--sql-out", str(sql_out),
                           "--schema-repo", str(REPO))
        check(rc == 1, "make-import refuses to overwrite")
        rc, out, err = run("make-import", "--export-dir", str(export_dir), "--sql-out", str(tmp_root / "tiny.sql"),
                           "--max-statement-bytes", "10", "--schema-repo", str(REPO))
        check(rc == 1 and "exceeds" in err, "statement-size fail-closed")

        # Local SQLite round-trip.
        db_path = tmp_root / "target.sqlite3"
        rc, out, err = run("apply-sqlite", "--export-dir", str(export_dir), "--sqlite", str(db_path),
                           "--schema-repo", str(REPO))
        check(rc == 0 and "result=PASS" in out, "apply-sqlite round-trip verifies")
        conn = sqlite3.connect(str(db_path))
        q = conn.execute('SELECT quantity, archived, price_updated_at FROM holdings WHERE id=?', (HOLDING_ID,)).fetchone()
        check(q[0] == "0.5000" and type(q[0]) is str, "numeric money stays exact text")
        check(q[1] == 0 and type(q[1]) is int, "boolean stored as INTEGER 0")
        expect_ms = ft._epoch_ms_from_pg_text("holdings", "price_updated_at", TS)
        check(q[2] == expect_ms and type(q[2]) is int, "timestamptz stored as epoch-ms int")
        lid = conn.execute("SELECT id FROM login_attempts").fetchone()[0]
        check(lid == 9007199254740993, "bigserial preserved beyond float53")
        fl = conn.execute("SELECT bought, realized FROM spot_fifo").fetchone()
        check(fl[0] == 2.5 and type(fl[0]) is float, "float8 stored as REAL")
        # Direct FK enforcement on the D1-shaped local schema (synthetic failure).
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            conn.execute(
                "INSERT INTO cash_flows (id, kind, occurred_on, amount, currency, amount_php, category_id,"
                " description, created_at, updated_at) VALUES (?, 'expense', '2026-01-01', '1.00', 'PHP',"
                " '1.00', 999, 'orphan', 0, 0)",
                ("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",),
            )
            fk_blocked = False
        except sqlite3.IntegrityError as exc:
            fk_blocked = "FOREIGN KEY" in str(exc)
            conn.rollback()
        check(fk_blocked, "orphan child insert is rejected by FK enforcement")
        for invalid_day in ("2026-02-29", "2026-13-01"):
            try:
                conn.execute("UPDATE cash_flows SET occurred_on=?", (invalid_day,))
                rejected = False
            except sqlite3.IntegrityError as exc:
                rejected = "CHECK" in str(exc)
            conn.rollback()
            check(rejected, "invalid calendar day rejected")
        conn.close()

        # Verify against the SQLite target; missing / extra / corrupted rows.
        rc, out, err = run("verify", "--export-dir", str(export_dir), "--sqlite", str(db_path), "--schema-repo", str(REPO))
        check(rc == 0 and "result=PASS" in out, "verify passes on round-tripped target")

        db_missing = tmp_root / "missing.sqlite3"
        shutil.copy(db_path, db_missing)
        c2 = sqlite3.connect(str(db_missing))
        c2.execute("DELETE FROM holdings WHERE id=?", (HOLDING_ID,))
        c2.commit(); c2.close()
        rc, out, err = run("verify", "--export-dir", str(export_dir), "--sqlite", str(db_missing), "--schema-repo", str(REPO))
        check(rc == 1 and "table=holdings" in out and "missing=1" in out, "missing row detected")
        check(HOLDING_ID not in out + err, "verify output contains no row values")

        db_extra = tmp_root / "extra.sqlite3"
        shutil.copy(db_path, db_extra)
        c3 = sqlite3.connect(str(db_extra))
        c3.execute("INSERT INTO categories (id, kind, name, color, monthly_budget, sort_order, archived,"
                   " created_at, updated_at) VALUES (8, 'income', 'Extra', '#000000', NULL, 0, 0, 0, 0)")
        c3.commit(); c3.close()
        rc, out, err = run("verify", "--export-dir", str(export_dir), "--sqlite", str(db_extra), "--schema-repo", str(REPO))
        check(rc == 1 and "table=categories" in out and "extra=1" in out, "extra row detected")

        db_corrupt = tmp_root / "corrupt.sqlite3"
        shutil.copy(db_path, db_corrupt)
        c4 = sqlite3.connect(str(db_corrupt))
        c4.execute("UPDATE categories SET monthly_budget='10.51' WHERE id=7")
        c4.commit(); c4.close()
        rc, out, err = run("verify", "--export-dir", str(export_dir), "--sqlite", str(db_corrupt), "--schema-repo", str(REPO))
        check(rc == 1 and "mismatched=1" in out, "corrupted numeric text detected")

        # Generated SQL refuses a nonempty target atomically (guard CHECK).
        db_nonempty = tmp_root / "nonempty.sqlite3"
        shutil.copy(db_path, db_nonempty)
        c9 = sqlite3.connect(str(db_nonempty))
        c9.execute("INSERT INTO categories (id, kind, name, color, monthly_budget, sort_order, archived,"
                   " created_at, updated_at) VALUES (8, 'income', 'Sentinel', '#000000', NULL, 0, 0, 0, 0)")
        c9.commit(); c9.close()
        c10 = sqlite3.connect(str(db_nonempty))
        c10.isolation_level = None
        c10.execute("PRAGMA foreign_keys = ON")
        c10.execute("BEGIN IMMEDIATE")
        guard_blocked = False
        try:
            for stmt in [ln for ln in sql_lines if not ln.startswith("--")]:
                c10.execute(stmt)
        except sqlite3.IntegrityError:
            guard_blocked = True
        if guard_blocked:
            c10.execute("ROLLBACK")
        else:
            c10.execute("COMMIT")
        cats = c10.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
        holds = c10.execute("SELECT COUNT(*) FROM holdings").fetchone()[0]
        guard_left = c10.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE name='_finance_transfer_guard'").fetchone()[0]
        c10.close()
        check(guard_blocked and cats == 2 and holds == 1 and guard_left == 0,
              "import SQL aborts on nonempty target and leaves it intact")

        # Tampering a sub-ms original (same truncated ms) breaks the archive hash.
        arch_dir = tmp_root / "export-archivetamper"
        shutil.copytree(export_dir, arch_dir)
        hpath = arch_dir / "holdings.jsonl"
        hpath.write_text(hpath.read_text(encoding="utf-8").replace(
            "2026-01-02 03:04:05.123456+00", "2026-01-02 03:04:05.123999+00"), encoding="utf-8")
        try:
            ft.load_export(arch_dir)
            arch_blocked = ""
        except ft.TransferError as e:
            arch_blocked = str(e)
        check("archive hash" in arch_blocked and "123999" not in arch_blocked,
              "archive tamper detected without echoing values")

        # FK-orphan export bundle fails closed at load (hash repaired by test).
        orphan_dir = tmp_root / "export-orphan"
        shutil.copytree(export_dir, orphan_dir)
        cf_path = orphan_dir / "cash_flows.jsonl"
        cf_rows = ft._load_jsonl(cf_path, "cash_flows")
        cf_rows[0]["category_id"] = "999"
        cf_path.write_text("".join(json.dumps(r) + "\n" for r in cf_rows), encoding="utf-8")
        rewrite_manifest_hash(orphan_dir, "cash_flows", cf_rows)
        try:
            ft.load_export(orphan_dir)
            orphan_blocked = False
            orphan_msg = ""
        except ft.TransferError as e:
            orphan_blocked = True
            orphan_msg = str(e)
        check(orphan_blocked and "foreign key" in orphan_msg, "orphan FK in export rejected")
        check("999" not in orphan_msg, "FK error contains no row values")

        # Target-dir verification from dumps (JSONL, then wrangler-style JSON).
        rc, out, err = run("readback-sql")
        queries = dict(line.split("\t", 1) for line in out.splitlines())
        check(rc == 0 and set(queries) == set(ft.TABLES), "readback queries cover the entire schema")
        for mode in ("jsonl", "json"):
            dump_dir = tmp_root / f"dump-{mode}"
            dump_dir.mkdir()
            c5 = sqlite3.connect(str(db_path))
            for t in ft.SPECS:
                cur = c5.execute(queries[t.name] if mode == "json" else f'SELECT * FROM "{t.name}"')
                names = [d[0] for d in cur.description]
                dicts = [dict(zip(names, r)) for r in cur.fetchall()]
                if mode == "jsonl":
                    (dump_dir / f"{t.name}.jsonl").write_text(
                        "".join(json.dumps(d) + "\n" for d in dicts), encoding="utf-8")
                else:
                    if t.name == "login_attempts":
                        check(dicts[0]["__id64"] == "9007199254740993", "64-bit readback avoids JS Number rounding")
                    (dump_dir / f"{t.name}.json").write_text(
                        json.dumps([{"results": dicts, "success": True}]), encoding="utf-8")
            c5.close()
            rc, out, err = run("verify", "--export-dir", str(export_dir), "--target-dir", str(dump_dir),
                               "--schema-repo", str(REPO))
            check(rc == 0 and "result=PASS" in out, f"verify passes from {mode} target dumps")
        (dump_dir / "login_attempts.json").write_text('[{"success":false,"results":[]}]', encoding="utf-8")
        rc, out, err = run("verify", "--export-dir", str(export_dir), "--target-dir", str(dump_dir))
        check(rc == 1 and "unsuccessful target query" in err, "failed query cannot masquerade as an empty table")

        # Unit fail-closed conversions (error text must not echo the value).
        for col, value, needle in (
            (ft.Col("x", "timestamptz", True, None), "2026-01-01 00:00:00", "2026"),
            (ft.Col("x", "float8", True, None), "NaN", "NaN"),
            (ft.Col("x", "numeric", True, None), "1e2", "1e2"),
        ):
            try:
                ft.canonical_from_text("t", col, value)
                raised = None
            except ft.TransferError as e:
                raised = str(e)
            check(raised is not None and needle not in raised, f"rejects bad {col.typ} without echoing it")

        # Sub-ms truncation matches JS Date field truncation (floor to ms).
        tcol = ft.Col("x", "timestamptz", True, None)
        check(ft.canonical_from_text("t", tcol, "2026-01-02 03:04:05.123456+00")
              == ft.canonical_from_text("t", tcol, "2026-01-02 03:04:05.123+00"),
              "sub-ms digits truncate to epoch ms")
        check(ft.canonical_from_text("t", tcol, "1969-12-31 23:59:59.999500+00") == -1,
              "pre-1970 sub-ms truncates by floor (JS Date semantics)")

        # Rollback SQL deletes the synthetic rows on a copy of the target.
        rb_db = tmp_root / "rollback.sqlite3"
        shutil.copy(db_path, rb_db)
        c6 = sqlite3.connect(str(rb_db))
        c6.isolation_level = None
        c6.execute("PRAGMA foreign_keys = ON")
        c6.execute("BEGIN")
        for stmt in rb_out.read_text(encoding="utf-8").splitlines():
            if stmt.startswith("DELETE"):
                c6.execute(stmt)
        remaining = sum(c6.execute(f'SELECT COUNT(*) FROM "{t.name}"').fetchone()[0] for t in ft.SPECS)
        c6.execute("COMMIT")
        c6.close()
        check(remaining == 0, "rollback SQL empties the fresh target")
    finally:
        shutil.rmtree(tmp_root, ignore_errors=True)
    print(f"finance-transfer self-test PASS checks={CHECKS}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
