import "server-only";
import type { D1Database } from "@cloudflare/workers-types";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { SQLWrapper } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { SQLiteAsyncDialect } from "drizzle-orm/sqlite-core";
import * as schema from "./schema";

declare global {
  interface CloudflareEnv {
    FINANCE_DB: D1Database;
  }
}

/** Acquire the binding in the calling request, never from a previous Worker invocation. */
function financeBinding() {
  const { FINANCE_DB } = getCloudflareContext().env;
  if (!FINANCE_DB) throw new Error("Missing FINANCE_DB binding");
  return FINANCE_DB;
}

export function getDb() {
  return drizzle(financeBinding(), { schema });
}

const dialect = new SQLiteAsyncDialect();

/**
 * Atomic batch for parameterized raw SQL, optionally mixed with builders. Drizzle's
 * db.batch expects prepared builders; db.all(sql`…`) lacks the underlying D1 statement.
 * Compile the same bound parameters, then return each statement's raw RETURNING rows.
 */
export async function d1Batch(queries: readonly SQLWrapper[]) {
  const db = financeBinding();
  const statements = queries.map((query) => {
    const { sql, params } = dialect.sqlToQuery(query.getSQL());
    return db.prepare(sql).bind(...params);
  });
  const results = await db.batch<Record<string, unknown>>(statements);
  return results.map((result) => result.results);
}
