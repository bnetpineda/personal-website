import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DayHeader, FlowAmount, ListCard, ReviewFlag, RowAmount, showsDayTotal } from "./day-header";
import { Money } from "./ui";

describe("one day header for every list", () => {
  test("the day in sentence case, its total on the right a step under the rows' amounts", () => {
    const html = renderToStaticMarkup(<DayHeader day="2026-11-24" today="2026-11-28" total={<FlowAmount value={-419} />} />);
    expect(html).toMatch(/^<h3/);
    expect(html).toContain("Tue, Nov 24");
    expect(html).toContain("\u2212\u2009₱419.00");
    // Phones: body face, semibold, muted, over a hairline; the total in the meta face (13px regular), never mono.
    expect(html).toContain("text-sm font-semibold text-muted-foreground");
    expect(html).toContain("border-b border-border/15");
    expect(html).toMatch(/<span class="shrink-0 max-lg:type-meta lg:font-mono lg:font-bold">/);
    // Wide screens keep the desktop's mono capitals over an ink rule.
    expect(html).toContain("lg:font-mono lg:text-xs lg:font-bold lg:tracking-wider lg:uppercase");
    expect(html).not.toContain("sticky");
  });

  test("a day's total shows over two or more entries; over one it would only repeat that entry", () => {
    const total = <FlowAmount value={-419} />;
    expect(showsDayTotal(1)).toBe(false);
    expect(showsDayTotal(2)).toBe(true);
    // Phones leave it out; the desktop's dense panel keeps its column of totals.
    expect(renderToStaticMarkup(<DayHeader day="2026-11-24" today="2026-11-28" count={1} total={total} />)).toMatch(/max-lg:hidden">[^<]*<span[^>]*>\u2212\u2009₱419\.00/);
    expect(renderToStaticMarkup(<DayHeader day="2026-11-24" today="2026-11-28" count={3} total={total} />)).not.toContain("max-lg:hidden");
    // A list that doesn't say how many keeps its total.
    expect(renderToStaticMarkup(<DayHeader day="2026-11-24" today="2026-11-28" total={total} />)).not.toContain("max-lg:hidden");
  });

  test("today, yesterday and another year say so", () => {
    expect(renderToStaticMarkup(<DayHeader day="2026-11-28" today="2026-11-28" />)).toContain("Today");
    expect(renderToStaticMarkup(<DayHeader day="2026-11-27" today="2026-11-28" />)).toContain("Yesterday");
    expect(renderToStaticMarkup(<DayHeader day="2025-12-01" today="2026-11-28" as="h2" />)).toMatch(/^<h2.*2025/);
  });

  test("no total, no empty slot", () => {
    expect(renderToStaticMarkup(<DayHeader day="2026-11-24" today="2026-11-28" />)).not.toContain("max-lg:type-meta");
  });

  test("in a page-wide feed it sticks under whatever is pinned, across the page's width", () => {
    const html = renderToStaticMarkup(<DayHeader sticky day="2026-11-24" today="2026-11-28" />);
    expect(html).toContain("max-lg:sticky max-lg:top-sticky");
    expect(html).toContain("max-lg:-mx-4 max-lg:bg-background max-lg:px-4");
  });

  test("a short preview sits in one card; a long feed is the page itself", () => {
    const card = renderToStaticMarkup(<ListCard className="sm:hidden">rows</ListCard>);
    expect(card).toContain('data-slot="card"');
    expect(card).toContain('data-size="sm"');
    expect(card).toContain("sm:hidden");
    const page = renderToStaticMarkup(<ListCard variant="page" className="sm:hidden">rows</ListCard>);
    expect(page).not.toContain('data-slot="card"');
    expect(page).toContain("sm:hidden");
  });
});

describe("one sign rule for amounts in lists", () => {
  test("money in is green with a plus, money out is ink with a true minus, each a thin space off the ₱", () => {
    const into = renderToStaticMarkup(<FlowAmount value={1250} />);
    expect(into).toContain("+\u2009₱1,250.00");
    expect(into).toContain("text-success");
    const out = renderToStaticMarkup(<FlowAmount value={-80} />);
    expect(out).toContain("\u2212\u2009₱80.00");
    expect(out).not.toContain("-₱");
    expect(out).not.toContain("text-success");
    expect(out).not.toContain("text-destructive");
  });

  test("a line that isn't counted is grey, whatever its sign", () => {
    const html = renderToStaticMarkup(<FlowAmount value={500} muted />);
    expect(html).toContain("text-muted-foreground");
    expect(html).not.toContain("text-success");
  });

  test("pesos lead, the original currency under them", () => {
    const html = renderToStaticMarkup(<RowAmount php={<FlowAmount value={-62.5} />} original={<Money value={-1.12} currency="USD" signed />} />);
    expect(html.indexOf("₱62.50")).toBeLessThan(html.indexOf("$1.12"));
    expect(html).toContain("\u2212\u2009$1.12");
    expect(html).toContain("type-meta");
    expect(renderToStaticMarkup(<RowAmount php={<FlowAmount value={-62.5} />} />)).not.toContain("type-meta");
  });

  test("on phones a row's amount is the row's strongest text: Work Sans 15px semibold, never thin grey mono", () => {
    const html = renderToStaticMarkup(<RowAmount php={<FlowAmount value={-62.5} />} />);
    expect(html).toContain("max-lg:type-amount");
    expect(html).not.toContain("text-muted-foreground");
    // A stale or uncounted line steps back as a whole.
    expect(renderToStaticMarkup(<RowAmount muted php={<FlowAmount value={-62.5} />} />)).toContain("text-muted-foreground");
  });
});

describe("the one mark a row carries", () => {
  test("Needs review, in words and its own shape, with AI's reason on hover", () => {
    const html = renderToStaticMarkup(<ReviewFlag reason="Other, closest Transfer" />);
    expect(html).toContain("Needs review");
    expect(html).toContain("text-warning-text");
    expect(html).toContain('title="AI wasn&#x27;t sure: Other, closest Transfer"');
  });
});
