import "server-only";
import { and, gte, inArray, lte } from "drizzle-orm";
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
  const rows = await getDb().select({ id: cashFlows.id, amountPhp: cashFlows.amountPhp }).from(cashFlows).where(inArray(cashFlows.id, [...ids]));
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
    .where(and(inArray(fxRateHistory.currency, [...new Set(pairs.map((p) => p.currency))]), gte(fxRateHistory.on, addDays(days[0], -LOOKBACK_DAYS)), lte(fxRateHistory.on, days[days.length - 1])));
  return (currency, on) => (currency === BASE_CURRENCY ? 1 : rateOn(history, currency, on));
}
