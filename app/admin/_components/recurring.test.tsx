import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { RecurringRow } from "@/lib/dal";
import { OccurrenceList, nextLabel, whenLabel, whenParts } from "./recurring";

// Made-up schedules and figures only.

describe("when an occurrence falls", () => {
  test("today and tomorrow in words; another day with how far off it is", () => {
    expect(whenParts("2026-11-29", "2026-11-29")).toEqual(["Today"]);
    expect(whenParts("2026-11-30", "2026-11-29")).toEqual(["Tomorrow"]);
    expect(whenParts("2026-12-03", "2026-11-29")).toEqual(["Thu, Dec 3", "in 4 d"]);
    expect(whenParts("2026-11-26", "2026-11-29")).toEqual(["Thu, Nov 26", "3 d ago"]);
    // The desktop's one string is the same parts joined.
    expect(whenLabel("2026-12-03", "2026-11-29")).toBe("Thu, Dec 3 · in 4 d");
  });

  test("a schedule's next date in a phone row", () => {
    expect(nextLabel("2026-11-29", "2026-11-29")).toBe("Due today");
    expect(nextLabel("2026-11-30", "2026-11-29")).toBe("Due tomorrow");
    expect(nextLabel("2026-12-15", "2026-11-29")).toBe("Next Dec 15");
  });
});

describe("the next 30 days on a phone", () => {
  const schedule = (kind: "income" | "expense", amount: number) =>
    ({ id: `${kind}-1`, kind, amount, currency: "PHP", description: kind === "income" ? "Retainer" : "Rent", categoryName: kind === "income" ? "Salary" : "Housing", categoryColor: "var(--chart-1)", autoPost: true }) as unknown as RecurringRow;

  test("the meta line is fragments (no dot left at a line's end); money in green with +, money out in ink", () => {
    const html = renderToStaticMarkup(
      <OccurrenceList size="row" today="2026-11-29" items={[{ item: schedule("income", 1500), date: "2026-12-03" }, { item: schedule("expense", 800), date: "2026-11-30" }]} />
    );
    expect(html).toContain('data-slot="meta-list"');
    expect(html).toContain("+\u2009₱1,500.00");
    expect(html).toMatch(/text-success[^"]*">\+\u2009₱1,500\.00/);
    expect(html).toContain("\u2212\u2009₱800.00");
    expect(html).not.toContain("text-destructive");
  });

  test("from lg the list is as before: one joined line, a cost in red", () => {
    const html = renderToStaticMarkup(<OccurrenceList today="2026-11-29" items={[{ item: schedule("expense", 800), date: "2026-12-03" }]} />);
    expect(html).not.toContain('data-slot="meta-list"');
    expect(html).toContain("Thu, Dec 3 · in 4 d");
    expect(html).toContain("text-destructive");
  });
});
