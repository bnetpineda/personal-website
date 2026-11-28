import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SearchField, SearchFieldCount, SearchFieldInput, SearchFieldSubmit } from "./search-field";

const render = (input: React.ReactNode) =>
  renderToStaticMarkup(
    <form role="search">
      <SearchField>
        {input}
        <SearchFieldSubmit />
      </SearchField>
    </form>
  );

describe("one search field", () => {
  test("a search box (Enter submits through the form's search button, which only shows from lg)", () => {
    const html = render(<SearchFieldInput name="q" aria-label="Search history" />);
    expect(html).toContain('type="search"');
    expect(html).toContain('name="q"');
    const submit = html.match(/<button[^>]*type="submit"[^>]*>/)?.[0] ?? "";
    expect(submit).toContain("max-lg:hidden");
    expect(html).toContain('aria-label="Search"');
  });

  test("below lg the buttons beside it are the field's height, and from lg the group is joined", () => {
    const html = render(<SearchFieldInput name="q" aria-label="Search" />);
    expect(html).toContain("max-lg:[&amp;&gt;:not([data-slot=search-field-control])]:size-12");
    expect(html).toContain("lg:gap-0");
  });

  test("an active search clears with a link back to the list; an empty field has nothing to clear", () => {
    expect(render(<SearchFieldInput name="q" defaultValue="grab" aria-label="Search" clearHref="/admin/history" />)).toMatch(/<a [^>]*href="\/admin\/history"[^>]*aria-label="Clear search"|<a [^>]*aria-label="Clear search"[^>]*href="\/admin\/history"/);
    expect(render(<SearchFieldInput name="q" aria-label="Search" />)).not.toContain("Clear search");
  });

  test("typed text that isn't a search yet clears in place", () => {
    const html = render(<SearchFieldInput name="q" defaultValue="grab" aria-label="Search" />);
    expect(html).toMatch(/<button type="button" aria-label="Clear search"/);
  });

  test("the count of filters on shows only when there are some", () => {
    expect(renderToStaticMarkup(<SearchFieldCount count={2} />)).toContain(">2<");
    expect(renderToStaticMarkup(<SearchFieldCount count={0} />)).toBe("");
  });
});
