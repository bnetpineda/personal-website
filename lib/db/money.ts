import { sql } from "drizzle-orm";
import { cashFlows, liabilities } from "./schema";

// Fixed-scale TEXT always has exactly two places. Sum integer centavos before
// converting once for the UI, including for a category with no cash flows.
export const totalAmountPhp = sql<number>`coalesce(sum(cast(replace(${cashFlows.amountPhp}, '.', '') as integer)), 0) / 100.0`.mapWith(Number);

/** Apply a signed payment or undo to the current row, without a read/modify/write race. */
export function adjustedDebtBalance(delta: number) {
  const change = String(liabilities.balance.mapToDriverValue(delta)).replace(".", "");
  const cents = sql`max(cast(replace(${liabilities.balance}, '.', '') as integer) + cast(${change} as integer), 0)`;
  return sql`printf('%d.%02d', ${cents} / 100, ${cents} % 100)`;
}
