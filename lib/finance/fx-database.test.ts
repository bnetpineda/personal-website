import { expect, mock, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { ensureTestD1, financeDbTestsEnabled } from "@/tests/test-d1";
mock.module("server-only", () => ({}));
if (financeDbTestsEnabled) await ensureTestD1();
const { getDb } = await import("@/lib/db");
const { phpRatesOn } = await import("./service");
import { fxRateHistory, fxRates } from "@/lib/db/schema";

/*
 * Opt-in, against the throwaway local D1 only (tests/test-d1.ts). Frankfurter is stubbed:
 * no network and no real rates are involved, and the seeded-by-the-stub rows land in the
 * test database's own fx_rates / fx_rate_history tables.
 */
const CURRENT_RATE = 58.5;
const DATED_RATES = [
  { date: "2024-03-01", rate: 55.5, quote: "PHP" },
  { date: "2024-03-04", rate: 56.25, quote: "PHP" },
];

test.skipIf(!financeDbTestsEnabled)("an old entry converts at its own date's rate and the rate is saved", async () => {
  const db = getDb();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (url.pathname === "/v2/rate/USD/PHP") {
      return json({ rate: CURRENT_RATE, date: "2026-11-20" });
    }
    if (url.pathname === "/v2/rates") {
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "9999-99-99";
      return json(DATED_RATES.filter((r) => r.date >= from && r.date <= to));
    }
    throw new Error(`Unexpected fetch in FX test: ${url}`);
  }) as typeof fetch;
  try {
    const rateOf = await phpRatesOn([{ currency: "USD", on: "2024-03-04" }, { currency: "PHP", on: "2024-03-04" }], "2026-11-20");
    const then = rateOf("USD", "2024-03-04");
    expect(then).toBe(56.25);
    expect(rateOf("PHP", "2024-03-04")).toBe(1);

    // The fetched dated rate was saved to the test database's history cache.
    const saved = await db.select().from(fxRateHistory).where(and(eq(fxRateHistory.currency, "USD"), eq(fxRateHistory.on, "2024-03-04")));
    expect(saved[0]?.rateToPhp).toBe(then!);
    const [current] = await db.select().from(fxRates).where(eq(fxRates.currency, "USD"));
    expect(current?.rateToPhp).toBe(CURRENT_RATE);

    // A recent day uses the current rate, not the dated one.
    const recent = (await phpRatesOn([{ currency: "USD", on: "2026-11-19" }], "2026-11-20"))("USD", "2026-11-19");
    expect(recent).toBe(CURRENT_RATE);
    expect(recent).not.toBe(then);
  } finally {
    globalThis.fetch = realFetch;
    await db.delete(fxRateHistory).where(eq(fxRateHistory.currency, "USD"));
    await db.delete(fxRates).where(eq(fxRates.currency, "USD"));
  }
}, 60_000);
