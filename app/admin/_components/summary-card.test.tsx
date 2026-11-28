import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FigureState, NoFigure, SectionCard, SummaryCard } from "./summary-card";
import { Money } from "./ui";

describe("phone summary card", () => {
  test("figures are labelled pairs in a named group, each label with its line of context", () => {
    const html = renderToStaticMarkup(
      <SummaryCard title="Per month · estimate" rows={[{ label: "Income", hint: "2 repeat payers", value: <Money value={12345.67} estimate /> }]} />
    );
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Per month · estimate"');
    expect(html).toMatch(/<dt[^>]*>.*Income.*2 repeat payers.*<\/dt>/);
    expect(html).toMatch(/<dd[^>]*>.*12,346.*<\/dd>/);
  });

  test("its title is a heading in the one card-title style (no size of its own)", () => {
    const html = renderToStaticMarkup(<SummaryCard title="Per month" rows={[]} />);
    expect(html).toMatch(/data-slot="card-title"[^>]*><h2>Per month<\/h2>/);
    expect(html).not.toMatch(/data-slot="card-title" class="[^"]*text-sm/);
  });

  test("a state in words is muted and in body type, so it never reads as a number", () => {
    const html = renderToStaticMarkup(<SummaryCard title="Per month" rows={[{ label: "Fixed costs", value: <FigureState>None yet</FigureState>, muted: true }]} />);
    expect(html).toContain("None yet");
    expect(html).toContain("font-sans");
    expect(html).toMatch(/<dd class="[^"]*text-muted-foreground/);
  });

  test("a figure nobody has yet is a dash, named for screen readers, its reason in the row's line of context", () => {
    const html = renderToStaticMarkup(
      <SummaryCard title="Per month" rows={[{ label: "Fixed costs", hint: "Nothing scheduled or seen in statements", value: <NoFigure label="None yet" />, muted: true }]} />
    );
    expect(html).toContain('<span aria-hidden="true">—</span>');
    expect(html).toContain('<span class="sr-only">None yet</span>');
    expect(html).toMatch(/<dt[^>]*>.*Nothing scheduled or seen in statements.*<\/dt>/);
  });

  test("small print sits behind a labelled ⓘ with a phone-sized target, not under the numbers", () => {
    const html = renderToStaticMarkup(<SummaryCard title="Per month" detail="How it adds up" rows={[]} />);
    expect(html).toContain('aria-label="About per month"');
    expect(html).toContain('data-size="info"');
    // The popover's content only mounts when it opens.
    expect(html).not.toContain("How it adds up");
  });
});

describe("section card", () => {
  test("a region named by its heading, the description under the title on phones only, the action beside the title", () => {
    const html = renderToStaticMarkup(
      <SectionCard id="spending" title="Spending" description="Recorded in Nov so far" action={<button type="button">New category</button>}>
        <p>rows</p>
      </SectionCard>
    );
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-labelledby="spending-heading"');
    expect(html).toContain('<h2 id="spending-heading">Spending</h2>');
    expect(html).toMatch(/data-slot="card-description"[^>]*class="[^"]*lg:hidden[^"]*"[^>]*>Recorded in Nov so far/);
    expect(html).toMatch(/data-slot="card-action".*New category/);
    expect(html).toContain("<p>rows</p>");
  });
});
