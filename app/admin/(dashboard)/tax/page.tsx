import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MetaList } from "@/components/ui/meta-list";
import { Swatch } from "@/components/ui/swatch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getCategories, getFx, getIncomeForYear, getIncomeYears, getTaxWithheld } from "@/lib/dal";
import { fxToPhp, sumInPhp } from "@/lib/finance/calc";
import { PROVIDER_META } from "@/lib/finance/connections/types";
import { dayRangeLabel, daysBetween, fullDayLabel, shortDayLabel, todayManila } from "@/lib/finance/dates";
import {
  EIGHT_PERCENT_EXEMPT,
  EIGHT_PERCENT_LIMIT,
  OSD_RATE,
  PERCENTAGE_TAX_RATE,
  compareOptions,
  countsAsReceipts,
  projectedYear,
  quarterlyReceipts,
  taxDeadlines,
} from "@/lib/finance/tax";
import { cn } from "@/lib/utils";
import { SegmentedLinks } from "../../_components/filter-links";
import { HowItWorks } from "../../_components/portfolio-summary";
import { FigureState, SectionCard, SummaryCard } from "../../_components/summary-card";
import { EmptyState, InfoNote, MissingFxAlert, Money, PageHeader, Panel, Pct, StatCards } from "../../_components/ui";
import { ReceiptSwitch } from "./receipt-switch";
import { askAtPace, askParts, choiceOpen, periodEnd, periodOver } from "./returns";

/** Server Actions run under the calling page's limit (⌘K can sync from any page); see lib/finance/deadline.ts. */
export const maxDuration = 120;

export const metadata: Metadata = { title: "Tax estimate" };

type Params = { year?: string; skip?: string };

/** `?skip=` lists income categories left out of receipts; without it, the defaults apply. */
function skippedIds(params: Params, categories: { id: number; name: string }[]): Set<number> {
  if (typeof params.skip !== "string") return new Set(categories.filter((c) => !countsAsReceipts(c.name)).map((c) => c.id));
  return new Set(params.skip.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0));
}

const href = (year: number, skip: Set<number>) => `/admin/tax?${new URLSearchParams({ year: String(year), skip: [...skip].sort((a, b) => a - b).join(",") })}`;

type Option = "eight" | "graduated";

/** A figure column on phones: the same width in both tables, so the 8% and graduated figures line up down the page. */
const figureCell = "flex w-22 shrink-0 items-center justify-end px-2 py-2 text-right";

/**
 * A two-option row on phones: its label, then the 8% and graduated figures. The cheaper option's column is tinted the
 * whole way down (the answer, visible in the table too), rounded at its ends; every header cell is the same meta text
 * on one line, the cheaper one marked with a check and its name in ink.
 */
function OptionRow({ label, eight, graduated, cheaper, total = false, header = false, last = false }: {
  label: ReactNode; eight: ReactNode; graduated: ReactNode; cheaper: Option | null; total?: boolean; header?: boolean; last?: boolean;
}) {
  const cell = (option: Option) =>
    cn(figureCell, !header && "font-mono max-lg:type-amount", cheaper === option && "bg-primary/20", cheaper === option && header && "rounded-t-md", cheaper === option && last && "rounded-b-md");
  return (
    <div role="row" className={cn("flex items-stretch", header ? "border-b border-border text-muted-foreground type-meta" : "text-sm", total && "border-t border-border/25 font-semibold")}>
      <span role={header ? "columnheader" : "rowheader"} className="flex min-w-0 flex-1 items-center py-2">
        {label}
      </span>
      <span role={header ? "columnheader" : "cell"} className={cell("eight")}>
        {eight}
      </span>
      <span role={header ? "columnheader" : "cell"} className={cell("graduated")}>
        {graduated}
      </span>
    </div>
  );
}

/**
 * A projected tax in whole pesos: the card's header says once that these are estimates, so no "≈" in every cell, and
 * nothing to pay is ₱0 (muted), a figure like the rest rather than a word.
 */
function TaxFigure({ value }: { value: number }) {
  return value === 0 ? (
    <span className="text-muted-foreground">
      <Money value={0} whole />
    </span>
  ) : (
    <Money value={value} whole />
  );
}

/** The column heading of the cheaper option: a check and ink, the same face and line as the other headings. */
function OptionHeading({ cheaper, children }: { cheaper: boolean; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center justify-end gap-1", cheaper && "font-semibold text-foreground")}>
      {cheaper && <Check aria-hidden className="size-4 shrink-0" />}
      {children}
      {cheaper && <span className="sr-only"> (cheaper)</span>}
    </span>
  );
}

/** The 8% option over its limit: a dash in the figure column, named for screen readers. */
function NotAvailable() {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden>—</span>
      <span className="sr-only">Not available</span>
    </span>
  );
}

/** "Jan–Sep": the months a return's receipts cover (they add up from January). */
function receiptsSpan(period: string) {
  return `Jan–${{ Q1: "Mar", Q2: "Jun", Q3: "Sep" }[period] ?? "Dec"}`;
}

/**
 * A return on phones: its name and, under it, when it's due and what it rests on (a `MetaList`, so nothing dangles);
 * its two figures in the options table's columns, the cheaper option's cell tinted so the column runs unbroken down the
 * table (the last row rounds it off). A past return is muted.
 */
function ReturnRow({ title, meta, eight, graduated, cheaper, past, last }: {
  title: ReactNode; meta: ReactNode; eight: ReactNode; graduated: ReactNode; cheaper: Option | null; past: boolean; last: boolean;
}) {
  const cell = (option: Option) => cn(figureCell, "items-start font-mono max-lg:type-amount", cheaper === option && "bg-primary/20", cheaper === option && last && "rounded-b-md");
  return (
    <div role="row" className={cn("flex items-stretch text-sm", past && "text-muted-foreground")}>
      <div role="rowheader" className="flex min-w-0 flex-1 flex-col gap-0.5 py-2 pr-2">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">{title}</span>
        <span className="text-muted-foreground">{meta}</span>
      </div>
      <span role="cell" className={cell("eight")}>
        {eight}
      </span>
      <span role="cell" className={cell("graduated")}>
        {graduated}
      </span>
    </div>
  );
}

/**
 * A self-employed income tax estimate for the Philippines: gross receipts by quarter, the 8% option
 * against graduated rates, and the year's returns with what each would ask for. An estimate only.
 * Phones open on the answer (the cheaper option, about how much it saves, the next return) and show
 * the comparison as two aligned columns instead of tables that don't fit.
 */
export default async function TaxPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const today = todayManila();
  const thisYear = Number(today.slice(0, 4));
  const requested = Number(params.year);
  const year = Number.isInteger(requested) && requested >= 2000 && requested <= thisYear ? requested : thisYear;
  const [categories, income, years, withheld, fx] = await Promise.all([getCategories("income"), getIncomeForYear(year), getIncomeYears(), getTaxWithheld(year), getFx()]);

  const skip = skippedIds(params, categories);
  const receipts = income.filter((e) => !skip.has(e.categoryId));
  const quarters = quarterlyReceipts(receipts, year);
  const soFar = quarters.reduce((a, b) => a + b, 0);
  const closed = year < thisYear;
  const fullYear = projectedYear(soFar, year, today);
  const options = compareOptions(fullYear);
  const deadlines = taxDeadlines(year, quarters, today);
  const next = deadlines.find((d) => d.status === "next");
  // What each return asks: worked out from what's recorded once its period is over; while it runs, at the pace so far
  // (an estimate, and its row says so), never a "₱0" that only means nothing is recorded yet.
  const asks = deadlines.map((d, i) =>
    periodOver(d.period, year, today) ? { eightPercent: d.eightPercent, graduated: d.graduated, worked: true } : { ...askAtPace(deadlines, i, soFar, year, today), worked: false }
  );
  const nextIndex = next ? deadlines.indexOf(next) : -1;
  const nextAsk = next ? asks[nextIndex] : undefined;
  // The option is chosen on the first quarter's return: once that's due (or the year is over) the hero is the next
  // return, not a choice that can no longer be made.
  const chosen = closed || !choiceOpen(year, today);
  const byCategory = new Map<number, number>();
  for (const e of income) byCategory.set(e.categoryId, (byCategory.get(e.categoryId) ?? 0) + e.amountPhp);
  const shownCategories = categories.filter((c) => (byCategory.get(c.id) ?? 0) > 0 || !c.archived);
  const withheldPhp = sumInPhp(fx, withheld.map((w) => ({ amount: w.total, currency: w.currency })));
  const withheldForeign = withheld.some((w) => w.currency !== "PHP");
  const yearOptions = [...new Set([thisYear, ...years.filter((y) => y <= thisYear)])].sort((a, b) => b - a).slice(0, 6);
  const optionLabel = (o: "eight" | "graduated") => (o === "eight" ? "8% option" : "Graduated + 3%");
  /** The option in a sentence ("On the 8% option, …"). */
  const optionWords = (o: "eight" | "graduated") => (o === "eight" ? "the 8% option" : "graduated rates + 3%");
  const cheaperTax = options.better === "eight" ? options.eightPercent! : options.graduated.total;
  const span = closed ? String(year) : `${year} at this pace`;
  // The hero's figure: what the next return asks under the cheaper option, and what that rests on, so the card can say
  // why it isn't the options table's total (the returns before it already asked the rest).
  const heroParts = next && soFar > 0 ? askParts(asks, nextIndex, options.better) : null;
  const returnName = (period: string) => (period === "Annual" ? "Annual return" : `${period} return`);
  const toggleHref = (id: number) => {
    const nextSkip = new Set(skip);
    if (nextSkip.has(id)) nextSkip.delete(id);
    else nextSkip.add(id);
    return href(year, nextSkip);
  };

  // The small print, for the desktop's "How this works" and the phone's row at the end of the page (each its own copy).
  const smallPrint = (phone: boolean) => (
    <>
      {/* The desktop says this in its alert at the top. */}
      {phone && <p>An estimate, not tax advice: check the figures and your choice of option with an accountant or the BIR before filing.</p>}
      <p>Gross receipts are the income entries in the categories marked below, in PHP at the rate when each was recorded.</p>
      <p>The 8% option taxes gross receipts above <Money value={EIGHT_PERCENT_EXEMPT} /> at 8%, in place of graduated rates and percentage tax. It isn&apos;t available above <Money value={EIGHT_PERCENT_LIMIT} />.</p>
      <p>Graduated rates use the 2023 table on net income after the {OSD_RATE * 100}% optional standard deduction, plus {PERCENTAGE_TAX_RATE * 100}% percentage tax on gross receipts (Form 2551Q, filed separately).</p>
      <p>Quarterly returns are cumulative: each one works out tax on the year so far and takes off what earlier quarters paid.</p>
      <p>It doesn&apos;t know about other income, itemized deductions, Form 2307 withholding, or services exported at zero rate. Confirm with an accountant before you file.</p>
    </>
  );
  const howItWorks = <InfoNote title="How this is worked out">{smallPrint(false)}</InfoNote>;

  return (
    <>
      {/* Phones: How this works (with the disclaimer) is the row that ends the page, not a row of its own up here. */}
      <PageHeader title="Tax estimate" info={<span className="max-lg:hidden">{howItWorks}</span>} />

      <Alert className="mb-4 max-lg:hidden">
        <AlertTitle>An estimate, not tax advice</AlertTitle>
        <AlertDescription>Built from what you&apos;ve recorded here. Check the figures and your choice of option with an accountant or the BIR before filing.</AlertDescription>
      </Alert>

      {/* The year is a view of the same page, not a filter: one segmented control (chips from lg, as before). */}
      {yearOptions.length > 1 && (
        <div className="mb-4">
          <SegmentedLinks label="Year" links={yearOptions.map((y) => ({ key: String(y), label: y, href: href(y, skip), active: y === year }))} />
        </div>
      )}

      <div className="max-lg:hidden">
        <StatCards
          items={[
            { label: closed ? `Gross receipts · ${year}` : `Gross receipts · ${year} so far`, value: <Money value={soFar} />, primary: true, hint: `${receipts.length} income ${receipts.length === 1 ? "entry" : "entries"}` },
            ...(closed ? [] : [{ label: "Full year at this pace", value: <Money value={fullYear} />, hint: "The year so far, scaled to twelve months" }]),
            {
              label: "Cheaper option",
              value: soFar > 0 ? optionLabel(options.better) : "—",
              hint: soFar > 0 ? (options.eightPercent == null ? "Over the ₱3M limit for 8%" : <>Saves about <Money value={options.saving} compact /> a year</>) : "No receipts recorded",
            },
          ]}
        />
      </div>

      {/*
        Phones: the answer first (the page's one lime card), then what it rests on. The answer is the next return: what
        it asks under the cheaper option and when it's due (the Returns card has both options' figures; the page can't
        know which one was chosen), and while the option can still be chosen (on the first quarter's return) it says so.
        With every return of the year past, it's the year's tax under the cheaper option.
      */}
      <div className="mb-4 flex flex-col gap-4 lg:hidden">
        <Card variant={soFar > 0 ? "primary" : "default"} size="sm" role="group" aria-label="The answer">
          <CardContent className="flex flex-col gap-1">
            {/*
              Decision 11 of .mobile-ux/R5-SPEC.md: the amount and the date lead ("≈ ₱X, due <date>"), then which option
              and what it saves; under a hairline one line says how the figure meets the options table's total (the
              returns before it asked the rest), and the form code is small print.
            */}
            {heroParts && next && nextAsk ? (
              <>
                <p className="type-eyebrow">Next return · {daysBetween(today, next.dueOn) === 0 ? "due today" : `in ${daysBetween(today, next.dueOn)} days`}</p>
                <p className="font-display text-4xl tabular-nums">
                  <Money value={heroParts.ask} whole={nextAsk.worked || heroParts.ask === 0} estimate={!nextAsk.worked && heroParts.ask !== 0} />
                </p>
                <p className="font-medium">Due {fullDayLabel(next.dueOn)}</p>
                <p className="text-sm">
                  {options.eightPercent == null ? (
                    "On graduated rates: 8% isn't available above ₱3M of receipts"
                  ) : !chosen && next.period === "Q1" ? (
                    <>
                      On {optionWords(options.better)}: choose it on this return. It saves <Money value={options.saving} estimate /> over the year
                    </>
                  ) : (
                    <>
                      On {optionWords(options.better)}, cheaper for {year} by <Money value={options.saving} whole={closed} estimate={!closed} />
                    </>
                  )}
                </p>
                <div className="mt-3 flex flex-col gap-1 border-t border-primary-foreground/20 pt-3 type-meta">
                  <p>
                    {heroParts.before === 0 ? (
                      next.period === "Annual" ? (
                        <>The year&apos;s whole {options.better === "graduated" ? "income tax" : "tax"}: the quarterly returns asked nothing</>
                      ) : (
                        <>Tax on {receiptsSpan(next.period)} receipts{nextAsk.worked ? "" : " at this pace"}; the year&apos;s is below</>
                      )
                    ) : (
                      <>
                        {next.period === "Annual" ? `The year's ${options.better === "graduated" ? "income tax" : "tax"}` : `Tax on ${receiptsSpan(next.period)}`}{" "}
                        <Money value={heroParts.upTo} whole={nextAsk.worked} estimate={!nextAsk.worked} />, less <Money value={heroParts.before} whole /> the {next.period === "Annual" ? "quarterly" : "earlier"} returns asked
                      </>
                    )}
                  </p>
                  <p>
                    {returnName(next.period)} · Form {next.form}
                  </p>
                </div>
              </>
            ) : soFar > 0 ? (
              <>
                <p className="type-eyebrow">{closed ? `Tax for ${year}` : "The year at this pace"}</p>
                <p className="font-display text-4xl tabular-nums">
                  <Money value={cheaperTax} whole={closed} estimate={!closed} />
                </p>
                <p className="text-sm">
                  {options.eightPercent == null ? (
                    "On graduated rates: 8% isn't available above ₱3M of receipts"
                  ) : (
                    <>
                      On {optionWords(options.better)}, <Money value={options.saving} whole={closed} estimate={!closed} /> less than {options.better === "eight" ? "graduated + 3%" : "the 8% option"}
                    </>
                  )}
                </p>
              </>
            ) : (
              <>
                <p className="py-1">
                  <FigureState>No receipts recorded yet</FigureState>
                </p>
                {next && (
                  <p className="text-sm text-muted-foreground">
                    Next return: {returnName(next.period)}, due {fullDayLabel(next.dueOn)} · Form {next.form}
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>
        <SummaryCard
          title={`Gross receipts · ${year}`}
          rows={[
            { label: closed ? "The year" : "So far", hint: `${receipts.length} income ${receipts.length === 1 ? "entry" : "entries"}`, value: <Money value={soFar} /> },
            ...(closed ? [] : [{ label: "Full year at this pace", hint: "The year so far, scaled to twelve months", value: <Money value={fullYear} estimate /> }]),
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 max-lg:gap-4 lg:grid-cols-2">
        <SectionCard
          id="two-options"
          title={
            <>
              <span className="lg:hidden">The two options</span>
              <span className="max-lg:hidden">{closed ? `The two options · ${year}` : `The two options · full year at this pace`}</span>
            </>
          }
          description={soFar === 0 ? undefined : closed ? `Tax on ${year}'s receipts, in whole pesos` : "Estimated tax for the full year at this pace"}
        >
          {soFar === 0 ? (
            <EmptyState size="sm" title="No receipts yet">Income in the categories below shows up here.</EmptyState>
          ) : (
            <>
              {/* Phones: three aligned columns that fit, in whole pesos (they're projections; the header says so once). */}
              <div className="flex flex-col gap-3 lg:hidden">
                <div role="table" aria-label={`The two options, ${span}`}>
                  <OptionRow
                    header
                    cheaper={options.better}
                    label={<span className="sr-only">Tax</span>}
                    eight={<OptionHeading cheaper={options.better === "eight"}>8%</OptionHeading>}
                    graduated={<OptionHeading cheaper={options.better === "graduated"}>Graduated</OptionHeading>}
                  />
                  <OptionRow cheaper={options.better} label="Income tax" eight={options.eightPercent == null ? <NotAvailable /> : <TaxFigure value={options.eightPercent} />} graduated={<TaxFigure value={options.graduated.incomeTax} />} />
                  <OptionRow cheaper={options.better} label="Percentage tax" eight={options.eightPercent == null ? "" : <TaxFigure value={0} />} graduated={<TaxFigure value={options.graduated.percentageTax} />} />
                  <OptionRow cheaper={options.better} total label="Total" eight={options.eightPercent == null ? "" : <TaxFigure value={options.eightPercent} />} graduated={<TaxFigure value={options.graduated.total} />} />
                  <OptionRow cheaper={options.better} last label="Share of receipts" eight={options.eightPercent == null ? "" : <Pct value={fullYear > 0 ? options.eightPercent / fullYear : null} />} graduated={<Pct value={fullYear > 0 ? options.graduated.total / fullYear : null} />} />
                </div>
                <p className="text-sm text-muted-foreground">You choose on the first quarter&apos;s return ({shortDayLabel(`${year}-05-15`)}) and it holds for the year. Without a choice, graduated rates apply.</p>
              </div>
              <div className="flex flex-col gap-3 max-lg:hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead />
                      <TableHead className="text-right">8% option</TableHead>
                      <TableHead className="text-right">Graduated + 3%</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell>Income tax</TableCell>
                      <TableCell className="text-right font-mono">{options.eightPercent == null ? "Not available" : <Money value={options.eightPercent} />}</TableCell>
                      <TableCell className="text-right font-mono"><Money value={options.graduated.incomeTax} /></TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell>Percentage tax</TableCell>
                      <TableCell className="text-right font-mono">{options.eightPercent == null ? "" : <Money value={0} />}</TableCell>
                      <TableCell className="text-right font-mono"><Money value={options.graduated.percentageTax} /></TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-mono font-bold">{options.eightPercent == null ? "" : <Money value={options.eightPercent} />}</TableCell>
                      <TableCell className="text-right font-mono font-bold"><Money value={options.graduated.total} /></TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell>Share of receipts</TableCell>
                      <TableCell className="text-right font-mono">{options.eightPercent == null ? "" : <Pct value={fullYear > 0 ? options.eightPercent / fullYear : null} />}</TableCell>
                      <TableCell className="text-right font-mono"><Pct value={fullYear > 0 ? options.graduated.total / fullYear : null} /></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <p className="text-xs text-muted-foreground">
                  You choose on the first quarter&apos;s return ({fullDayLabel(`${year}-05-15`)}) and it holds for the whole year. Without a choice, graduated rates apply.
                </p>
              </div>
            </>
          )}
        </SectionCard>

        <div className="min-w-0 lg:col-span-2 lg:row-start-2">
        <SectionCard id="returns" title={`Returns · ${year}`} description="What each asks under each option. Filing and payment aren't tracked here.">
          {/*
            Phones: the same columns as the options above, the cheaper option's tinted the whole way down in both. A
            return whose period is over shows what it asks on what's recorded (₱0: nothing to pay); one whose period
            still runs shows what it would ask at this pace, and says so, so a zero never stands for "not known yet".
            The next one is tagged; past ones are muted. Under each name, its due date and what it rests on.
          */}
          <div className="flex flex-col gap-3 lg:hidden">
            <div role="table" aria-label={`Returns, ${year}`}>
              <OptionRow
                header
                cheaper={soFar > 0 ? options.better : null}
                label="Return"
                eight={<OptionHeading cheaper={soFar > 0 && options.better === "eight"}>8%</OptionHeading>}
                graduated={<OptionHeading cheaper={soFar > 0 && options.better === "graduated"}>Graduated</OptionHeading>}
              />
              <div role="rowgroup" className="flex flex-col divide-y divide-border/15">
              {deadlines.map((d, i) => {
                const ask = asks[i];
                const past = d.status === "past";
                return (
                  <ReturnRow
                    key={d.period}
                    cheaper={soFar > 0 ? options.better : null}
                    last={i === deadlines.length - 1}
                    past={past}
                    title={
                      <>
                        {d.period} · {d.form}
                        {d.status === "next" && <Badge variant="outline">Next</Badge>}
                      </>
                    }
                    meta={
                      <MetaList
                        items={[
                          // The card's title has the year: a due date in it needs no year, the next year's does.
                          `${past ? "Was due" : "Due"} ${d.dueOn.startsWith(String(year)) ? shortDayLabel(d.dueOn) : dayRangeLabel(d.dueOn, d.dueOn)}`,
                          ask.worked ? (
                            <>
                              {receiptsSpan(d.period)} <Money value={d.cumulative} />
                            </>
                          ) : (
                            `at this pace, to ${shortDayLabel(periodEnd(d.period, year))}`
                          ),
                        ]}
                      />
                    }
                    eight={ask.eightPercent == null ? <NotAvailable /> : <TaxFigure value={ask.eightPercent} />}
                    graduated={<TaxFigure value={ask.graduated} />}
                  />
                );
              })}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">Percentage tax (2551Q) is separate, due the 25th after each quarter.</p>
          </div>
          <div className="max-lg:hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Return</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead className="text-right">Receipts to date</TableHead>
                  <TableHead className="text-right">8%</TableHead>
                  <TableHead className="text-right">Graduated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deadlines.map((d) => (
                  <TableRow key={d.period}>
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-1.5">
                        {d.period} · {d.form}
                        {d.status === "next" && <Badge variant="warning">Next</Badge>}
                      </span>
                    </TableCell>
                    <TableCell>{fullDayLabel(d.dueOn)}</TableCell>
                    <TableCell className="text-right font-mono"><Money value={d.cumulative} /></TableCell>
                    <TableCell className="text-right font-mono">{d.eightPercent == null ? "—" : <Money value={d.eightPercent} />}</TableCell>
                    <TableCell className="text-right font-mono"><Money value={d.graduated} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-3 text-xs text-muted-foreground">
              What each return would ask you to pay on receipts recorded so far, before any tax withheld by clients. Filing and payment aren&apos;t tracked here. Graduated figures leave out the {PERCENTAGE_TAX_RATE * 100}% percentage tax, filed on Form 2551Q by the 25th after each quarter. A due date on a weekend or holiday moves to the next working day.
            </p>
          </div>
        </SectionCard>
        </div>

        <SectionCard id="receipts" title="Counted as receipts" description="What's on counts as business income. Investment income, gifts and refunds start off; turn off any that's pay from an employer.">
          {/* Phones: a list of switches (each row is its switch's touch area), the year's amount beside each, split by straight hairlines. */}
          <div className="lg:hidden">
            <ul className="flex flex-col divide-y divide-border/15">
              {shownCategories.map((c) => {
                const counted = !skip.has(c.id);
                return (
                  <li key={c.id} className="relative flex min-h-12 items-center gap-3 py-1">
                    <Swatch color={c.color} />
                    <span className={cn("min-w-0 flex-1 truncate text-sm font-medium", !counted && "text-muted-foreground")}>{c.name}</span>
                    <span className={cn("shrink-0 font-mono text-sm max-lg:type-amount", !counted && "text-muted-foreground")}>
                      <Money value={byCategory.get(c.id) ?? 0} />
                    </span>
                    <ReceiptSwitch name={c.name} counted={counted} href={toggleHref(c.id)} />
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="max-lg:hidden">
            <p className="mb-3 text-xs text-muted-foreground">Tap a category to count it or leave it out. Investment income, gifts and refunds start out left out. Leave out pay you get as an employee.</p>
            <div className="flex flex-wrap gap-2">
              {shownCategories.map((c) => {
                const counted = !skip.has(c.id);
                return (
                  <Button key={c.id} asChild size="sm" variant={counted ? "default" : "outline"}>
                    <Link href={toggleHref(c.id)} replace scroll={false} aria-label={`${c.name}, ${counted ? "counted" : "left out"}: ${counted ? "leave it out" : "count it"}`}>
                      <Swatch color={c.color} size="sm" />
                      {c.name}
                      <span className="font-mono"><Money value={byCategory.get(c.id) ?? 0} compact /></span>
                    </Link>
                  </Button>
                );
              })}
            </div>
          </div>
        </SectionCard>

        <Panel title="Already withheld">
          {withheld.length === 0 ? (
            <EmptyState size="sm" title="Nothing withheld">Tax your bank or broker takes at source shows up here once its statements are imported.</EmptyState>
          ) : (
            <div className="flex flex-col gap-3">
              <MissingFxAlert currencies={withheldPhp.missing} />
              {/*
                Phones: the one currency rule for lists (decision 6 of R4-SPEC.md): pesos first (whole: a conversion at
                today's rate, which the total says once), the source's own amount small under it.
              */}
              <ul className="flex flex-col divide-y divide-border/15 lg:hidden">
                {withheld.map((w) => {
                  const rate = fxToPhp(fx, w.currency);
                  return (
                    <li key={`${w.provider}-${w.currency}`} className="flex items-baseline justify-between gap-4 py-2">
                      <span className="min-w-0 text-sm">{PROVIDER_META[w.provider]?.name ?? w.provider}</span>
                      <span className="flex shrink-0 flex-col items-end font-mono text-sm max-lg:type-amount">
                        {w.currency !== "PHP" && rate != null ? (
                          <>
                            <Money value={w.total * rate} whole />
                            <span className="font-sans text-muted-foreground type-meta">
                              <Money value={w.total} currency={w.currency} />
                            </span>
                          </>
                        ) : (
                          <Money value={w.total} currency={w.currency} />
                        )}
                      </span>
                    </li>
                  );
                })}
                <li className="flex items-baseline justify-between gap-4 py-2 font-semibold">
                  <span className="text-sm">{withheldForeign ? "Total, at today's rates" : "Total"}</span>
                  <span className="shrink-0 font-mono text-sm max-lg:type-amount">
                    <Money value={withheldPhp.total} estimate={withheldForeign} />
                  </span>
                </li>
              </ul>
              <div className="max-lg:hidden">
                <Table>
                  <TableBody>
                    {withheld.map((w) => (
                      <TableRow key={`${w.provider}-${w.currency}`}>
                        <TableCell>{PROVIDER_META[w.provider]?.name ?? w.provider}</TableCell>
                        <TableCell className="text-right font-mono"><Money value={w.total} currency={w.currency} /></TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell className="font-bold">Total</TableCell>
                      <TableCell className="text-right font-mono font-bold"><Money value={withheldPhp.total} /></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
              <p className="text-xs text-muted-foreground max-lg:text-sm">Mostly final tax on bank interest and tax on dividends abroad. Final tax is already settled, so it isn&apos;t taken off the estimate above.</p>
            </div>
          )}
        </Panel>
      </div>
      {/* Phones: the one page-level help pattern, the row that ends the page; its line says once that this is an estimate. */}
      <div className="mt-4 lg:hidden">
        <HowItWorks row title="How this is worked out" description="An estimate, not tax advice">
          {smallPrint(true)}
        </HowItWorks>
      </div>
    </>
  );
}
