import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Tags } from "lucide-react";
import { RowButton, RowLink } from "./row-link";

describe("a route is a row, not a tiny text link", () => {
  test("a link at least 48px tall, full width, with a chevron at the end", () => {
    const html = renderToStaticMarkup(<RowLink href="/admin/connections">All accounts</RowLink>);
    expect(html).toMatch(/^<a /);
    expect(html).toContain('href="/admin/connections"');
    expect(html).toContain("min-h-12");
    expect(html).toContain("lucide-chevron-right");
    // In a card it spans the content and bleeds its wash 8px into the padding, so its text lines up with the card's.
    expect(html).toContain("-mx-2");
    expect(html).toContain("w-[calc(100%+1rem)]");
    expect(html).toContain("All accounts");
  });

  test("a muted line under the label and a value before the chevron, when given", () => {
    const html = renderToStaticMarkup(
      <RowLink href="/admin/connections/activity" description="How each imported line was filed" end="12">
        Bank activity
      </RowLink>
    );
    expect(html).toContain("How each imported line was filed");
    expect(html).toContain('data-slot="row-link-end"');
    expect(html).toContain(">12<");
  });

  test("a divider ends a list with a hairline lined up with the text", () => {
    const html = renderToStaticMarkup(<RowLink href="/admin/history" divider>See all entries</RowLink>);
    expect(html).toContain("before:h-px");
    expect(html).toContain("before:inset-x-2");
    expect(renderToStaticMarkup(<RowLink href="/admin/history">See all entries</RowLink>)).not.toContain("before:h-px");
  });

  test("a menu row in a sheet: 16px text, an icon that stays decorative, and the link's own props", () => {
    const html = renderToStaticMarkup(
      <RowLink size="menu" role="menuitem" href="/admin/categories" icon={<Tags />} aria-current="page">
        Categories and rules
      </RowLink>
    );
    expect(html).toContain('role="menuitem"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("text-base");
    expect(html).toContain('data-slot="row-link-icon" aria-hidden="true"');
  });

  test("the same row as a button opens something in place; a setting row has no chevron", () => {
    const html = renderToStaticMarkup(<RowButton chevron={false} end={<span>switch</span>}>Hide amounts</RowButton>);
    expect(html).toMatch(/^<button data-slot="row-link" type="button"/);
    expect(html).not.toContain("lucide-chevron-right");
    expect(html).toContain("switch");
  });
});
