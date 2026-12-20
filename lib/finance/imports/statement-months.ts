import "server-only";
import { cache } from "react";
import { count, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { importedEntries } from "@/lib/db/schema";
import { STATEMENT_PROVIDERS } from "./coverage";

/**
 * Months with imported bank-statement activity, per bank, for statementCoverage(). The Overview, Needs you
 * and the AI summary all read it; cache() runs it once per request. No auth check: callers do that.
 * Dates are ISO text, so the month is a plain slice; created_at is epoch-ms, mapped back to a Date.
 */
export const loadStatementMonths = cache(async () => {
  const e = importedEntries;
  return getDb()
    .select({ provider: e.provider, month: sql<string>`substr(${e.occurredOn}, 1, 7)`, entries: count(),
      importedAt: sql<Date | null>`max(${e.createdAt})`.mapWith((v) => v == null ? null : new Date(Number(v))) })
    .from(e).where(inArray(e.provider, [...STATEMENT_PROVIDERS])).groupBy(e.provider, sql`substr(${e.occurredOn}, 1, 7)`);
});
