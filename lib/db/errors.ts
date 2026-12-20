/*
 * Database error codes across dialects.
 *
 * Postgres drivers report a five-character SQLSTATE (`23505` unique violation, `23503` foreign-key
 * violation, `23514` check violation, `23502` not-null violation). SQLite drivers (bun:sqlite,
 * D1, workers) instead report strings like `SQLITE_CONSTRAINT_UNIQUE`, extended numeric codes
 * (2067, 787, 275, 1299), or only a message ("UNIQUE constraint failed: categories.kind, ...").
 * `dbCode` normalises both to the Postgres codes, so existing callers comparing against those
 * (e.g. `pgCode(err) === "23505"`) keep working after the move to D1, and `sqliteConstraint`
 * exposes the parsed SQLite detail (kind, table, columns, check name) for new callers.
 * Only schema identifiers are extracted — never values from the message.
 */

export type SqliteConstraintKind = "unique" | "foreign_key" | "check" | "not_null";

export interface SqliteConstraint {
  kind: SqliteConstraintKind;
  /** Raw driver code when it has one, e.g. "SQLITE_CONSTRAINT_UNIQUE". */
  code?: string;
  /** Check constraint name, when SQLite reports one (`CHECK constraint failed: <name>`). */
  constraint?: string;
  table?: string;
  column?: string;
  columns?: string[];
}

type ErrorRecord = Record<string, unknown>;

function record(value: unknown): ErrorRecord | null {
  return typeof value === "object" && value !== null ? (value as ErrorRecord) : null;
}

/** The error itself plus each `cause`, outermost first (Drizzle wraps the driver error as cause). */
function chain(err: unknown): ErrorRecord[] {
  const out: ErrorRecord[] = [];
  let current: unknown = err;
  for (let depth = 0; depth < 6; depth++) {
    const found = record(current);
    if (!found) break;
    out.push(found);
    current = found.cause;
  }
  return out;
}

const EXTENDED_CODES: Record<number, SqliteConstraintKind> = {
  2067: "unique", // SQLITE_CONSTRAINT_UNIQUE
  1555: "unique", // SQLITE_CONSTRAINT_PRIMARYKEY
  787: "foreign_key", // SQLITE_CONSTRAINT_FOREIGNKEY
  275: "check", // SQLITE_CONSTRAINT_CHECK
  1299: "not_null", // SQLITE_CONSTRAINT_NOTNULL
};

function kindFromCode(code: string | number | undefined): SqliteConstraintKind | undefined {
  if (typeof code === "number") return EXTENDED_CODES[code];
  if (typeof code !== "string") return undefined;
  const upper = code.toUpperCase();
  if (!upper.includes("CONSTRAINT")) return undefined;
  if (upper.includes("UNIQUE") || upper.includes("PRIMARYKEY")) return "unique";
  if (upper.includes("FOREIGNKEY") || upper.includes("FOREIGN_KEY")) return "foreign_key";
  if (upper.includes("NOTNULL") || upper.includes("NOT_NULL")) return "not_null";
  if (upper.includes("CHECK")) return "check";
  return undefined;
}

function kindFromMessage(message: string): SqliteConstraintKind | undefined {
  if (/UNIQUE constraint failed/i.test(message)) return "unique";
  if (/FOREIGN KEY constraint failed/i.test(message)) return "foreign_key";
  if (/NOT NULL constraint failed/i.test(message)) return "not_null";
  if (/CHECK constraint failed/i.test(message)) return "check";
  return undefined;
}

function parseConstraintMessage(message: string, kind: SqliteConstraintKind, out: SqliteConstraint): void {
  if (kind === "check") {
    const name = /CHECK constraint failed:\s*([A-Za-z0-9_.-]+)/i.exec(message)?.[1];
    if (name) out.constraint = name;
    return;
  }
  const pattern = kind === "unique" ? /UNIQUE constraint failed:\s*([^\n;]+)/i : /NOT NULL constraint failed:\s*([^\n;]+)/i;
  const list = pattern.exec(message)?.[1];
  if (!list) return;
  const columns = list.split(",").map((part) =>
    /^\s*(?:\w+\.)?(\w+)(?:\s|:|$)/.exec(part)?.[1] ?? ""
  ).filter(Boolean);
  const table = list.split(",")[0]?.trim().split(".")[0];
  if (table && /^[A-Za-z0-9_]+$/.test(table)) out.table = table;
  if (columns.length > 0) {
    out.columns = columns;
    out.column = columns[0];
  }
}

/** Parsed SQLite constraint failure from an error in any driver shape, or undefined if none matches. */
export function sqliteConstraint(err: unknown): SqliteConstraint | undefined {
  const records = chain(err);
  for (const item of records) {
    const code = typeof item.code === "string" || typeof item.code === "number" ? item.code : undefined;
    const extended = typeof item.extendedCode === "number" ? item.extendedCode : undefined;
    const kind = kindFromCode(extended) ?? kindFromCode(code);
    const message = typeof item.message === "string" ? item.message : "";
    const messageKind = kindFromMessage(message);
    const resolved = kind ?? messageKind;
    if (!resolved) continue;
    const out: SqliteConstraint = { kind: resolved };
    if (typeof code === "string") out.code = code;
    else if (extended !== undefined) out.code = String(extended);
    parseConstraintMessage(message, resolved, out);
    return out;
  }
  return undefined;
}

/** Raw SQLite driver code string (e.g. "SQLITE_CONSTRAINT_UNIQUE"), if the error carries one. */
export function sqliteCode(err: unknown): string | undefined {
  for (const item of chain(err)) {
    if (typeof item.code === "string" && item.code.toUpperCase().startsWith("SQLITE")) return item.code;
  }
  return undefined;
}

const PG_FOR_KIND: Record<SqliteConstraintKind, string> = {
  unique: "23505",
  foreign_key: "23503",
  check: "23514",
  not_null: "23502",
};

/**
 * The Postgres SQLSTATE for callers branching on it, for either dialect: a real Postgres code
 * passes through, a SQLite constraint error maps to its SQLSTATE equivalent, anything else
 * falls back to the driver's own string code.
 */
export function dbCode(err: unknown): string | undefined {
  const records = chain(err);
  for (const item of records) {
    if (typeof item.code === "string" && /^[0-9A-Z]{5}$/.test(item.code)) return item.code;
  }
  const constraint = sqliteConstraint(err);
  if (constraint) return PG_FOR_KIND[constraint.kind];
  for (const item of records) {
    if (typeof item.code === "string" && item.code) return item.code;
    if (typeof item.code === "number" && Number.isFinite(item.code)) return String(item.code);
  }
  return undefined;
}

/**
 * Legacy name kept for existing callers: still answers Postgres comparisons (`=== "23505"` etc.)
 * after the D1 move, because it now delegates to `dbCode`.
 */
export function pgCode(err: unknown): string | undefined {
  return dbCode(err);
}
