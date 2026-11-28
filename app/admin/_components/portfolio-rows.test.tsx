import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { GroupHeader, ValuedList, Worth, WorthAmount } from "./portfolio-rows";

// Made-up figures only.

describe("Portfolio's phone rows", () => {
  test("money that only moved in is ink; what was earned is green", () => {
    const moved = renderToStaticMarkup(<WorthAmount amount={500} currency="USDC" value={29_000} base="PHP" tone="ink" />);
    expect(moved).not.toContain("text-success");
    expect(moved).toContain("29,000");
    const earned = renderToStaticMarkup(<WorthAmount amount={2} currency="USD" value={116} base="PHP" />);
    expect(earned).toContain("text-success");
  });

  test("an amount under a peso keeps its sign and colour, to the cent", () => {
    const html = renderToStaticMarkup(<Worth value={0.04} base="PHP" />);
    expect(html).toContain("0.04");
    expect(html).toContain("+");
    expect(html).toContain("text-success");
    expect(renderToStaticMarkup(<Worth value={0.001} base="PHP" />)).toContain("&lt; ₱0.01");
  });

  test("two or more amounts under the threshold fold into one row that says it", () => {
    const rows = [
      { key: "a", label: "AAA", amount: 1, currency: "AAA", value: 1_200 },
      { key: "b", label: "BBB", amount: 1, currency: "BBB", value: 3 },
      { key: "c", label: "CCC", amount: 1, currency: "CCC", value: 0.5 },
    ];
    const html = renderToStaticMarkup(<ValuedList rows={rows} base="PHP" label="Earned" />);
    expect(html).toContain("2 small amounts");
    expect(html).toContain("under ₱50 each");
    // One small amount alone keeps its row.
    expect(renderToStaticMarkup(<ValuedList rows={rows.slice(0, 2)} base="PHP" label="Earned" />)).not.toContain("small amount");
  });

  test("a group's header is an eyebrow over a hairline, its total in the meta face", () => {
    const html = renderToStaticMarkup(<GroupHeader id="g" label="Net deposits" total="₱1" />);
    expect(html).toContain("type-eyebrow");
    expect(html).toContain("border-b");
    expect(html).toMatch(/type-meta[^>]*>₱1/);
  });
});
