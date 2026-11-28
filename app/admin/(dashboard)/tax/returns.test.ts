import { describe, expect, test } from "bun:test";
import { compareOptions, projectedYear, taxDeadlines } from "@/lib/finance/tax";
import { askAtPace, askParts, choiceOpen, periodEnd, periodOver } from "./returns";

// Made-up figures only.

describe("how far a return can be worked out", () => {
  test("each return covers receipts from January to the end of its period", () => {
    expect(["Q1", "Q2", "Q3", "Annual"].map((p) => periodEnd(p, 2026))).toEqual(["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"]);
  });

  test("its figures are worked out once that period is over, not while it runs", () => {
    expect(periodOver("Q1", 2026, "2026-03-31")).toBe(false);
    expect(periodOver("Q1", 2026, "2026-04-01")).toBe(true);
    expect(periodOver("Annual", 2026, "2026-11-29")).toBe(false);
    expect(periodOver("Annual", 2025, "2026-11-29")).toBe(true);
  });

  test("the option can be chosen until the first quarter's return is due", () => {
    expect(choiceOpen(2026, "2026-05-15")).toBe(true);
    expect(choiceOpen(2026, "2026-05-16")).toBe(false);
    expect(choiceOpen(2025, "2026-01-10")).toBe(false);
  });
});

describe("a return still running, at the pace so far", () => {
  test("the annual return: the year at this pace, less what the quarters asked", () => {
    // Nothing recorded after September: the quarters asked on 300,000, the year runs at 300,000 over 333 days.
    const returns = taxDeadlines(2026, [100_000, 100_000, 100_000, 0], "2026-11-29");
    const ask = askAtPace(returns, 3, 300_000, 2026, "2026-11-29");
    const year = projectedYear(300_000, 2026, "2026-11-29");
    expect(ask.eightPercent).toBeCloseTo(0.08 * (year - 250_000) - 0.08 * (300_000 - 250_000), 6);
    // 60% of the year is under 250,000: nothing on graduated rates.
    expect(ask.graduated).toBe(0);
  });

  test("a quarter: the receipts so far scaled to the quarter's end, less the quarters before it", () => {
    // May 1: 121 days in, 300,000 so far; the half year runs to 181 days.
    const returns = taxDeadlines(2026, [200_000, 100_000, 0, 0], "2026-05-01");
    const ask = askAtPace(returns, 1, 300_000, 2026, "2026-05-01");
    const half = (300_000 * 181) / 121;
    expect(ask.eightPercent).toBeCloseTo(0.08 * (half - 250_000), 6);
  });

  test("over the 8% limit there's no 8% figure", () => {
    const returns = taxDeadlines(2026, [2_000_000, 1_500_000, 0, 0], "2026-07-01");
    expect(askAtPace(returns, 3, 3_500_000, 2026, "2026-07-01").eightPercent).toBeNull();
  });
});

describe("what the next return rests on", () => {
  test("the annual return is the year's tax less what the quarters asked, so it reconciles with the options table", () => {
    const today = "2026-11-29";
    const returns = taxDeadlines(2026, [150_000, 150_000, 150_000, 0], today);
    const asks = returns.map((r, i) => (i < 3 ? { eightPercent: r.eightPercent, graduated: r.graduated } : askAtPace(returns, i, 450_000, 2026, today)));
    const options = compareOptions(projectedYear(450_000, 2026, today));
    const eight = askParts(asks, 3, "eight")!;
    expect(eight.upTo).toBeCloseTo(options.eightPercent!, 6);
    expect(eight.before).toBeCloseTo(0.08 * (450_000 - 250_000), 6);
    expect(eight.ask).toBeCloseTo(options.eightPercent! - eight.before, 6);
    // Graduated: the year's income tax (percentage tax is filed apart).
    expect(askParts(asks, 3, "graduated")!.upTo).toBeCloseTo(options.graduated.incomeTax, 6);
  });

  test("the first return has nothing before it; an option over its limit has no figure", () => {
    expect(askParts([{ eightPercent: 1_000, graduated: 0 }], 0, "eight")).toEqual({ ask: 1_000, before: 0, upTo: 1_000 });
    expect(askParts([{ eightPercent: null, graduated: 500 }, { eightPercent: null, graduated: 700 }], 1, "eight")).toBeNull();
    expect(askParts([{ eightPercent: null, graduated: 500 }, { eightPercent: null, graduated: 700 }], 1, "graduated")).toEqual({ ask: 700, before: 500, upTo: 1_200 });
  });
});
