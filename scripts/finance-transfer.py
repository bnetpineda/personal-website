#!/usr/bin/env python3
"""Offline, fail-closed one-time PostgreSQL -> D1 finance data transfer.

This tool only moves data between a private offline export bundle and
offline SQL/SQLite artifacts. It never connects to Cloudflare, never reads
.env files, and never wires any live D1 binding or deployment config.
Apply the generated SQL to a fresh D1 database with the documented
cutover procedure (see docs/finance-transfer.md), then verify the actual
target rows with `verify` and the frozen source with `verify-source`.

Safety invariants:
  * One read-only REPEATABLE READ PostgreSQL transaction for the catalog of
    values: every finance table is copied in a single COPY statement, so
    all rows come from one snapshot.
  * The embedded table spec must match the pinned legacy schema at
    SOURCE_REVISION (`git show <rev>:lib/db/schema.ts`, by SHA-256) and
    the live PostgreSQL catalog, or the export aborts. HEAD is never
    used: after the D1 cutover commit, HEAD is the D1 schema, not PG.
  * Money/numeric values are exact text end to end; they are never parsed
    as floats. The only float parsing is for genuine float8 columns,
    compared by IEEE-754 bit pattern (+0.0/-0.0 unified: SQLite REAL
    does not preserve the sign of zero).
  * Output bundles are refused inside the repository, written 0600 inside
    a 0700 directory, and created by atomic rename from a staging dir.
  * Errors and reports contain table/column names and counts only --
    never row values, secrets, or connection strings.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import re
import shutil
import sqlite3
import struct
import subprocess
import sys
import threading
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import NamedTuple
from urllib.parse import parse_qsl, unquote, urlsplit

# Fixed immutable legacy (PostgreSQL-era) source revision. The drift check
# reads `git show <SOURCE_REVISION>:lib/db/schema.ts>` -- never HEAD, which
# after the D1 commit describes the D1 schema. In a shallow clone this
# revision may be absent; fetch it explicitly (see docs/finance-transfer.md).
SOURCE_REVISION = "43c17e0d171b1de39ded8a5dac8659cf1ee58e1e"
# SHA-256 of lib/db/schema.ts at SOURCE_REVISION, frozen with the spec
# below. `check-schema` recomputes it; any change at all fails closed
# until a human reviews the diff and deliberately updates both constants.
EXPECTED_SCHEMA_SHA256 = "c309c13e5c9d332fa86f8ca5f253595a978cec138a942d9f5527b8c4d608fbc2"
SCHEMA_PATH_IN_REPO = "lib/db/schema.ts"
EXCLUDED_TABLE = "ai_usage_snapshots"  # moves separately to private R2
EXPORT_FORMAT = "finance-transfer-export/1"

# Cloudflare D1 limits (developers.cloudflare.com/d1/platform/limits):
# 100,000-byte maximum SQL statement, 2,000,000-byte maximum string/row,
# 5 GB maximum `wrangler d1 execute --file` import. Stay below with margin.
MAX_D1_STATEMENT_BYTES = 100_000
DEFAULT_MAX_STATEMENT_BYTES = 90_000
MAX_ROW_BYTES = 2_000_000
MAX_IMPORT_BYTES = 5_000_000_000
SQLITE_INT64_MIN = -(2**63)
SQLITE_INT64_MAX = 2**63 - 1


class TransferError(Exception):
    """Operator-facing failure. Messages must never contain row values."""


class Col(NamedTuple):
    name: str
    typ: str  # text|enum:X|uuid|numeric|int|bool|date|timestamptz|float8|jsonb|array_text|array_date
    notnull: bool
    fk: tuple[str, str, str | None] | None  # (parent table, parent column, ON DELETE action)


class Table(NamedTuple):
    name: str
    pk: tuple[str, ...]
    cols: tuple[Col, ...]

    def col(self, name: str) -> Col:
        for c in self.cols:
            if c.name == name:
                return c
        raise KeyError(name)

    def names(self) -> list[str]:
        return [c.name for c in self.cols]


# Frozen from lib/db/schema.ts at SOURCE_REVISION (25 tables; ai_usage_snapshots excluded).
# Column types are the PostgreSQL-side categories. The D1-side SQLite type
# for each category is defined in SQLITE_TYPE below and in the runbook.
SPECS: tuple[Table, ...] = (
    Table('holdings',('id',),(Col('id','uuid',True,None), Col('asset_class','enum:asset_class',True,None), Col('name','text',True,None), Col('symbol','text',False,None), Col('platform','text',False,None), Col('quantity','numeric',True,None), Col('avg_cost','numeric',True,None), Col('currency','text',True,None), Col('price_source','enum:price_source',True,None), Col('price_ref','text',False,None), Col('last_price','numeric',False,None), Col('price_updated_at','timestamptz',False,None), Col('archived','bool',True,None), Col('notes','text',False,None), Col('statement_source','text',False,None), Col('statement_as_of','date',False,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('fx_rates',('currency',),(Col('currency','text',True,None), Col('rate_to_php','numeric',True,None), Col('as_of','date',True,None), Col('updated_at','timestamptz',True,None))),
    Table('fx_rate_history',('currency', 'on'),(Col('currency','text',True,None), Col('on','date',True,None), Col('rate_to_php','numeric',True,None))),
    Table('categories',('id',),(Col('id','int',True,None), Col('kind','enum:cash_flow_kind',True,None), Col('name','text',True,None), Col('color','text',True,None), Col('monthly_budget','numeric',False,None), Col('sort_order','int',True,None), Col('archived','bool',True,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('cash_flows',('id',),(Col('id','uuid',True,None), Col('kind','enum:cash_flow_kind',True,None), Col('occurred_on','date',True,None), Col('amount','numeric',True,None), Col('currency','text',True,None), Col('amount_php','numeric',True,None), Col('category_id','int',True,('categories','id','restrict')), Col('description','text',True,None), Col('account','text',False,None), Col('notes','text',False,None), Col('recurring_id','uuid',False,('recurring_cash_flows','id','set null')), Col('recurring_on','date',False,None), Col('liability_id','uuid',False,('liabilities','id','set null')), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('recurring_cash_flows',('id',),(Col('id','uuid',True,None), Col('kind','enum:cash_flow_kind',True,None), Col('amount','numeric',True,None), Col('currency','text',True,None), Col('category_id','int',True,('categories','id','restrict')), Col('description','text',True,None), Col('account','text',False,None), Col('notes','text',False,None), Col('frequency','enum:recurrence_frequency',True,None), Col('start_on','date',True,None), Col('second_day','int',False,None), Col('end_on','date',False,None), Col('next_on','date',False,None), Col('handled_on','array_date',True,None), Col('auto_post','bool',True,None), Col('paused','bool',True,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('liabilities',('id',),(Col('id','uuid',True,None), Col('kind','enum:liability_kind',True,None), Col('name','text',True,None), Col('lender','text',False,None), Col('balance','numeric',True,None), Col('currency','text',True,None), Col('credit_limit','numeric',False,None), Col('interest_rate','numeric',False,None), Col('due_day','int',False,None), Col('min_payment','numeric',False,None), Col('archived','bool',True,None), Col('notes','text',False,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('net_worth_snapshots',('snapshot_date',),(Col('snapshot_date','date',True,None), Col('assets_php','numeric',True,None), Col('liabilities_php','numeric',True,None), Col('net_worth_php','numeric',True,None), Col('invested_php','numeric',True,None), Col('by_class','jsonb',True,None), Col('updated_at','timestamptz',True,None))),
    Table('portfolio_snapshots',('provider', 'snapshot_date'),(Col('provider','text',True,None), Col('snapshot_date','date',True,None), Col('value_usd','numeric',True,None), Col('cost_usd','numeric',False,None), Col('pnl_usd','numeric',False,None), Col('source','text',True,None), Col('updated_at','timestamptz',True,None))),
    Table('login_attempts',('id',),(Col('id','int',True,None), Col('ip_hash','text',True,None), Col('success','bool',True,None), Col('created_at','timestamptz',True,None))),
    Table('account_connections',('provider',),(Col('provider','text',True,None), Col('encrypted_credentials','text',True,None), Col('enabled','bool',True,None), Col('include_in_net_worth','bool',True,None), Col('snapshot','jsonb',False,None), Col('last_attempt_at','timestamptz',False,None), Col('last_synced_at','timestamptz',False,None), Col('error','text',False,None), Col('credentials_expire_on','date',False,None), Col('history_synced_at','timestamptz',False,None), Col('history_error','text',False,None), Col('history_coverage','jsonb',False,None), Col('sync_lease','uuid',False,None), Col('lease_expires_at','timestamptz',False,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('statement_balances',('provider', 'account', 'currency'),(Col('provider','text',True,None), Col('account','text',True,None), Col('currency','text',True,None), Col('amount','numeric',True,None), Col('as_of','date',True,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('imported_entries',('id',),(Col('id','uuid',True,None), Col('provider','text',True,None), Col('account_key','text',True,None), Col('external_id','text',True,None), Col('occurred_on','date',True,None), Col('kind','text',True,None), Col('amount','numeric',True,None), Col('currency','text',True,None), Col('description','text',True,None), Col('realized_pnl','numeric',False,None), Col('trade','jsonb',False,None), Col('status','text',True,None), Col('category_id','int',False,('categories','id','set null')), Col('transfer_id','uuid',False,None), Col('categorized_by','text',False,None), Col('ai_reason','text',False,None), Col('ai_suggestion','text',False,None), Col('ai_attempted_at','timestamptz',False,None), Col('twin_cash_flow_id','uuid',False,('cash_flows','id','set null')), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('investment_syncs',('id',),(Col('id','uuid',True,None), Col('account_key','text',True,None), Col('scope','text',True,None), Col('from_date','date',True,None), Col('to_date','date',True,None), Col('cursor','text',True,None), Col('completed_at','timestamptz',False,None), Col('last_synced_at','timestamptz',False,None), Col('enabled','bool',True,None), Col('error','text',False,None), Col('lease','uuid',False,None), Col('lease_expires_at','timestamptz',False,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('investment_reports',('id',),(Col('id','uuid',True,None), Col('provider','text',True,None), Col('file_hash','text',True,None), Col('accounts','jsonb',True,None), Col('from_date','date',True,None), Col('to_date','date',True,None), Col('entries','int',True,None), Col('created_at','timestamptz',True,None))),
    Table('category_rules',('id',),(Col('id','uuid',True,None), Col('contains','text',True,None), Col('provider','text',False,None), Col('kind','enum:cash_flow_kind',True,None), Col('category_id','int',True,('categories','id','cascade')), Col('auto_post','bool',True,None), Col('enabled','bool',True,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('spot_fifo',('account_key', 'as_of', 'symbol'),(Col('account_key','text',True,None), Col('as_of','text',True,None), Col('symbol','text',True,None), Col('base_asset','text',True,None), Col('quote_asset','text',True,None), Col('bought','float8',True,None), Col('sold','float8',True,None), Col('remaining','float8',True,None), Col('cost','float8',True,None), Col('realized','float8',True,None), Col('unmatched','int',True,None), Col('external_fees','int',True,None))),
    Table('spot_fifo_meta',('account_key', 'as_of'),(Col('account_key','text',True,None), Col('as_of','text',True,None), Col('source_count','int',True,None), Col('source_hash','text',True,None), Col('ignored_bases','array_text',True,None), Col('payment_assets','array_text',True,None))),
    Table('category_budgets',('category_id', 'month'),(Col('category_id','int',True,('categories','id','cascade')), Col('month','text',True,None), Col('amount','numeric',False,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('goals',('id',),(Col('id','uuid',True,None), Col('name','text',True,None), Col('measure','text',True,None), Col('target','numeric',True,None), Col('saved','numeric',False,None), Col('target_on','date',False,None), Col('archived','bool',True,None), Col('sort_order','int',True,None), Col('created_at','timestamptz',True,None), Col('updated_at','timestamptz',True,None))),
    Table('admin_state',('id',),(Col('id','int',True,None), Col('session_epoch','int',True,None), Col('updated_at','timestamptz',True,None))),
    Table('ai_summaries',('id',),(Col('id','uuid',True,None), Col('model','text',True,None), Col('input_hash','text',True,None), Col('summary','jsonb',True,None), Col('created_at','timestamptz',True,None))),
    Table('daily_job_runs',('id',),(Col('id','uuid',True,None), Col('started_at','timestamptz',True,None), Col('finished_at','timestamptz',True,None), Col('steps','jsonb',True,None))),
    Table('auto_taught_payees',('id',),(Col('id','uuid',True,None), Col('payee','text',True,None), Col('payee_key','text',True,None), Col('kind','enum:cash_flow_kind',True,None), Col('category_id','int',True,('categories','id','cascade')), Col('rule_id','uuid',False,('category_rules','id','set null')), Col('rule_before','jsonb',False,None), Col('entries_before','jsonb',True,None), Col('created_at','timestamptz',True,None), Col('undone_at','timestamptz',False,None))),
    Table('notification_dismissals',('key',),(Col('key','text',True,None), Col('dismissed_at','timestamptz',True,None))),
)

TABLES: dict[str, Table] = {t.name: t for t in SPECS}
TEXT_TYPES = {"text", "uuid", "date", "numeric", "jsonb", "array_text", "array_date"}
INT_TYPES = {"int", "bool", "timestamptz"}  # timestamptz -> INTEGER epoch-ms in D1
SQLITE_TYPE = {
    "text": "TEXT",
    "uuid": "TEXT",
    "date": "TEXT",
    "numeric": "TEXT",
    "jsonb": "TEXT",
    "array_text": "TEXT",
    "array_date": "TEXT",
    "int": "INTEGER",
    "bool": "INTEGER",
    "timestamptz": "INTEGER",
    "float8": "REAL",
}
_IDENT_RE = re.compile(r"^[a-z_][a-z0-9_]*$")


def _is_text_type(typ: str) -> bool:
    return typ in TEXT_TYPES or typ.startswith("enum:")


def _sqlite_type(typ: str) -> str:
    if typ.startswith("enum:"):
        return "TEXT"
    return SQLITE_TYPE[typ]


def _validate_spec() -> None:
    if len(SPECS) != 25:
        raise TransferError("internal spec error: expected 25 finance tables")
    if EXCLUDED_TABLE in TABLES:
        raise TransferError("internal spec error: excluded table present in spec")
    for t in SPECS:
        if not _IDENT_RE.match(t.name) or not (1 <= len(t.cols) <= 100):
            raise TransferError("internal spec error: bad table shape")
        names = t.names()
        if len(set(names)) != len(names):
            raise TransferError(f"internal spec error: duplicate column in {t.name}")
        for n in names:
            if not _IDENT_RE.match(n):
                raise TransferError("internal spec error: bad column name")
        for pk in t.pk:
            if pk not in names:
                raise TransferError(f"internal spec error: bad primary key in {t.name}")
        for c in t.cols:
            base = c.typ.split(":", 1)[0]
            if base not in SQLITE_TYPE and not c.typ.startswith("enum:"):
                raise TransferError("internal spec error: bad column type")
            if c.fk is not None:
                parent, pcol, _action = c.fk
                if parent not in TABLES or pcol not in TABLES[parent].pk or len(TABLES[parent].pk) != 1:
                    raise TransferError("internal spec error: bad foreign key")


_validate_spec()


def import_order() -> list[str]:
    """Parent-before-child order from the FK graph (Kahn, spec-order stable)."""
    done: list[str] = []
    done_set: set[str] = set()
    remaining = list(SPECS)
    while remaining:
        ready = [
            t
            for t in remaining
            if all(c.fk[0] in done_set for c in t.cols if c.fk is not None and c.fk[0] != t.name)
        ]
        if not ready:
            raise TransferError("internal spec error: foreign key cycle")
        for t in ready:
            done.append(t.name)
            done_set.add(t.name)
            remaining.remove(t)
    return done


IMPORT_ORDER = import_order()


def _spec_sha256() -> str:
    doc = [
        [t.name, list(t.pk), [[c.name, c.typ, c.notnull, list(c.fk) if c.fk else None] for c in t.cols]]
        for t in SPECS
    ]
    return hashlib.sha256(json.dumps(doc, separators=(",", ":")).encode("utf-8")).hexdigest()


# --------------------------------------------------------------------------
# Canonical values. Export rows store every PostgreSQL value as text (or
# null): numeric/money as the exact PostgreSQL ::text, timestamptz as the
# original ::text, jsonb/arrays as canonical JSON text (number lexemes
# preserved), float8 as PostgreSQL ::text. Canonical comparable forms:
# text-ish -> str, int/bool/timestamptz(epoch-ms) -> int,
# float8 -> "f64:<hex of big-endian IEEE-754 bytes>"; timestamptz ->
# epoch-ms truncated (floor) from the preserved original text.
# --------------------------------------------------------------------------

_INT_RE = re.compile(r"^-?\d+$")
_NUMERIC_RE = re.compile(r"^-?\d+(?:\.\d+)?$")
_DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
_UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
_TS_RE = re.compile(
    r"^(\d{4})-(\d{2})-(\d{2})[ ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?"
    r"(Z|[+-]\d{2}(?::?\d{2})?(?::?\d{2})?)$"
)
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


class _Num(str):
    """A JSON number kept as its exact lexeme (never float-parsed jsonb)."""


class _TargetInt(str):
    """A JSON number (integer lexeme) seen in a target dump file."""


class _TargetFloat(str):
    """A JSON number (float lexeme) seen in a target dump file."""


def _no_dup_object(pairs):
    obj = {}
    for k, v in pairs:
        if k in obj:
            raise TransferError("duplicate JSON object key")
        obj[k] = v
    return obj


def _reject_json_constant(_value):
    raise TransferError("non-JSON numeric constant in JSON text")


def _parse_json_text(text: str):
    return json.loads(
        text,
        parse_int=_Num,
        parse_float=_Num,
        parse_constant=_reject_json_constant,
        object_pairs_hook=_no_dup_object,
    )


def _canonical_json(value) -> str:
    """Canonical JSON text: sorted keys, no spaces, number lexemes verbatim."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, _Num):
        return str(value)
    if type(value) is str:
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, list):
        return "[" + ",".join(_canonical_json(v) for v in value) + "]"
    if isinstance(value, dict):
        parts = []
        for k in sorted(value.keys()):
            if type(k) is not str:
                raise TransferError("JSON object key is not text")
            parts.append(json.dumps(k, ensure_ascii=False, separators=(",", ":")) + ":" + _canonical_json(value[k]))
        return "{" + ",".join(parts) + "}"
    if type(value) is int:
        return str(value)
    raise TransferError("unsupported JSON value in canonicalisation")


def _check_utf8(table: str, col: str, s: str) -> None:
    if "\x00" in s:
        raise TransferError(f"NUL byte in text value in {table}.{col}")
    try:
        s.encode("utf-8", "strict")
    except UnicodeEncodeError:
        raise TransferError(f"invalid UTF-8 text in {table}.{col}") from None


def _epoch_ms_from_pg_text(table: str, col: str, s: str) -> int:
    m = _TS_RE.match(s)
    if not m:
        raise TransferError(f"unsupported timestamptz format in {table}.{col}")
    year, mon, day, hh, mm, ss = (int(m.group(i)) for i in range(1, 7))
    frac = m.group(7) or ""
    micro = int(frac.ljust(6, "0")) if frac else 0
    # Sub-millisecond digits are preserved verbatim in the private export
    # archive; only the D1 epoch-ms value truncates (floor, below).
    off = m.group(8)
    if off == "Z":
        offset = timezone.utc
    else:
        digits = off[1:].replace(":", "")
        digits = digits.ljust(6, "0")  # HH -> HH0000, HHMM -> HHMM00
        oh, om, osec = int(digits[0:2]), int(digits[2:4]), int(digits[4:6])
        if oh > 23 or om > 59 or osec > 59:
            raise TransferError(f"timestamptz offset out of range in {table}.{col}")
        delta = timedelta(hours=oh, minutes=om, seconds=osec)
        offset = timezone(delta if off[0] == "+" else -delta)
    try:
        dt = datetime(year, mon, day, hh, mm, ss, micro, tzinfo=offset)
    except ValueError:
        raise TransferError(f"invalid timestamptz value in {table}.{col}") from None
    diff = dt - _EPOCH
    total_us = (diff.days * 86400 + diff.seconds) * 1_000_000 + diff.microseconds
    # Floor division matches JS Date semantics: fractional seconds beyond
    # milliseconds are truncated as a field of the time-of-day, then the
    # instant is expressed in epoch ms (also correct pre-1970).
    return total_us // 1000


def _date_ok(s: str) -> bool:
    m = _DATE_RE.match(s)
    if not m:
        return False
    try:
        date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        return True
    except ValueError:
        return False


def canonical_from_text(table: str, col: Col, s) -> object:
    """Validate an exported text value; return the canonical comparable."""
    typ = col.typ
    if s is None:
        if col.notnull:
            raise TransferError(f"null in NOT NULL column {table}.{col.name}")
        return None
    if type(s) is not str:
        raise TransferError(f"non-text export value in {table}.{col.name}")
    _check_utf8(table, col.name, s)
    if typ == "text" or typ.startswith("enum:"):
        return s
    if typ == "uuid":
        low = s.lower()
        if not _UUID_RE.match(low):
            raise TransferError(f"malformed uuid in {table}.{col.name}")
        return low
    if typ == "numeric":
        if not _NUMERIC_RE.match(s):
            raise TransferError(f"malformed numeric text in {table}.{col.name}")
        try:
            Decimal(s)
        except InvalidOperation:
            raise TransferError(f"malformed numeric text in {table}.{col.name}") from None
        return s
    if typ == "int":
        if not _INT_RE.match(s):
            raise TransferError(f"malformed integer text in {table}.{col.name}")
        try:
            v = int(s)
        except ValueError:
            raise TransferError(f"malformed integer text in {table}.{col.name}") from None
        if not (SQLITE_INT64_MIN <= v <= SQLITE_INT64_MAX):
            raise TransferError(f"integer out of SQLite range in {table}.{col.name}")
        return v
    if typ == "bool":
        if s not in ("true", "false"):
            raise TransferError(f"malformed boolean text in {table}.{col.name}")
        return 1 if s == "true" else 0
    if typ == "date":
        if not _date_ok(s):
            raise TransferError(f"malformed date in {table}.{col.name}")
        return s
    if typ == "timestamptz":
        return _epoch_ms_from_pg_text(table, col.name, s)
    if typ == "float8":
        if s.strip().lower() in ("nan", "+nan", "-nan", "inf", "+inf", "-inf", "infinity", "+infinity", "-infinity"):
            raise TransferError(f"non-finite float8 in {table}.{col.name}")
        try:
            f = float(s)
        except ValueError:
            raise TransferError(f"malformed float8 text in {table}.{col.name}") from None
        if not math.isfinite(f):
            raise TransferError(f"non-finite float8 in {table}.{col.name}")
        if f == 0.0:
            f = 0.0  # unify +0.0/-0.0 (SQLite REAL drops the zero sign)
        return "f64:" + struct.pack(">d", f).hex()
    if typ == "jsonb":
        return _canonical_json(_parse_json_text(s))
    if typ in ("array_text", "array_date"):
        doc = _parse_json_text(s)
        if type(doc) is not list:
            raise TransferError(f"array column is not a JSON array in {table}.{col.name}")
        for el in doc:
            if el is None:
                continue
            if type(el) is not str:
                raise TransferError(f"array element is not text in {table}.{col.name}")
            if typ == "array_date" and not _date_ok(el):
                raise TransferError(f"malformed date array element in {table}.{col.name}")
        return _canonical_json(doc)
    raise TransferError(f"internal error: unknown type in {table}.{col.name}")


def d1_value_from_text(table: str, col: Col, s):
    """The Python value to store in D1 (TEXT stays str, epoch-ms int, ...)."""
    if s is None:
        return None
    typ = col.typ
    if typ == "bool":
        return 1 if s == "true" else 0
    if typ == "int":
        return int(s)
    if typ == "timestamptz":
        return _epoch_ms_from_pg_text(table, col.name, s)
    if typ == "float8":
        f = float(s)
        if not math.isfinite(f):
            raise TransferError(f"non-finite float8 in {table}.{col.name}")
        return f
    if typ == "uuid":
        return s.lower()
    if typ in ("jsonb", "array_text", "array_date"):
        return _canonical_json(_parse_json_text(s))
    return s


def _canonical_row(table: Table, row: dict) -> dict:
    return {c.name: canonical_from_text(table.name, c, row.get(c.name)) for c in table.cols}


def _pk_key(table: Table, canonical: dict) -> str:
    return json.dumps([canonical[p] for p in table.pk], ensure_ascii=False, separators=(",", ":"))


def _canonical_rows_json(table: Table, canonical: dict) -> str:
    return json.dumps(canonical, ensure_ascii=False, separators=(",", ":"))


def _hash_canonical(table: Table, by_pk: dict[str, dict]) -> str:
    h = hashlib.sha256()
    for key in sorted(by_pk):
        h.update(key.encode("utf-8"))
        h.update(b"\n")
        h.update(_canonical_rows_json(table, by_pk[key]).encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


# --------------------------------------------------------------------------
# Export bundle loading / verification (offline only).
# --------------------------------------------------------------------------


class ExportData(NamedTuple):
    directory: Path
    manifest: dict
    rows: dict[str, list[dict]]  # table -> export rows (str|null per column)
    canonical: dict[str, dict[str, dict]]  # table -> pk-key -> canonical row


def _load_jsonl(path: Path, table: str) -> list[dict]:
    rows: list[dict] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.rstrip("\n")
            if not line:
                raise TransferError(f"blank line in export file for {table}")
            try:
                doc = json.loads(line, object_pairs_hook=_no_dup_object)
            except TransferError:
                raise
            except Exception:
                raise TransferError(f"malformed JSONL in export file for {table}") from None
            if type(doc) is not dict:
                raise TransferError(f"export row is not an object in {table}")
            rows.append(doc)
    return rows


def _fk_violation_counts(canonical: dict[str, dict[str, dict]]) -> dict[str, int]:
    parent_keys: dict[str, set] = {}
    for t in SPECS:
        vals = set()
        for crow in canonical[t.name].values():
            vals.add(json.dumps(crow[t.pk[0]], ensure_ascii=False, separators=(",", ":")))
        parent_keys[t.name] = vals
    counts: dict[str, int] = {}
    for t in SPECS:
        for c in t.cols:
            if c.fk is None:
                continue
            parent_table = c.fk[0]
            bad = 0
            for crow in canonical[t.name].values():
                v = crow[c.name]
                if v is None:
                    continue
                if json.dumps(v, ensure_ascii=False, separators=(",", ":")) not in parent_keys[parent_table]:
                    bad += 1
            if bad:
                counts[t.name] = counts.get(t.name, 0) + bad
    return counts


def load_export(export_dir: Path) -> ExportData:
    if not export_dir.is_dir():
        raise TransferError(f"export directory not found: {export_dir}")
    manifest_path = export_dir / "manifest.json"
    if not manifest_path.is_file():
        raise TransferError(f"manifest.json not found in export directory: {export_dir}")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"), object_pairs_hook=_no_dup_object)
    except Exception:
        raise TransferError("manifest.json is malformed") from None
    if type(manifest) is not dict or manifest.get("format") != EXPORT_FORMAT:
        raise TransferError("unsupported export format")
    if manifest.get("spec_sha256") != _spec_sha256():
        raise TransferError("export spec hash does not match this tool")
    if manifest.get("schema_sha256") != EXPECTED_SCHEMA_SHA256:
        raise TransferError("export schema hash does not match this tool")
    if manifest.get("source_revision") != SOURCE_REVISION:
        raise TransferError("export source revision does not match the pinned legacy revision")
    mtables = manifest.get("tables")
    if type(mtables) is not dict or set(mtables.keys()) != set(TABLES):
        raise TransferError("manifest table set does not match the finance spec")
    if manifest.get("excluded_table") != EXCLUDED_TABLE:
        raise TransferError("manifest does not record the excluded table")
    if not re.fullmatch(r"[0-9a-f]{32}", str(manifest.get("export_id") or "")):
        raise TransferError("manifest export_id is malformed")

    rows_by_table: dict[str, list[dict]] = {}
    canonical: dict[str, dict[str, dict]] = {}
    total = 0
    for t in SPECS:
        path = export_dir / f"{t.name}.jsonl"
        if not path.is_file():
            raise TransferError(f"missing export file for table {t.name}")
        rows = _load_jsonl(path, t.name)
        by_pk: dict[str, dict] = {}
        for row in rows:
            if set(row.keys()) != set(t.names()):
                raise TransferError(f"export row columns do not match spec in {t.name}")
            for c in t.cols:
                v = row[c.name]
                if v is not None and type(v) is not str:
                    raise TransferError(f"non-text export value in {t.name}.{c.name}")
            crow = _canonical_row(t, row)
            key = _pk_key(t, crow)
            if key in by_pk:
                raise TransferError(f"duplicate primary key in export table {t.name}")
            by_pk[key] = crow
        info = mtables[t.name]
        archive_sha = hashlib.sha256(path.read_bytes()).hexdigest()
        if type(info) is not dict or info.get("archive_sha256") != archive_sha:
            raise TransferError(f"manifest archive hash mismatch for {t.name}")
        if info.get("rows") != len(rows):
            raise TransferError(f"manifest row count mismatch for {t.name}")
        if info.get("sha256") != _hash_canonical(t, by_pk):
            raise TransferError(f"manifest hash mismatch for {t.name}")
        if set(info.get("columns") or []) != set(t.names()):
            raise TransferError(f"manifest column set mismatch for {t.name}")
        rows_by_table[t.name] = rows
        canonical[t.name] = by_pk
        total += len(rows)
    if manifest.get("total_rows") != total:
        raise TransferError("manifest total row count mismatch")
    if total == 0:
        raise TransferError("export bundle contains no rows; refusing to proceed")
    fk_bad = _fk_violation_counts(canonical)
    if fk_bad:
        detail = ", ".join(f"{k}={v}" for k, v in sorted(fk_bad.items()))
        raise TransferError(f"foreign key violations in export ({detail})")
    return ExportData(export_dir, manifest, rows_by_table, canonical)


# --------------------------------------------------------------------------
# Path safety: private outputs outside the repository, fresh, 0600/0700.
# --------------------------------------------------------------------------


def _git_toplevel(base: Path) -> Path | None:
    try:
        r = subprocess.run(
            ["git", "-C", str(base), "rev-parse", "--show-toplevel"],
            capture_output=True, text=True, timeout=15,
        )
    except Exception:
        return None
    if r.returncode != 0:
        return None
    out = r.stdout.strip()
    return Path(out).resolve() if out else None


def _repo_roots(repo: Path) -> set[Path]:
    roots: set[Path] = set()
    for base in (Path.cwd().resolve(), repo.resolve()):
        roots.add(base)
        top = _git_toplevel(base)
        if top is not None:
            roots.add(top)
    return roots


def assert_outside_repo(path: Path, repo: Path) -> Path:
    p = path.resolve()
    roots = _repo_roots(repo)
    parent = p.parent
    if parent.exists():
        top = _git_toplevel(parent)
        if top is not None:
            roots.add(top.resolve())
    for root in roots:
        if p == root or root in p.parents:
            raise TransferError(f"refusing to write inside the repository: {path}")
    if len(p.parts) < 3:
        raise TransferError(f"refusing unsafe output path: {path}")
    return p


def _write_new_file(path: Path, data: bytes) -> None:
    if path.exists() or path.is_symlink():
        raise TransferError(f"refusing to overwrite existing file: {path}")
    if not path.parent.is_dir():
        raise TransferError(f"output parent directory does not exist: {path.parent}")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
    except BaseException:
        try:
            path.unlink()
        except OSError:
            pass
        raise
    os.chmod(path, 0o600)


# --------------------------------------------------------------------------
# git schema pinning.
# --------------------------------------------------------------------------


def git_schema_sha256(repo: Path) -> str:
    if not repo.is_dir():
        raise TransferError(f"schema repository not found: {repo}")
    try:
        r = subprocess.run(
            ["git", "--no-replace-objects", "-C", str(repo), "show", f"{SOURCE_REVISION}:{SCHEMA_PATH_IN_REPO}"],
            capture_output=True, timeout=30,
        )
    except Exception:
        raise TransferError("could not run git show for the pinned legacy schema revision") from None
    if r.returncode != 0:
        raise TransferError(
            f"pinned legacy schema revision {SOURCE_REVISION[:12]}… is not available in this repository "
            "(shallow clone? fetch that revision explicitly; see docs/finance-transfer.md)"
        )
    return hashlib.sha256(r.stdout).hexdigest()


def check_schema_hash(repo: Path) -> str:
    actual = git_schema_sha256(repo)
    if actual != EXPECTED_SCHEMA_SHA256:
        raise TransferError(
            f"schema drift: lib/db/schema.ts at pinned revision {SOURCE_REVISION[:12]}… does not match "
            "the frozen transfer spec "
            f"(expected {EXPECTED_SCHEMA_SHA256[:16]}..., actual {actual[:16]}...)"
        )
    return actual


# --------------------------------------------------------------------------
# PostgreSQL export: catalog cross-check + one COPY in one read-only
# REPEATABLE READ transaction. The DSN (if any) is taken from a named
# environment variable and handed to psql via individual libpq variables,
# never via argv and never printed.
# --------------------------------------------------------------------------

_CATALOG_SQL = (
    "SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod) "
    "FROM pg_class c "
    "JOIN pg_namespace n ON n.oid = c.relnamespace "
    "JOIN pg_attribute a ON a.attrelid = c.oid "
    "WHERE n.nspname = 'public' AND c.relkind IN ('r','p') "
    "AND a.attnum > 0 AND NOT a.attisdropped "
    "AND c.relname NOT IN ('ai_usage_snapshots', '__drizzle_migrations') "
    "ORDER BY c.relname, a.attnum;"
)


def _pg_column_expr(col: Col) -> str:
    q = f'"{col.name}"'
    if col.typ == "jsonb":
        return q
    if col.typ in ("array_text", "array_date"):
        return f"to_jsonb({q})"
    return f"{q}::text"


def build_export_script() -> str:
    branches = []
    for i, t in enumerate(SPECS):
        vals = ", ".join(_pg_column_expr(c) for c in t.cols)
        flags = ", ".join(f'("{c.name}" IS NULL)' for c in t.cols)
        branches.append(
            f"SELECT {i} AS ord, '{t.name}' AS tbl, "
            f"(jsonb_build_object('v', jsonb_build_array({vals}), "
            f"'n', jsonb_build_array({flags})))::text AS payload "
            f'FROM "public"."{t.name}"'
        )
    union = "\nUNION ALL\n".join(branches)
    union += "\nUNION ALL\nSELECT 99 AS ord, '__done__' AS tbl, '{}' AS payload"
    return (
        "SET DateStyle = 'ISO, YMD';\n"
        "SET TimeZone = 'UTC';\n"
        "SET extra_float_digits = 1;\n"
        "SET client_encoding TO 'UTF8';\n"
        "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;\n"
        "SET LOCAL row_security = off;\n"
        "COPY (\n"
        f"{union}\n"
        "ORDER BY 1, 3\n"
        ") TO STDOUT WITH (FORMAT csv, HEADER true);\n"
        "COMMIT;\n"
    )


def _catalog_category(format_type: str) -> str | None:
    base = re.sub(r"\(\d+(?:,\d+)?\)", "", format_type).strip()
    if base in ("text", "character varying"):
        return "text"
    if base == "numeric":
        return "numeric"
    if base in ("integer", "smallint", "bigint"):
        return "int"
    if base == "boolean":
        return "bool"
    if base == "uuid":
        return "uuid"
    if base == "date":
        return "date"
    if base == "timestamp with time zone":
        return "timestamptz"
    if base == "double precision":
        return "float8"
    if base == "jsonb":
        return "jsonb"
    if base == "text[]":
        return "array_text"
    if base == "date[]":
        return "array_date"
    if base.startswith("enum:") or _IDENT_RE.match(base):
        return "enum:" + base
    return None


def validate_catalog(lines: list[str]) -> None:
    seen: dict[str, dict[str, str]] = {}
    for line in lines:
        parts = line.split("\t")
        if len(parts) != 3:
            raise TransferError("malformed catalog output from psql")
        tbl, colname, ftype = parts
        seen.setdefault(tbl, {})[colname] = ftype
    if set(seen.keys()) != set(TABLES):
        missing = sorted(set(TABLES) - set(seen))
        if missing:
            raise TransferError(f"finance tables missing from PostgreSQL catalog: {', '.join(missing)}")
        raise TransferError("unrecognized public tables in PostgreSQL; review the source schema before export")
    for t in SPECS:
        got = seen[t.name]
        if set(got.keys()) != set(t.names()):
            raise TransferError(f"PostgreSQL columns do not match spec for {t.name}")
        for c in t.cols:
            cat = _catalog_category(got[c.name])
            if c.typ.startswith("enum:"):
                if cat != c.typ:
                    raise TransferError(f"enum type mismatch in {t.name}.{c.name}")
            elif cat != c.typ:
                raise TransferError(f"column type mismatch in {t.name}.{c.name}")


def _child_env(dsn_env: str | None) -> dict[str, str]:
    # psql treats a URI in PGDATABASE as a literal database name. Split it here
    # rather than passing the URI on the command line or inheriting another PGHOST.
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "LC_ALL") if k in os.environ}
    env["PGCONNECT_TIMEOUT"] = "15"
    if dsn_env is None:
        env.update({k: v for k, v in os.environ.items() if k.startswith("PG")})
        if not env.get("PGHOST") or not env.get("PGDATABASE"):
            raise TransferError("specify --dsn-env or an explicit PGHOST and PGDATABASE")
        return env
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", dsn_env):
        raise TransferError("--dsn-env must be an environment variable name")
    dsn = os.environ.get(dsn_env)
    if not dsn:
        raise TransferError(f"environment variable {dsn_env} is not set or empty")
    try:
        uri = urlsplit(dsn)
        if (uri.scheme not in ("postgresql", "postgres") or not uri.hostname or not uri.username
                or not uri.path.startswith("/") or len(uri.path) == 1 or uri.fragment):
            raise ValueError
        env.update(PGHOST=unquote(uri.hostname), PGPORT=str(uri.port or 5432),
                   PGUSER=unquote(uri.username), PGDATABASE=unquote(uri.path[1:]))
        if uri.password:
            env["PGPASSWORD"] = unquote(uri.password)
        options = {"sslmode": "PGSSLMODE", "channel_binding": "PGCHANNELBINDING",
                   "connect_timeout": "PGCONNECT_TIMEOUT", "application_name": "PGAPPNAME"}
        for key, value in parse_qsl(uri.query, strict_parsing=True):
            if key not in options:
                raise TransferError("unsupported source URL option; use explicit libpq variables instead")
            env[options[key]] = value
        if not env["PGHOST"].startswith("/") and env.setdefault("PGSSLMODE", "verify-full") not in (
            "require", "verify-ca", "verify-full"
        ):
            raise TransferError("use an encrypted PostgreSQL source connection")
    except ValueError:
        raise TransferError("invalid PostgreSQL source URL") from None
    return env


def _resolve_psql(explicit: str | None) -> str:
    if explicit:
        if not Path(explicit).exists():
            raise TransferError("psql binary not found at the given path")
        return explicit
    found = shutil.which("psql")
    if not found:
        raise TransferError("psql not found on PATH")
    return found


def run_psql_catalog(psql: str, env: dict) -> list[str]:
    try:
        r = subprocess.run(
            [psql, "-X", "-w", "-q", "-v", "ON_ERROR_STOP=1", "-At", "-F", "\t", "-c", _CATALOG_SQL],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", errors="strict", env=env, timeout=120,
        )
    except Exception:
        raise TransferError("could not run psql for the catalog check") from None
    if r.returncode != 0:
        raise TransferError(f"psql catalog check failed (exit {r.returncode}); check source access")
    return [ln for ln in r.stdout.splitlines() if ln]


def _payload_to_row(table: Table, payload_text: str) -> tuple[dict, dict]:
    try:
        doc = _parse_json_text(payload_text)
    except TransferError:
        raise
    except Exception:
        raise TransferError(f"malformed payload row in {table.name}") from None
    if type(doc) is not dict or set(doc.keys()) != {"v", "n"}:
        raise TransferError(f"malformed payload row in {table.name}")
    vals, flags = doc["v"], doc["n"]
    if type(vals) is not list or type(flags) is not list or len(vals) != len(table.cols) or len(flags) != len(table.cols):
        raise TransferError(f"payload width mismatch in {table.name}")
    row: dict[str, object] = {}
    for c, v, isnull in zip(table.cols, vals, flags):
        if type(isnull) is not bool:
            raise TransferError(f"malformed payload null flag in {table.name}.{c.name}")
        if isnull:
            if v is not None:
                raise TransferError(f"payload null flag/value mismatch in {table.name}.{c.name}")
            row[c.name] = None
        elif c.typ == "jsonb":
            row[c.name] = _canonical_json(v)
        elif c.typ in ("array_text", "array_date"):
            if type(v) is not list:
                raise TransferError(f"array payload is not an array in {table.name}.{c.name}")
            row[c.name] = _canonical_json(v)
        else:
            if type(v) is not str:
                raise TransferError(f"scalar payload is not text in {table.name}.{c.name}")
            row[c.name] = v
    crow = _canonical_row(table, row)  # validates every value, incl. NOT NULL
    return row, crow


def run_psql_export(psql: str, env: dict, script: str):
    rows_by_table: dict[str, list[dict]] = {t.name: [] for t in SPECS}
    canonical: dict[str, dict[str, dict]] = {t.name: {} for t in SPECS}
    try:
        proc = subprocess.Popen(
            [psql, "-X", "-w", "-q", "-v", "ON_ERROR_STOP=1"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, encoding="utf-8", errors="strict", env=env,
        )
    except Exception:
        raise TransferError("could not start psql") from None

    def feed_stdin():
        try:
            proc.stdin.write(script)
            proc.stdin.close()
        except Exception:
            pass

    t_in = threading.Thread(target=feed_stdin, daemon=True)
    t_in.start()
    stream_error = None
    try:
        csv.field_size_limit(2**31 - 1)
        reader = csv.reader(proc.stdout)
        tags = {"BEGIN", "COMMIT", "SET", "ROLLBACK"}
        header = None
        seen_done = False
        last_ord = -1
        for rec in reader:
            if not rec:
                continue
            if len(rec) == 1 and (rec[0] in tags or rec[0].startswith("COPY ")):
                continue  # psql command tags (suppressed under -q; tolerated either way)
            if header is None:
                header = rec
                if header != ["ord", "tbl", "payload"]:
                    raise TransferError("unexpected psql export header")
                continue
            if len(rec) != 3:
                raise TransferError("malformed row in psql export stream")
            ord_s, tbl_name, payload = rec
            if tbl_name == "__done__":
                if seen_done or ord_s != "99" or payload != "{}":
                    raise TransferError("malformed completion sentinel in psql export stream")
                seen_done = True
                last_ord = 99
                continue
            try:
                ordinal = int(ord_s)
            except ValueError:
                raise TransferError("malformed table ordinal in psql export stream") from None
            if ordinal < last_ord or not (0 <= ordinal < len(SPECS)):
                raise TransferError("psql export stream out of order")
            last_ord = ordinal
            table = TABLES.get(tbl_name)
            if table is None:
                raise TransferError("unexpected table in psql export stream")
            if SPECS[ordinal].name != tbl_name:
                raise TransferError("table ordinal mismatch in psql export stream")
            row, crow = _payload_to_row(table, payload)
            key = _pk_key(table, crow)
            if key in canonical[tbl_name]:
                raise TransferError(f"duplicate primary key in export table {tbl_name}")
            canonical[tbl_name][key] = crow
            rows_by_table[tbl_name].append(row)
        if header is None:
            raise TransferError("psql export stream ended before the CSV header")
        if not seen_done:
            raise TransferError("psql export stream truncated: completion sentinel missing")
    except BaseException as e:
        stream_error = e
    finally:
        try:
            proc.stdout.close()
        except Exception:
            pass
    t_in.join(timeout=10)
    code = proc.wait()
    if stream_error is not None:
        raise stream_error
    if code != 0:
        raise TransferError(f"psql export failed (exit {code}); check source access")
    return rows_by_table, canonical


# --------------------------------------------------------------------------
# Offline SQL import generation (fresh target, FK-ordered, one row per
# statement so no statement can approach the D1 100 KB limit silently).
# --------------------------------------------------------------------------


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _sql_literal(table: str, col: Col, export_value) -> str:
    if export_value is None:
        return "NULL"
    v = d1_value_from_text(table, col, export_value)
    if col.typ == "float8":
        return repr(v)
    if col.typ in INT_TYPES:
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def _check_statement_size(stmt: str, table: str, max_bytes: int) -> None:
    if len(stmt.encode("utf-8")) > max_bytes:
        raise TransferError(
            f"single-row statement for {table} exceeds the {max_bytes}-byte limit; "
            "this row cannot be imported as SQL literals into D1"
        )


def build_import(data: ExportData, max_statement_bytes: int) -> tuple[list[str], list[str], int, int]:
    if not (1 <= max_statement_bytes <= MAX_D1_STATEMENT_BYTES):
        raise TransferError("--max-statement-bytes must be between 1 and 100000")
    header = [
        f"-- finance-transfer import for export {data.manifest.get('export_id')}",
        "-- Generated offline. Apply ONLY to a fresh, empty target database",
        "-- whose schema matches the frozen spec (see docs/finance-transfer.md).",
        "-- The guard below aborts the whole import if any finance table",
        "-- is nonempty; it is dropped again within the same import.",
        f"-- schema_sha256={EXPECTED_SCHEMA_SHA256}",
        f"-- source_revision={SOURCE_REVISION}",
        f"-- spec_sha256={_spec_sha256()}",
    ]
    guard_create = 'CREATE TABLE "_finance_transfer_guard" ("value" INTEGER PRIMARY KEY CHECK ("value" = 1))'
    guard_exists = " OR ".join(f"EXISTS (SELECT 1 FROM {_quote_ident(t)})" for t in IMPORT_ORDER)
    guard_insert = (
        f'INSERT INTO "_finance_transfer_guard" ("value") VALUES '
        f"(CASE WHEN {guard_exists} THEN 0 ELSE 1 END)"
    )
    guard_drop = 'DROP TABLE "_finance_transfer_guard"'
    for guard_stmt in (guard_create, guard_insert):
        _check_statement_size(guard_stmt + ";", IMPORT_ORDER[0], max_statement_bytes)
    row_by_pk: dict[str, dict[str, dict]] = {}
    for tbl_name in IMPORT_ORDER:
        t = TABLES[tbl_name]
        row_by_pk[tbl_name] = {_pk_key(t, _canonical_row(t, r)): r for r in data.rows[tbl_name]}
    inserts: list[str] = []
    total_bytes = 0
    for tbl_name in IMPORT_ORDER:
        t = TABLES[tbl_name]
        col_list = ", ".join(_quote_ident(c.name) for c in t.cols)
        for key in sorted(data.canonical[tbl_name]):
            row = row_by_pk[tbl_name][key]
            row_bytes = 0
            for c in t.cols:
                dv = d1_value_from_text(t.name, c, row[c.name])
                if isinstance(dv, str):
                    row_bytes += len(dv.encode("utf-8"))
            if row_bytes > MAX_ROW_BYTES:
                raise TransferError(f"row in {tbl_name} exceeds the D1 2000000-byte row limit")
            values = ", ".join(_sql_literal(t.name, c, row[c.name]) for c in t.cols)
            stmt = f"INSERT INTO {_quote_ident(t.name)} ({col_list}) VALUES ({values});"
            _check_statement_size(stmt, tbl_name, max_statement_bytes)
            inserts.append(stmt)
            total_bytes += len(stmt.encode("utf-8")) + 2
            if total_bytes > MAX_IMPORT_BYTES:
                raise TransferError("generated import exceeds the D1 5 GB file import limit")
    deletes: list[str] = []
    for tbl_name in reversed(IMPORT_ORDER):
        t = TABLES[tbl_name]
        for key in sorted(data.canonical[tbl_name], reverse=True):
            row = row_by_pk[tbl_name][key]
            where = " AND ".join(
                f"{_quote_ident(p)} = {_sql_literal(t.name, t.col(p), row[p])}" for p in t.pk
            )
            stmt = f"DELETE FROM {_quote_ident(t.name)} WHERE {where};"
            _check_statement_size(stmt, tbl_name, max_statement_bytes)
            deletes.append(stmt)
    rollback_header = [
        f"-- finance-transfer rollback for export {data.manifest.get('export_id')}",
        "-- Deletes exactly the rows the matching import inserts, child tables",
        "-- first. Use only on the fresh target that import was applied to.",
    ]
    import_lines = header + [g + ";" for g in (guard_create, guard_insert, guard_drop)] + inserts
    rollback_lines = rollback_header + deletes + ['DROP TABLE IF EXISTS "_finance_transfer_guard";']
    return import_lines, rollback_lines, len(inserts), len(deletes)


# --------------------------------------------------------------------------
# Local SQLite target (offline round-trip / verification only; this is
# NOT a live D1 connection and creates no D1 configuration).
# --------------------------------------------------------------------------


def create_sqlite_schema(conn: sqlite3.Connection, repo: Path) -> None:
    # Rehearse the exact schema and constraints that Wrangler will apply, not an approximation.
    migrations = sorted((repo / "d1").glob("*.sql"))
    if not migrations:
        raise TransferError("D1 migrations missing")
    for migration in migrations:
        conn.executescript(migration.read_text(encoding="utf-8"))
    for t in SPECS:
        columns = conn.execute(f'PRAGMA table_info("{t.name}")').fetchall()
        # Drizzle emits text(3), text(7), etc. for length-constrained TEXT.
        types = {c[1]: re.sub(r"\(\d+\)$", "", c[2].upper()) for c in columns}
        if types != {c.name: _sqlite_type(c.typ) for c in t.cols}:
            raise TransferError(f"D1 schema does not match export contract for {t.name}")


class _TypeMismatch(Exception):
    pass


def _canonical_from_target(table: Table, col: Col, v):
    if v is None:
        if col.notnull:
            raise _TypeMismatch()
        return None
    typ = col.typ
    if typ == "float8":
        if type(v) is float:
            f = v
        elif type(v) is int:
            f = float(v)
        elif isinstance(v, (_TargetInt, _TargetFloat)):
            try:
                f = float(str(v))
            except (ValueError, OverflowError):
                raise _TypeMismatch() from None
        else:
            raise _TypeMismatch()
        if not math.isfinite(f):
            raise _TypeMismatch()
        if f == 0.0:
            f = 0.0  # unify +0.0/-0.0 (SQLite REAL drops the zero sign)
        return "f64:" + struct.pack(">d", f).hex()
    if typ in INT_TYPES:
        if type(v) is int:
            iv = v
        elif isinstance(v, (_TargetInt, _TargetFloat)):
            s = str(v)
            if not _INT_RE.match(s):
                raise _TypeMismatch()
            try:
                iv = int(s)
            except ValueError:
                raise _TypeMismatch() from None
        else:
            raise _TypeMismatch()
        if typ == "bool" and iv not in (0, 1):
            raise _TypeMismatch()
        return iv
    # text-ish target types must come back as TEXT, never as numbers:
    # a NUMERIC-affinity port that coerced money to REAL/INTEGER fails here.
    if type(v) is not str:
        raise _TypeMismatch()
    try:
        return canonical_from_text(table.name, col, v)
    except TransferError:
        raise _TypeMismatch() from None


def _load_target_sqlite(path: Path):
    if not path.is_file():
        raise TransferError(f"target SQLite file not found: {path}")
    conn = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        names = {
            r[0]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )
        }
        missing = [t.name for t in SPECS if t.name not in names]
        if missing:
            raise TransferError(f"target SQLite is missing tables: {', '.join(missing)}")
        data: dict[str, list[dict]] = {}
        extra_cols: dict[str, int] = {}
        for t in SPECS:
            info = conn.execute(f"PRAGMA table_info({_quote_ident(t.name)})").fetchall()
            present = {r[1]: r[2] for r in info}
            missing_cols = [c.name for c in t.cols if c.name not in present]
            if missing_cols:
                raise TransferError(f"target SQLite table {t.name} is missing columns: {', '.join(missing_cols)}")
            extra_cols[t.name] = len([n for n in present if n not in t.names()])
            if extra_cols[t.name]:
                raise TransferError(f"unexpected target columns in {t.name}")
            col_list = ", ".join(_quote_ident(c.name) for c in t.cols)
            cur = conn.execute(f"SELECT {col_list} FROM {_quote_ident(t.name)}")
            data[t.name] = [dict(zip(t.names(), row)) for row in cur.fetchall()]
        fk_rows = conn.execute("PRAGMA foreign_key_check").fetchall()
        fk_counts: dict[str, int] = {}
        for r in fk_rows:
            fk_counts[r[0]] = fk_counts.get(r[0], 0) + 1
        return data, fk_counts, extra_cols
    finally:
        conn.close()


def readback_sql(t: Table) -> str:
    # The only legacy bigint is login_attempts.id. Returning it as a JS Number
    # in Wrangler loses digits past 2**53, even when D1 stored the right value.
    columns = [
        """CASE WHEN typeof("id") = 'integer' THEN CAST("id" AS TEXT) END AS "__id64" """
        if (t.name, c.name) == ("login_attempts", "id") else _quote_ident(c.name)
        for c in t.cols
    ]
    return f"SELECT {', '.join(columns)} FROM {_quote_ident(t.name)}"


def _rows_from_target_json_doc(doc, table: str) -> list[dict]:
    rows: list[dict] = []

    def take(item):
        if type(item) is dict and type(item.get("results")) is list and set(item.keys()) <= {"results", "success", "meta"}:
            if item.get("success", True) is not True:
                raise TransferError(f"unsuccessful target query for {table}")
            rows.extend(item["results"])
        elif type(item) is dict:
            rows.append(item)
        else:
            raise TransferError(f"target dump row is not an object for {table}")

    if type(doc) is list:
        for item in doc:
            take(item)
    elif type(doc) is dict:
        take(doc)
    else:
        raise TransferError(f"target dump is not a JSON array for {table}")
    for r in rows:
        if type(r) is not dict:
            raise TransferError(f"target dump row is not an object for {table}")
    return rows


def _load_target_dir(directory: Path):
    if not directory.is_dir():
        raise TransferError(f"target dump directory not found: {directory}")
    data: dict[str, list[dict]] = {}
    for t in SPECS:
        jsonl = directory / f"{t.name}.jsonl"
        jsfile = directory / f"{t.name}.json"
        if jsonl.exists() and jsfile.exists():
            raise TransferError(f"both JSONL and JSON dumps present for {t.name}")
        if jsonl.is_file():
            rows = []
            for line in jsonl.read_text(encoding="utf-8").split("\n"):
                if not line.strip():
                    continue
                try:
                    rows.append(
                        json.loads(
                            line,
                            parse_int=_TargetInt,
                            parse_float=_TargetFloat,
                            parse_constant=_reject_json_constant,
                            object_pairs_hook=_no_dup_object,
                        )
                    )
                except TransferError:
                    raise
                except Exception:
                    raise TransferError(f"malformed target JSONL for {t.name}") from None
            data[t.name] = rows
        elif jsfile.is_file():
            try:
                doc = json.loads(
                    jsfile.read_text(encoding="utf-8"),
                    parse_int=_TargetInt,
                    parse_float=_TargetFloat,
                    parse_constant=_reject_json_constant,
                    object_pairs_hook=_no_dup_object,
                )
            except TransferError:
                raise
            except Exception:
                raise TransferError(f"malformed target JSON for {t.name}") from None
            data[t.name] = _rows_from_target_json_doc(doc, t.name)
        else:
            raise TransferError(f"missing target dump for {t.name}")
    for row in data["login_attempts"]:
        if type(row) is dict and "__id64" in row:
            value = row.pop("__id64")
            if "id" in row or type(value) is not str or not _INT_RE.fullmatch(value):
                raise TransferError("invalid 64-bit id in login_attempts readback")
            row["id"] = _TargetInt(value)
    return data, {}, {t.name: 0 for t in SPECS}


def verify_against_target(data: ExportData, target: dict[str, list[dict]], pragma_fk: dict[str, int]):
    """Return (ok, report lines). Counts only -- never row values."""
    lines: list[str] = []
    ok = True
    target_canonical: dict[str, dict[str, dict]] = {}
    for t in SPECS:
        by_pk: dict[str, dict] = {}
        type_errors = 0
        dup_pk = 0
        for row in target[t.name]:
            try:
                if type(row) is not dict or set(t.names()) != set(row):
                    raise _TypeMismatch()
                crow = {}
                for c in t.cols:
                    crow[c.name] = _canonical_from_target(t, c, row[c.name])
            except _TypeMismatch:
                type_errors += 1
                continue
            key = _pk_key(t, crow)
            if key in by_pk:
                dup_pk += 1
                continue
            by_pk[key] = crow
        target_canonical[t.name] = by_pk
        exp = data.canonical[t.name]
        missing = len(set(exp) - set(by_pk))
        extra = len(set(by_pk) - set(exp))
        mismatched = 0
        for key in set(exp) & set(by_pk):
            if _canonical_rows_json(t, exp[key]) != _canonical_rows_json(t, by_pk[key]):
                mismatched += 1
        bad = missing + extra + mismatched + type_errors + dup_pk
        if bad:
            ok = False
        lines.append(
            f"table={t.name} export_rows={len(exp)} target_rows={len(by_pk)} "
            f"missing={missing} extra={extra} mismatched={mismatched} "
            f"type_errors={type_errors} duplicate_pk={dup_pk}"
        )
    logical_fk = _fk_violation_counts(target_canonical)
    for tbl_name in sorted(set(logical_fk) | set(pragma_fk)):
        count = max(logical_fk.get(tbl_name, 0), pragma_fk.get(tbl_name, 0))
        if count:
            ok = False
            lines.append(f"table={tbl_name} fk_violations={count}")
    return ok, lines


# --------------------------------------------------------------------------
# Commands.
# --------------------------------------------------------------------------


def cmd_readback_sql(args) -> int:
    for t in SPECS:
        print(t.name, readback_sql(t), sep="\t")
    return 0


def cmd_check_schema(args) -> int:
    actual = check_schema_hash(Path(args.schema_repo))
    ordered = ",".join(IMPORT_ORDER)
    print(f"schema_sha256={actual}")
    print(f"source_revision={SOURCE_REVISION}")
    print(f"tables={len(SPECS)} excluded={EXCLUDED_TABLE}")
    print(f"import_order={ordered}")
    print("result=PASS")
    return 0


def read_source_snapshot(args):
    psql = _resolve_psql(args.psql)
    env = _child_env(args.dsn_env)
    validate_catalog(run_psql_catalog(psql, env))
    return run_psql_export(psql, env, build_export_script())


def cmd_verify_source(args) -> int:
    """Catch late writes without creating another copy of the private bundle."""
    check_schema_hash(Path(args.schema_repo).resolve())
    data = load_export(Path(args.export_dir))
    current, _ = read_source_snapshot(args)
    ok = True
    for t in SPECS:
        # Compare the original text by PK, including the timestamp digits D1 cannot store.
        before = {_pk_key(t, row): row for row in data.rows[t.name]}
        after = {_pk_key(t, row): row for row in current[t.name]}
        removed = len(before.keys() - after.keys())
        added = len(after.keys() - before.keys())
        changed = sum(before[k] != after[k] for k in before.keys() & after.keys())
        if removed or added or changed:
            ok = False
            print(f"table={t.name} removed={removed} added={added} changed={changed}")
    print(f"tables={len(SPECS)} result={'PASS' if ok else 'FAIL'}")
    return 0 if ok else 1


def cmd_export(args) -> int:
    repo = Path(args.schema_repo).resolve()
    schema_sha = check_schema_hash(repo)
    out = assert_outside_repo(Path(args.out), repo)
    if out.exists() or out.is_symlink():
        raise TransferError(f"export output already exists: {args.out}")
    parent = out.parent
    if not parent.is_dir():
        raise TransferError(f"export parent directory does not exist: {parent}")
    rows_by_table, canonical = read_source_snapshot(args)
    total = sum(len(v) for v in rows_by_table.values())
    if total == 0:
        raise TransferError("export produced no rows in any table; refusing (wrong database?)")
    fk_bad = _fk_violation_counts(canonical)
    if fk_bad:
        detail = ", ".join(f"{k}={v}" for k, v in sorted(fk_bad.items()))
        raise TransferError(f"foreign key violations in export ({detail})")

    export_id = uuid.uuid4().hex
    staging = parent / f".finance-transfer-staging-{export_id}"
    try:
        os.mkdir(staging, 0o700)
        os.chmod(staging, 0o700)
        tables_info = {}
        for t in SPECS:
            lines = []
            for row in rows_by_table[t.name]:
                lines.append(json.dumps({c.name: row[c.name] for c in t.cols}, ensure_ascii=False, separators=(",", ":")))
            payload = ("\n".join(lines) + ("\n" if lines else "")).encode("utf-8")
            _write_new_file(staging / f"{t.name}.jsonl", payload)
            tables_info[t.name] = {
                "rows": len(rows_by_table[t.name]),
                "sha256": _hash_canonical(t, canonical[t.name]),
                "archive_sha256": hashlib.sha256(payload).hexdigest(),
                "columns": t.names(),
            }
        manifest = {
            "format": EXPORT_FORMAT,
            "export_id": export_id,
            "created_at_epoch_ms": time.time_ns() // 1_000_000,
            "schema_sha256": schema_sha,
            "source_revision": SOURCE_REVISION,
            "spec_sha256": _spec_sha256(),
            "excluded_table": EXCLUDED_TABLE,
            "snapshot": "single-copy-repeatable-read-readonly",
            "import_order": IMPORT_ORDER,
            "total_rows": total,
            "tables": tables_info,
        }
        _write_new_file(staging / "manifest.json", json.dumps(manifest, indent=1, sort_keys=True).encode("utf-8") + b"\n")
        os.rename(staging, out)
    except BaseException:
        if staging.exists():
            shutil.rmtree(staging, ignore_errors=True)
        raise
    print(f"export_id={export_id}")
    print(f"tables={len(SPECS)} total_rows={total}")
    print(f"out={out}")
    print("result=PASS")
    return 0


def cmd_make_import(args) -> int:
    repo = Path(args.schema_repo).resolve()
    data = load_export(Path(args.export_dir))
    export_dir = Path(args.export_dir).resolve()
    sql_out = assert_outside_repo(Path(args.sql_out) if args.sql_out else export_dir / "import.sql", repo)
    rollback_out = assert_outside_repo(
        Path(args.rollback_out) if args.rollback_out else export_dir / "rollback.sql", repo
    )
    if sql_out == rollback_out:
        raise TransferError("--sql-out and --rollback-out must differ")
    inserts, deletes, n_ins, n_del = build_import(data, args.max_statement_bytes)
    _write_new_file(sql_out, ("\n".join(inserts) + "\n").encode("utf-8"))
    try:
        _write_new_file(rollback_out, ("\n".join(deletes) + "\n").encode("utf-8"))
    except BaseException:
        try:
            sql_out.unlink()
        except OSError:
            pass
        raise
    print(f"import_statements={n_ins} rollback_statements={n_del}")
    print(f"sql_out={sql_out}")
    print(f"rollback_out={rollback_out}")
    print("result=PASS")
    return 0


def cmd_apply_sqlite(args) -> int:
    repo = Path(args.schema_repo).resolve()
    data = load_export(Path(args.export_dir))
    db_path = assert_outside_repo(Path(args.sqlite), repo)
    if db_path.exists() or db_path.is_symlink():
        raise TransferError(f"refusing to use existing SQLite file (fresh file required): {args.sqlite}")
    if not db_path.parent.is_dir():
        raise TransferError(f"SQLite parent directory does not exist: {db_path.parent}")
    inserts, _deletes, _n_ins, _n_del = build_import(data, args.max_statement_bytes)
    statements = [s for s in inserts if not s.startswith("--")]
    fd = os.open(db_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.close(fd)
    conn = None
    try:
        conn = sqlite3.connect(str(db_path))
        conn.isolation_level = None
        conn.execute("PRAGMA foreign_keys = ON")
        create_sqlite_schema(conn, repo)
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("BEGIN IMMEDIATE")
        for stmt in statements:
            conn.execute(stmt)
        violations = conn.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise TransferError("foreign key check failed during local apply; rolling back")
        conn.execute("COMMIT")
    except BaseException:
        if conn is not None:
            try:
                conn.execute("ROLLBACK")
            except Exception:
                pass
            conn.close()
            conn = None
        for suffix in ("", "-wal", "-shm", "-journal"):
            try:
                Path(str(db_path) + suffix).unlink()
            except OSError:
                pass
        raise
    finally:
        if conn is not None:
            conn.close()
    target, pragma_fk, _extra = _load_target_sqlite(db_path)
    ok, lines = verify_against_target(data, target, pragma_fk)
    for line in lines:
        print(line)
    print("result=" + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


def cmd_verify(args) -> int:
    data = load_export(Path(args.export_dir))
    if args.sqlite:
        target, pragma_fk, _extra = _load_target_sqlite(Path(args.sqlite))
    else:
        target, pragma_fk, _extra = _load_target_dir(Path(args.target_dir))
    ok, lines = verify_against_target(data, target, pragma_fk)
    for line in lines:
        print(line)
    print("result=" + ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="finance-transfer", description="Offline PG -> D1 finance transfer (see docs/finance-transfer.md).")
    sub = p.add_subparsers(dest="command", required=True)

    pe = sub.add_parser("export", help="export all 25 finance tables from one PG snapshot to a private bundle")
    pe.add_argument("--out", required=True, help="new export directory outside the repository")
    pe.set_defaults(func=cmd_export)

    ps = sub.add_parser("verify-source", help="compare a fresh read-only PG snapshot to the export before cutover")
    ps.add_argument("--export-dir", required=True)
    ps.set_defaults(func=cmd_verify_source)
    for source in (pe, ps):
        source.add_argument("--schema-repo", default=".", help="repository containing lib/db/schema.ts (default: .)")
        source.add_argument("--psql", default=None, help="path to psql (default: PATH)")
        source.add_argument("--dsn-env", default=None, help="name of an env var holding the PG connection string")

    pc = sub.add_parser("check-schema", help="verify lib/db/schema.ts at the pinned legacy revision matches the frozen spec")
    pc.add_argument("--schema-repo", default=".")
    pc.set_defaults(func=cmd_check_schema)

    pr = sub.add_parser("readback-sql", help="print table names and lossless D1 SELECTs as tab-separated lines")
    pr.set_defaults(func=cmd_readback_sql)

    pm = sub.add_parser("make-import", help="generate SQL import + rollback files from a verified export bundle")
    pm.add_argument("--export-dir", required=True)
    pm.add_argument("--sql-out", default=None)
    pm.add_argument("--rollback-out", default=None)
    pm.add_argument("--max-statement-bytes", type=int, default=DEFAULT_MAX_STATEMENT_BYTES)
    pm.add_argument("--schema-repo", default=".")
    pm.set_defaults(func=cmd_make_import)

    pa = sub.add_parser("apply-sqlite", help="local offline round-trip: fresh SQLite file (never a live D1)")
    pa.add_argument("--export-dir", required=True)
    pa.add_argument("--sqlite", required=True)
    pa.add_argument("--max-statement-bytes", type=int, default=DEFAULT_MAX_STATEMENT_BYTES)
    pa.add_argument("--schema-repo", default=".")
    pa.set_defaults(func=cmd_apply_sqlite)

    pv = sub.add_parser("verify", help="canonically compare an export bundle against actual target rows")
    pv.add_argument("--export-dir", required=True)
    group = pv.add_mutually_exclusive_group(required=True)
    group.add_argument("--sqlite", default=None, help="local SQLite target file")
    group.add_argument("--target-dir", default=None, help="directory of <table>.jsonl / <table>.json dumps")
    pv.add_argument("--schema-repo", default=".")
    pv.set_defaults(func=cmd_verify)
    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except TransferError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    except sqlite3.Error:
        print("error: sqlite operation failed", file=sys.stderr)
        return 1
    except OSError:
        print("error: filesystem operation failed", file=sys.stderr)
        return 1
    except Exception as e:  # never leak values through a traceback
        print(f"error: unexpected {type(e).__name__}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
