import "server-only";
import { and, gte, lte, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { cashFlows, fxRateHistory } from "@/lib/db/schema";
import { BASE_CURRENCY } from "@/lib/finance/constants";
import { addDays } from "@/lib/finance/dates";
import { LOOKBACK_DAYS, rateOn } from "@/lib/finance/fx-history";

/*
 * Pesos for lists of imported lines (Bank activity, History), read only: nothing is fetched or saved here. A line
 * posted to Transactions shares its cash flow's id, so it shows the pesos it was recorded as (the Overview's figure,
 * to the centavo); other lines convert at a rate saved for their day.
 */

/** What each posted import was recorded as in pesos (unsigned, as cash flows keep it), by id. */
export async function recordedPesos(ids: readonly string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  await requireAdmin();
  // Id lists go through json_each (one bind, however long the page is), chunked so each bind
  // stays far under D1's 100-binds-per-statement and 2 MB string limits.
  const rows: { id: string; amountPhp: number }[] = [];
  let chunk: string[] = [];
  let chunkBytes = 2;
  const flush = async () => {
    if (!chunk.length) return;
    rows.push(...await getDb().select({ id: cashFlows.id, amountPhp: cashFlows.amountPhp }).from(cashFlows)
      .where(sql`${cashFlows.id} in (select value from json_each(${JSON.stringify(chunk)}))`));
    chunk = [];
    chunkBytes = 2;
  };
  for (const id of ids) {
    const size = JSON.stringify(id).length + 1;
    if (chunk.length && chunkBytes + size > 256_000) await flush();
    chunk.push(id);
    chunkBytes += size;
  }
  await flush();
  return new Map(rows.map((r) => [r.id, r.amountPhp]));
}

/**
 * PHP per unit of each currency on each day, from the rates saved when entries were posted (the latest within a week
 * before the day); null when none is saved. Only fiat currencies have dated rates.
 */
export async function savedRatesOn(wanted: readonly { currency: string; on: string }[]): Promise<(currency: string, on: string) => number | null> {
  const pairs = wanted.filter((w) => w.currency !== BASE_CURRENCY && /^[A-Z]{3}$/.test(w.currency));
  if (!pairs.length) return (currency) => (currency === BASE_CURRENCY ? 1 : null);
  await requireAdmin();
  const days = pairs.map((p) => p.on).sort();
  const history = await getDb()
    .select({ currency: fxRateHistory.currency, on: fxRateHistory.on, rate: fxRateHistory.rateToPhp })
    .from(fxRateHistory)
    .where(and(sql`${fxRateHistory.currency} in (select value from json_each(${JSON.stringify([...new Set(pairs.map((p) => p.currency))])}))`, gte(fxRateHistory.on, addDays(days[0], -LOOKBACK_DAYS)), lte(fxRateHistory.on, days[days.length - 1])));
  return (currency, on) => (currency === BASE_CURRENCY ? 1 : rateOn(history, currency, on));
}
