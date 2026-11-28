import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MetaItem, MetaList } from "./meta-list";

describe("a meta line never leaves a dot dangling", () => {
  test("each fragment owns the dot before it and keeps to one line", () => {
    const html = renderToStaticMarkup(<MetaList items={["Card payment", "Other", "Wallet"]} />);
    expect(html.match(/data-slot="meta-item"/g)?.length).toBe(3);
    expect(html.match(/whitespace-nowrap/g)?.length).toBe(3);
    // The dot comes first inside each fragment, so a line can only break before a dot, never after one.
    for (const word of ["Card payment", "Other", "Wallet"]) expect(html).toMatch(new RegExp(`·</span>${word}`));
  });

  test("the dot of a fragment that starts a line sits in a clipped gutter left of the text", () => {
    const html = renderToStaticMarkup(<MetaList items={["Groceries", "Wallet"]} />);
    expect(html).toContain("-ml-[1em]");
    expect(html).toContain("[clip-path:inset(-1.5rem_-1.5rem_-1.5rem_1em)]");
    expect(html).toContain("w-[1em]");
    expect(html).toContain("flex-wrap");
  });

  test("dots are drawn for the eye; screen readers hear commas between fragments, none after the last", () => {
    const html = renderToStaticMarkup(<MetaList items={["Groceries", "Wallet"]} />);
    expect(html.match(/aria-hidden="true"[^>]*>·</g)?.length).toBe(2);
    expect(html.match(/data-slot="meta-separator"/g)?.length).toBe(2);
    expect(html).toContain("[&amp;:last-child&gt;[data-slot=meta-separator]]:hidden");
  });

  test("empty parts are left out, so no fragment is just a dot", () => {
    const html = renderToStaticMarkup(<MetaList items={["Groceries", null, false, "", undefined, "Wallet"]} />);
    expect(html.match(/data-slot="meta-item"/g)?.length).toBe(2);
  });

  test("fragments can be marked up (a status, an icon) as children", () => {
    const html = renderToStaticMarkup(
      <MetaList>
        <MetaItem>
          <strong>Needs review</strong>
        </MetaItem>
        <MetaItem>Groceries</MetaItem>
      </MetaList>
    );
    expect(html).toContain("<strong>Needs review</strong>");
    expect(html.match(/data-slot="meta-item"/g)?.length).toBe(2);
  });
});
