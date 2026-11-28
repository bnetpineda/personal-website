import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { averageMonthlySpending } from "@/lib/finance/goals";
import { Money } from "../../_components/ui";
import { ForecastAnswer, ForecastPending, ForecastRow, fullMonths, pendingReason, roughly } from "./forecast-card";

// Made-up figures only.

describe("a projection is written as precisely as it's known", () => {
  test("three significant figures", () => {
    expect(roughly(123_456)).toBe(123_000);
    expect(roughly(234_567)).toBe(235_000);
    expect(roughly(4_321)).toBe(4_320);
    expect(roughly(1_234_567)).toBe(1_230_000);
    expect(roughly(-12_345)).toBe(-12_300);
    expect(roughly(87)).toBe(87);
    expect(roughly(0)).toBe(0);
  });
});

describe("the forecast waits for spending", () => {
  const months = [
    { expense: 20_000, incomplete: false },
    { expense: null, incomplete: true },
    { expense: 0, incomplete: false },
    { expense: 18_000, incomplete: true },
  ];

  test("it counts the same full months the spending average does", () => {
    expect(fullMonths(months)).toBe(1);
    expect(averageMonthlySpending(months)).toBeNull();
    const two = [...months, { expense: 22_000, incomplete: false }];
    expect(fullMonths(two)).toBe(2);
    expect(averageMonthlySpending(two)).not.toBeNull();
  });

  test("it says in plain words when it shows, and how far along that is", () => {
    expect(pendingReason(0)).toBe("Shown once two full months of statements are in; none so far");
    expect(pendingReason(1)).toContain("one so far");
    expect(pendingReason(0)).not.toMatch(/waits|take your spending off/);
    const html = renderToStaticMarkup(<ForecastPending full={1} />);
    expect(html).toContain("Shown once two full months of statements are in");
    expect(html).toContain("one so far");
  });
});

describe("the card's answer leads", () => {
  test("the 90-day figure is the largest on the card; today's cash is a quiet row", () => {
    const html = renderToStaticMarkup(
      <dl>
        <ForecastAnswer label="In 90 days" range={<>Likely <Money value={110_000} whole /> to <Money value={140_000} whole /></>}>
          <Money value={123_000} estimate />
        </ForecastAnswer>
        <ForecastRow label="Cash now" hint="In your statements and cash accounts" emphasis="quiet">
          <Money value={4_321} whole />
        </ForecastRow>
      </dl>
    );
    expect(html).toMatch(/<dd class="font-display text-3xl[^"]*">.*≈.*123,000/);
    expect(html).toContain("Likely");
    expect(html).toMatch(/<dd class="[^"]*font-mono text-base[^"]*">.*4,321/);
    expect(html).not.toMatch(/font-display[^"]*">[^<]*<span[^>]*>[^<]*4,321/);
  });

  test("without a forecast, today's cash is the card's one key figure", () => {
    const html = renderToStaticMarkup(
      <dl>
        <ForecastRow label="Cash now" hint="In your statements and cash accounts">
          <Money value={4_321} whole />
        </ForecastRow>
      </dl>
    );
    expect(html).toMatch(/<dd class="[^"]*font-display text-lg[^"]*">/);
  });
});
