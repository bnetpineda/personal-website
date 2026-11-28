import { daysBetween } from "@/lib/finance/dates";
import { EIGHT_PERCENT_LIMIT, OSD_RATE, eightPercentTax, graduatedTax, type TaxDeadline } from "@/lib/finance/tax";

/*
 * How far each of the year's returns can be worked out, for the Tax page. Pure: the page passes what it recorded.
 */

const PERIOD_ENDS: Record<string, string> = { Q1: "03-31", Q2: "06-30", Q3: "09-30", Annual: "12-31" };

/** The last day of the receipts a return covers ("Q2" → June 30; the annual return covers the whole year). */
export function periodEnd(period: string, year: number): string {
  return `${year}-${PERIOD_ENDS[period] ?? "12-31"}`;
}

/** A return's figures are worked out once the period it covers is over; until then they're only "so far". */
export function periodOver(period: string, year: number, today: string): boolean {
  return today > periodEnd(period, year);
}

/** The option is chosen on the first quarter's return: until its due date the choice is still open. */
export function choiceOpen(year: number, today: string): boolean {
  return today <= `${year}-05-15`;
}

/**
 * What a return whose period is still running would ask at the pace so far: the year's receipts so far scaled to the
 * end of its period (as `projectedYear` scales them to December), taxed under each option, less what the returns
 * before it asked. The 8% option is null above its limit.
 */
export function askAtPace(returns: readonly TaxDeadline[], index: number, receiptsSoFar: number, year: number, today: string): { eightPercent: number | null; graduated: number } {
  const start = `${year}-01-01`;
  const elapsed = Math.max(daysBetween(start, today) + 1, 1);
  const span = daysBetween(start, periodEnd(returns[index].period, year)) + 1;
  const projected = elapsed >= span ? receiptsSoFar : (receiptsSoFar * span) / elapsed;
  const before = index > 0 ? returns[index - 1].cumulative : 0;
  return {
    eightPercent: projected <= EIGHT_PERCENT_LIMIT ? Math.max(eightPercentTax(projected) - eightPercentTax(before), 0) : null,
    graduated: Math.max(graduatedTax(projected * (1 - OSD_RATE)) - graduatedTax(before * (1 - OSD_RATE)), 0),
  };
}

/** What each of the year's returns asks under the two options (worked out, or at the pace so far). */
export type ReturnAsk = { eightPercent: number | null; graduated: number };

/**
 * What a return's figure rests on under one option, so the page can say why it isn't the options table's total
 * (decision 11 of .mobile-ux/R5-SPEC.md): returns are cumulative, so it is the tax on the receipts its period covers
 * (from January) less what the returns before it asked. For the annual return `upTo` is the year's tax: the 8% option's
 * total, or the graduated option's income tax (percentage tax is filed apart). Null when the option isn't available.
 */
export function askParts(asks: readonly ReturnAsk[], index: number, option: "eight" | "graduated"): { ask: number; before: number; upTo: number } | null {
  const pick = (a: ReturnAsk) => (option === "eight" ? a.eightPercent : a.graduated);
  let before = 0;
  for (const earlier of asks.slice(0, index)) {
    const value = pick(earlier);
    if (value == null) return null;
    before += value;
  }
  const ask = pick(asks[index]);
  return ask == null ? null : { ask, before, upTo: ask + before };
}
