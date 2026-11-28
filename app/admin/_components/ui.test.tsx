import { describe, expect, test } from "bun:test";
import Link from "next/link";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CoverageKey, CoverageMark } from "@/components/ui/coverage-mark";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SegmentedLinks } from "./filter-links";
import { EmptyState, InfoNote, Money, NoFigure, PageHeader, Panel, Pct, StatCards, TokenAmount } from "./ui";

describe("dashboard UI accessibility contracts", () => {
  test("a filter destination is a labelled region with a focusable semantic heading", () => {
    const html = renderToStaticMarkup(<Panel id="activity" title="Recorded activity" focusableHeading>Records</Panel>);
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-labelledby="activity-heading"');
    expect(html).toContain('<h2 id="activity-heading" tabindex="-1"');
  });

  test("layout wrappers retain their accessible section label", () => {
    const html = renderToStaticMarkup(<Panel id="accounts" title="Accounts" className="min-w-0">Balances</Panel>);
    expect(html).toContain('<section id="accounts" aria-labelledby="accounts-heading"');
    expect(html).toContain('<h2 id="accounts-heading"');
  });

  test("an empty state can offer an actionable recovery without hiding its explanation", () => {
    const html = renderToStaticMarkup(<EmptyState title="No records" action={<Button>Import statements</Button>}>Missing records are not zero totals.</EmptyState>);
    expect(html).toContain("Missing records are not zero totals.");
    expect(html).toContain('data-slot="empty-content"');
    expect(html).toContain("Import statements");
  });

  test("every button is a comfortable touch target by default, and the styling prop never leaks onto the DOM", () => {
    const html = renderToStaticMarkup(<Button size="xs">Category</Button>);
    expect(html).toContain("pointer-coarse:min-h-11");
    expect(html).toContain("pointer-coarse:min-w-11");
    expect(html).not.toContain("touch=");
    expect(renderToStaticMarkup(<Button size="xs" touch={false}>Category</Button>)).not.toContain("pointer-coarse:min-h-11");
  });

  test("a link inside a sentence keeps the line's height; its touch area is an overlay", () => {
    const html = renderToStaticMarkup(<Button asChild variant="link" size="inline"><Link href="/admin/history">History</Link></Button>);
    expect(html).toContain("pointer-coarse:min-h-0");
    expect(html).not.toContain("pointer-coarse:min-h-11");
    expect(html).toContain("pointer-coarse:after:-inset-y-3");
    expect(html).toContain("normal-case");
  });

  test("money still participates in the shared privacy mode", () => {
    const html = renderToStaticMarkup(<Money value={1234.5} />);
    expect(html).toContain("1,234.50");
    expect(html).toContain("group-data-[private=true]/shell:blur-sm");
  });

  test("an estimate is rounded to whole units and marked as one; recorded amounts keep their centavos", () => {
    const estimate = renderToStaticMarkup(<Money value={12345.67} estimate />);
    expect(estimate).toContain("≈\u00a0");
    expect(estimate).toContain("12,346");
    expect(estimate).not.toContain(".88");
    expect(renderToStaticMarkup(<Money value={-1500.4} estimate signed />)).toContain("\u2212\u2009₱1,500");
    expect(renderToStaticMarkup(<Money value={12345.67} />)).toContain("12,345.67");
  });

  test("phones never show compact figures: a compact amount is whole pesos below lg and compact only from lg", () => {
    const html = renderToStaticMarkup(<Money value={123456.4} compact />);
    expect(html).toContain('<span class="lg:hidden">₱123,456</span>');
    expect(html).toContain('<span class="max-lg:hidden">₱123.5K</span>');
    const estimate = renderToStaticMarkup(<Money value={12345.67} estimate compact />);
    expect(estimate).toContain("≈ ₱12,346");
    expect(estimate).toContain("≈ ₱12.3K");
  });

  test("a converted list writes whole pesos without repeating ≈ on every row", () => {
    const html = renderToStaticMarkup(<Money value={-2345.24} whole signed />);
    expect(html).toContain("\u2212\u2009₱2,345");
    expect(html).not.toContain("≈");
    expect(html).not.toContain(".24");
  });

  test("small print behind an ⓘ is a named button, not a bare glyph", () => {
    const html = renderToStaticMarkup(<InfoNote variant="icon" label="About net worth" title="Net worth">Balances, minus debts.</InfoNote>);
    expect(html).toContain('aria-label="About net worth"');
    expect(html).toContain('data-size="info"');
    expect(renderToStaticMarkup(<InfoNote title="How tax is worked out">Rates.</InfoNote>)).toContain("How this works");
  });

  test("the page's one hero tile is lime at every width; a primary tile only from lg", () => {
    const html = renderToStaticMarkup(<StatCards items={[{ label: "Portfolio value", value: "1", hero: true }, { label: "Return", value: "2", primary: true }]} />);
    expect(html).toContain('data-variant="primary"');
    expect(html).toContain('data-variant="highlight"');
    expect(html).toContain('data-variant="eyebrow"');
  });

  test("on phones the page title moves to the app bar, but the page keeps its heading for screen readers", () => {
    const html = renderToStaticMarkup(<PageHeader title="Accounts"><Button>Import</Button></PageHeader>);
    expect(html).toContain("<h1");
    expect(html).toContain("Accounts");
    expect(html).toContain("max-lg:sr-only");
  });

  test("one sign rule for money that moves: in is green, out is ink", () => {
    const into = renderToStaticMarkup(<Money value={1250.5} signed tone="flow" />);
    expect(into).toContain("text-success");
    expect(into).toContain("+\u2009₱1,250.50");
    const out = renderToStaticMarkup(<Money value={-480} signed tone="flow" />);
    expect(out).not.toContain("text-success");
    expect(out).not.toContain("text-destructive");
    expect(out).toContain("\u2212\u2009₱480.00");
    expect(renderToStaticMarkup(<Money value={0} signed tone="flow" />)).not.toMatch(/text-(success|destructive)/);
  });

  test("a profit or loss figure: a gain green, a loss red (tone alone means the same)", () => {
    expect(renderToStaticMarkup(<Money value={-75} signed tone="pl" />)).toContain("text-destructive");
    expect(renderToStaticMarkup(<Money value={-75} signed tone />)).toContain("text-destructive");
    expect(renderToStaticMarkup(<Money value={75} signed tone />)).toContain("text-success");
    expect(renderToStaticMarkup(<TokenAmount value={-1.5} currency="USDT" signed tone="pl" />)).toContain("text-destructive");
    expect(renderToStaticMarkup(<TokenAmount value={-1.5} currency="USDT" signed tone="flow" />)).not.toContain("text-destructive");
  });

  test("a line that isn't counted is grey whatever its sign; colours never give a hidden amount away", () => {
    for (const value of [90, -90]) {
      const html = renderToStaticMarkup(<Money value={value} signed tone="muted" />);
      expect(html).toContain("text-muted-foreground");
      expect(html).not.toMatch(/text-(success|destructive)/);
    }
    expect(renderToStaticMarkup(<Money value={90} signed tone="flow" />)).toContain("group-data-[private=true]/shell:text-foreground");
    expect(renderToStaticMarkup(<Money value={-90} signed tone="pl" />)).toContain("group-data-[private=true]/shell:text-foreground");
  });

  test("below lg a page header takes room only when one of its actions shows there", () => {
    // Every action is for wider screens: no empty 16px row under the app bar on a phone or a tablet.
    const wide = renderToStaticMarkup(<PageHeader title="Recurring"><span className="contents max-lg:hidden"><Button>Schedule income</Button></span></PageHeader>);
    expect(wide).toContain("max-lg:mb-0");
    expect(wide).toContain("max-sm:mb-0");
    // Shown on a tablet, not on a phone.
    const tablet = renderToStaticMarkup(<PageHeader title="Accounts"><Button className="max-sm:hidden">Import</Button></PageHeader>);
    expect(tablet).toContain("max-lg:mb-4");
    expect(tablet).toContain("max-sm:mb-0");
    // How this works shows everywhere, so does the 16px under it.
    const info = renderToStaticMarkup(<PageHeader title="Tax estimate" info={<InfoNote title="How tax is worked out">Rates.</InfoNote>} />);
    expect(info).toContain("max-lg:mb-4");
    expect(info).toContain("max-sm:mb-4");
    expect(renderToStaticMarkup(<PageHeader title="Categories" />)).toContain("max-sm:mb-0");
  });

  test("a page that keeps How this works in its own first row on phones passes it hidden there: no row of its own", () => {
    const html = renderToStaticMarkup(<PageHeader title="Tax estimate" info={<span className="max-lg:hidden"><InfoNote title="How tax is worked out">Rates.</InfoNote></span>} />);
    expect(html).toContain("max-lg:mb-0");
    expect(html).toContain("max-sm:mb-0");
    expect(html).toContain("How this works");
    // Hidden below sm only (a tablet still shows it in the row).
    const tablet = renderToStaticMarkup(<PageHeader title="Bank activity" info={<span className="max-sm:hidden"><InfoNote title="How imports are filed">Rules.</InfoNote></span>} />);
    expect(tablet).toContain("max-lg:mb-4");
    expect(tablet).toContain("max-sm:mb-0");
  });

  test("a panel's description sits right under its title; controls get their own row", () => {
    const html = renderToStaticMarkup(<Panel id="flow" title="Cash flow" description="12 months, recorded" toolbar={<span>switch</span>}>Chart</Panel>);
    expect(html).toContain('data-slot="card-description"');
    expect(html).toContain("12 months, recorded");
    expect(html).toContain("max-sm:gap-y-3");
  });

  test("a flat panel drops its card below lg (a long feed on the page), and phone panels never trap sticky headers", () => {
    const flat = renderToStaticMarkup(<Panel id="activity" title="Search" fill flat>Results</Panel>);
    expect(flat).toContain('data-flat="true"');
    expect(flat).toContain("max-lg:border-0");
    expect(flat).toContain("max-lg:bg-transparent");
    expect(flat).toContain("max-lg:group-data-flat/card:px-0");
    const card = renderToStaticMarkup(<Panel id="activity" title="Activity" fill>Rows</Panel>);
    expect(card).not.toContain('data-flat="true"');
    // Below lg a panel's scroll area lets the page scroll instead (it never scrolls there), so sticky headers work.
    expect(card).toContain("max-lg:overflow-visible!");
  });

  test("cards share one phone inset, and a card that sets its own spacing keeps it", () => {
    const plain = renderToStaticMarkup(<Card>Body</Card>);
    expect(plain).toContain("py-(--card-py)");
    expect(plain).toContain("max-sm:[--card-py:--spacing(4)]");
    expect(plain).toContain("max-sm:[--card-gap:--spacing(4)]");
    const table = renderToStaticMarkup(<Card className="gap-0 overflow-hidden py-0">Table</Card>);
    expect(table).not.toContain("py-(--card-py)");
    expect(table).not.toContain("gap-(--card-gap)");
    expect(table).toContain("py-0");
  });

  test("a sign is a true minus or a plus a thin space off the ₱, and a figure never breaks across lines", () => {
    const out = renderToStaticMarkup(<Money value={-333} signed estimate />);
    expect(out).toContain("≈\u00a0\u2212\u2009₱333");
    expect(out).toContain("whitespace-nowrap");
    expect(renderToStaticMarkup(<Pct value={-0.045} tone />)).toContain("\u22124.5%");
    expect(renderToStaticMarkup(<TokenAmount value={-250.12} currency="USDC" signed />)).toContain("\u2212250.12 USDC");
  });

  test("one look for a figure we don't have: a muted regular dash in the body face, named for screen readers", () => {
    const html = renderToStaticMarkup(<NoFigure label="Needs two full months" />);
    expect(html).toContain("max-lg:font-sans max-lg:font-normal");
    expect(html).toContain("text-muted-foreground");
    expect(html).toContain('<span aria-hidden="true">—</span>');
    expect(html).toContain('<span class="sr-only">Needs two full months</span>');
    expect(renderToStaticMarkup(<NoFigure />)).toContain("No data");
    // A missing percentage is the same dash, never a zero.
    expect(renderToStaticMarkup(<Pct value={null} />)).toContain("max-lg:font-sans max-lg:font-normal");
  });

  test("a card's ⓘ sits at its header's top-right, after any action", () => {
    const html = renderToStaticMarkup(<Panel id="ai" title="AI feedback" action={<Button>Refresh</Button>} info={<InfoNote variant="icon" label="About AI feedback" title="AI feedback">Totals only.</InfoNote>}>Text</Panel>);
    expect(html.indexOf("Refresh")).toBeLessThan(html.indexOf('aria-label="About AI feedback"'));
    expect(html).toContain('data-size="info"');
  });

  test("segmented controls keep equal widths and keep room for the check on every segment", () => {
    const group = renderToStaticMarkup(<ToggleGroup type="single" variant="outline" value="all"><ToggleGroupItem value="all">All</ToggleGroupItem><ToggleGroupItem value="spending">Spending</ToggleGroupItem></ToggleGroup>);
    expect(group).toContain("max-lg:data-[spacing=0]:grid max-lg:data-[spacing=0]:auto-cols-fr");
    expect(group).toContain("max-lg:data-[spacing=0]:px-5.75");
    expect(group).toContain("max-lg:data-[spacing=0]:data-[state=on]:px-3");
    const links = renderToStaticMarkup(<SegmentedLinks label="Period" links={[{ key: "a", label: "All time", href: "/a", active: true }, { key: "m", label: "By month", href: "/m", active: false }]} />);
    expect(links).toContain("max-lg:grid max-lg:auto-cols-fr max-lg:grid-flow-col");
    expect(links).toContain("max-lg:px-5.75");
    expect(links).toContain("max-lg:aria-[current=page]:px-3");
  });

  test("a month's coverage is three shapes with words in the key: filled, half-filled, an empty ring", () => {
    expect(renderToStaticMarkup(<CoverageMark coverage="full" />)).toContain("bg-current");
    expect(renderToStaticMarkup(<CoverageMark coverage="partial" />)).toContain("linear-gradient");
    expect(renderToStaticMarkup(<CoverageMark coverage="none" />)).toContain("bg-transparent");
    expect(renderToStaticMarkup(<CoverageMark />)).toContain("size-3");
    const key = renderToStaticMarkup(<CoverageKey />);
    for (const words of ["Recorded in full", "Partly recorded", "No data"]) expect(key).toContain(words);
  });

  test("stat tiles never leave an empty cell, and a lime tile is plain on phones", () => {
    const html = renderToStaticMarkup(<StatCards items={[{ label: "A", value: "1", primary: true }, { label: "B", value: "2" }, { label: "C", value: "3", detail: "Small print" }]} />);
    expect(html.match(/sm:max-lg:col-span-2/g)?.length).toBe(1);
    expect(html).toContain('data-variant="highlight"');
    expect(html).toContain('aria-label="About c"');
  });
});
