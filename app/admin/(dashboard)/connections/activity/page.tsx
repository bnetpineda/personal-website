import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ChevronLeft, CircleHelp, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ItemGroup } from "@/components/ui/item";
import { RowLink } from "@/components/ui/row-link";
import { SearchField, SearchFieldInput, SearchFieldSubmit } from "@/components/ui/search-field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getCategories, getFx } from "@/lib/dal";
import { fxToPhp } from "@/lib/finance/calc";
import { PROVIDER_META } from "@/lib/finance/connections/types";
import { dayRangeLabel, todayManila } from "@/lib/finance/dates";
import { BANK_ACTIVITY_PAGE, getBankActivity, type BankActivityFilter } from "@/lib/finance/imports/dal";
import { bankFiling, refileChoices, type BankFiling } from "@/lib/finance/imports/review";
import { BankLineRow, RefileActions, type BankLine } from "../../../_components/bank-activity";
import { CHECK_BELOW, byDay, filedBy, filingReason, needsCheck } from "../../../_components/bank-lines";
import { DayHeader, FlowAmount, ListCard, RowAmount } from "../../../_components/day-header";
import { displayTitle } from "../../../_components/display-title";
import { BANK_FILING_WORDS } from "../../../_components/labels";
import { ActiveFilters, FiltersSheet } from "../../../_components/history-controls";
import { dayHeading } from "../../../_components/portfolio-format";
import { recordedPesos, savedRatesOn } from "../../../_components/recorded-pesos";
import { EmptyState, InfoNote, Money, PageHeader } from "../../../_components/ui";
import { HowItWorks } from "../../../_components/portfolio-summary";

export const maxDuration = 120;

export const metadata: Metadata = { title: "Bank activity" };

const BANKS = ["wise", "maribank", "gotyme"] as const;
const FILTERS: readonly { value: BankActivityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "posted", label: BANK_FILING_WORDS.posted },
  { value: "transfer", label: "Transfers" },
  { value: "duplicate", label: BANK_FILING_WORDS.duplicate },
  { value: "ignored", label: BANK_FILING_WORDS.ignored },
  { value: "pending", label: BANK_FILING_WORDS.pending },
];
/** Phones: the lines AI filed without being sure, a filter of their own (in the Filters sheet and as a chip on top). */
const REVIEW = { value: "review", label: "Needs review" } as const satisfies { value: BankActivityFilter; label: string };
const BADGE: Record<BankFiling, "success" | "outline" | "warning" | "secondary"> = {
  posted: "success", transfer: "outline", ignored: "secondary", duplicate: "warning", pending: "outline", investment: "outline",
};

/** The search box (it keeps the bank and filter it was used with). */
function SearchForm({ bank, filter, q, className }: { bank: string; filter: string; q: string; className: string }) {
  return (
    <Form action="/admin/connections/activity" role="search" className={className}>
      {bank !== "all" && <input type="hidden" name="bank" value={bank} />}
      {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
      <ButtonGroup className="w-full">
        <Input key={q} name="q" type="search" defaultValue={q} placeholder="Search bank activity…" aria-label="Search bank activity" autoComplete="off" />
        <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search /></Button>
      </ButtonGroup>
    </Form>
  );
}

/**
 * Every bank statement line and where it went. Rules and AI file imports without asking, so this is
 * where a misfiled salary or a payment wrongly taken for a transfer is found and put right.
 */
export default async function BankActivityPage({ searchParams }: { searchParams: Promise<{ bank?: string; filter?: string; q?: string; page?: string }> }) {
  const params = await searchParams;
  const bank = BANKS.find((b) => b === params.bank) ?? "all";
  const filter = [...FILTERS, REVIEW].find((f) => f.value === params.filter)?.value ?? "all";
  const page = /^\d{1,5}$/.test(params.page ?? "") ? Number(params.page) : 0;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const [data, categories, fx] = await Promise.all([getBankActivity({ provider: bank, filter, q, page, reviewBelow: CHECK_BELOW }), getCategories(), getFx()]);
  const href = (next: { bank?: string; filter?: string; page?: number; q?: string } = {}) => {
    const query = new URLSearchParams();
    const b = next.bank ?? bank, f = next.filter ?? filter, words = next.q ?? q;
    if (b !== "all") query.set("bank", b);
    if (f !== "all") query.set("filter", f);
    if (words) query.set("q", words);
    if (next.page) query.set("page", String(next.page));
    const s = query.toString();
    return s ? `/admin/connections/activity?${s}` : "/admin/connections/activity";
  };
  const options = (income: boolean) => categories.filter((c) => !c.archived && c.kind === (income ? "income" : "expense"))
    .map(({ id, name, color, archived }) => ({ id, name, color, archived }));
  const countOf = (f: BankActivityFilter) => f === "all" ? [...data.counts.values()].reduce((a, b) => a + b, 0) : f === "review" ? data.review : data.counts.get(f) ?? 0;

  // Every list leads with pesos: a counted line as it was recorded on the Overview (the Overview's figure), any other
  // foreign line at its day's saved rate (today's when there's none).
  const foreign = data.entries.filter((e) => e.currency !== "PHP");
  const [recorded, savedRate] = await Promise.all([
    recordedPesos(foreign.filter((e) => bankFiling(e) === "posted").map((e) => e.id)),
    savedRatesOn(foreign.map((e) => ({ currency: e.currency, on: e.occurredOn }))),
  ]);
  const pesos = (e: (typeof data.entries)[number]): number | null => {
    if (e.currency === "PHP") return e.amount;
    const kept = recorded.get(e.id);
    if (kept != null) return Math.sign(e.amount) * kept;
    const rate = savedRate(e.currency, e.occurredOn) ?? fxToPhp(fx, e.currency);
    return rate == null ? null : Math.round(e.amount * rate * 100) / 100;
  };
  const counted = (filing: BankFiling) => filing !== "ignored" && filing !== "duplicate";

  // Phones: each line as a row that opens its own sheet, grouped by day.
  const colors = new Map(categories.map((c) => [c.id, c.color]));
  const today = todayManila();
  const lines: BankLine[] = data.entries.map((e) => {
    const filing = bankFiling(e);
    const { reason, confidence } = filingReason(e.aiReason, filing === "duplicate");
    const shown = displayTitle(e.description, e.provider);
    return {
      id: e.id,
      description: e.description,
      title: shown.title,
      type: shown.type,
      amount: e.amount,
      currency: e.currency,
      php: pesos(e),
      counted: counted(filing),
      occurredOn: e.occurredOn,
      bank: PROVIDER_META[e.provider].name,
      filing,
      status: BANK_FILING_WORDS[filing],
      category: e.category,
      color: e.categoryId != null ? colors.get(e.categoryId) ?? null : null,
      by: filedBy(e.categorizedBy),
      reason,
      confidence,
      check: needsCheck(e.categorizedBy, confidence),
      partner: e.partner ? `${e.partner.description} (${PROVIDER_META[e.partner.provider].name}, ${dayRangeLabel(e.partner.occurredOn, e.partner.occurredOn)})` : null,
      choices: refileChoices(e),
    };
  });
  // A filter with nothing in it is left out of the phone's Filters sheet (unless it's the one chosen). Needs review
  // comes right after All: it's the one that asks something of you.
  const phoneFilters = [FILTERS[0], REVIEW, ...FILTERS.slice(1)].filter((f) => f.value === filter || f.value === "all" || countOf(f.value) > 0);
  const bankName = (b: (typeof BANKS)[number] | "all") => (b === "all" ? "All banks" : PROVIDER_META[b].name);
  const filtersOn = (bank !== "all" ? 1 : 0) + (filter !== "all" ? 1 : 0);
  const filterLabel = [...FILTERS, REVIEW].find((f) => f.value === filter)?.label ?? "All";
  // What each way of filing means, in the page's "How this works" and the phone's Filters sheet.
  const filings = () => (
    <>
      <p><strong>Counted</strong>: in your income or spending on the Overview, under its category. <strong>Transfer</strong>: money between your own accounts, left out of spending. <strong>Already logged</strong>: you or a schedule already logged the same amount that day. <strong>Ignored</strong>: left out of every total.</p>
      <p className="sm:hidden">A counted line leads with its category&apos;s dot; every other line has an empty dot, and says what happened to it. Lines that aren&apos;t counted are grey and left out of the day&apos;s total. <strong>Needs review</strong>: AI filed it but wasn&apos;t sure (under 60%). Tap a line to see why, or to file it yourself.</p>
    </>
  );

  const howItWorks = <>
    <p>Each Wise, MariBank and GoTyme line is filed when it&apos;s imported: by your rules first, then by AI. Nothing waits for you to review it, so check here when a total looks off.</p>
    {filings()}
    <p>Re-filing is your decision: AI won&apos;t change it again, and learns from it.</p>
  </>;

  return <>
    {/*
      "How this works": from lg at the end of the page header's row; below lg never a row of its own under the app bar:
      on a tablet at the end of the filters' row, on a phone the row that ends the page (the one page-level help
      pattern on phones, as on Earnings and Tax).
    */}
    <PageHeader
      title="Bank activity"
      info={
        <span className="max-lg:hidden">
          <InfoNote title="How bank imports are filed">{howItWorks}</InfoNote>
        </span>
      }
    >
      {/* Below lg the app bar has the way back. */}
      <Button asChild variant="ghost" size="sm" className="max-lg:hidden"><Link href="/admin/connections"><ChevronLeft /> Accounts</Link></Button>
    </PageHeader>

    {/* From sm: bank buttons and the search on one line, how lines were filed under them. */}
    <div className="mb-2 flex flex-wrap items-center gap-2 max-sm:hidden">
      <nav aria-label="Filter by bank" className="flex flex-wrap gap-2">
        {(["all", ...BANKS] as const).map((b) => <Button key={b} asChild size="sm" variant={bank === b ? "default" : "outline"}>
          <Link href={href({ bank: b, page: 0 })} aria-current={bank === b ? "true" : undefined}>{b === "all" ? "All banks" : PROVIDER_META[b].name}</Link></Button>)}
      </nav>
      <SearchForm bank={bank} filter={filter} q={q} className="w-full sm:ml-auto sm:w-64" />
    </div>
    <div className="mb-4 flex flex-wrap items-center gap-2 max-sm:hidden">
      {/* Its links are the row's own items, so How this works can share the row's last line on a tablet. */}
      <nav aria-label="Filter by how it was filed" className="contents">
        {FILTERS.map((f) => <Button key={f.value} asChild size="sm" variant={filter === f.value ? "secondary" : "ghost"}>
          <Link href={href({ filter: f.value, page: 0 })} aria-current={filter === f.value ? "true" : undefined}>{f.label} ({countOf(f.value)})</Link></Button>)}
      </nav>
      <span className="ml-auto lg:hidden">
        <InfoNote title="How bank imports are filed" align="end">{howItWorks}</InfoNote>
      </span>
    </div>

    {/*
      Phones: the search row every list has, as on History (the field, then Filters at its height: the bank and how lines
      were filed, with their counts, in a sheet), the lines that need review as a row of their own, the filters that are
      on as chips that clear them, then the list.
    */}
    <div className="mb-4 flex flex-col gap-3 sm:hidden">
      <div className="flex gap-2">
        <Form action="/admin/connections/activity" role="search" className="min-w-0 flex-1">
          {bank !== "all" && <input type="hidden" name="bank" value={bank} />}
          {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
          <SearchField>
            <SearchFieldInput key={q} name="q" defaultValue={q} placeholder="Search bank activity…" aria-label="Search bank activity" autoComplete="off" clearHref={q ? href({ q: "" }) : undefined} />
            <FiltersSheet
              active={filtersOn}
              groups={[
                { label: "Bank", links: (["all", ...BANKS] as const).map((b) => ({ key: b, label: bankName(b), href: href({ bank: b, page: 0 }), active: bank === b })) },
                {
                  label: "How it was filed",
                  links: phoneFilters.map((f) => ({ key: f.value, label: <>{f.label} <span className="tabular-nums">{countOf(f.value)}</span></>, href: href({ filter: f.value, page: 0 }), active: filter === f.value })),
                },
              ]}
            >
              <section aria-label="What these mean" className="flex flex-col gap-2 text-sm">
                <h3 className="font-semibold">What these mean</h3>
                {filings()}
              </section>
            </FiltersSheet>
            <SearchFieldSubmit />
          </SearchField>
        </Form>
      </div>
      {/*
        What asks something of you, at the top as a row in its own card (decision 14 of .mobile-ux/R5-SPEC.md): how many
        lines AI filed without being sure, one tap from showing only them.
      */}
      {filter === "all" && data.review > 0 && (
        <Card size="sm" role="region" aria-label="Lines to review">
          <CardContent>
            <RowLink href={href({ filter: "review", page: 0 })} icon={<CircleHelp className="text-warning-text" />} description="AI wasn't sure how to file them">
              {data.review} {data.review === 1 ? "line needs" : "lines need"} review
            </RowLink>
          </CardContent>
        </Card>
      )}
      {(filtersOn > 0 || q) && (
        <ActiveFilters
          count={`${data.total} ${data.total === 1 ? "entry" : "entries"}`}
          filters={[
            ...(bank !== "all" ? [{ key: "bank", label: bankName(bank), href: href({ bank: "all", page: 0 }), name: `Show all banks, not only ${bankName(bank)}` }] : []),
            ...(filter !== "all" ? [{ key: "filter", label: filterLabel, href: href({ filter: "all", page: 0 }), name: `Show every line, not only ${filterLabel}` }] : []),
          ]}
        />
      )}
    </div>

    {!data.entries.length ? (
      filter === "review" && !q ? (
        <EmptyState title="Nothing to review">AI was sure about every line{bank !== "all" ? ` from ${bankName(bank)}` : ""}.</EmptyState>
      ) : (
        <EmptyState title={q || filter !== "all" || bank !== "all" ? "Nothing matches" : "No bank imports yet"}>
          {q || filter !== "all" || bank !== "all" ? "Try another word or filter." : "Import a Wise, MariBank or GoTyme statement on Accounts."}
        </EmptyState>
      )
    ) : (
      <>
        <Card className="mb-4 gap-0 overflow-hidden py-0 max-sm:hidden"><Table>
          <TableHeader><TableRow>
            <TableHead>Activity</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="hidden md:table-cell">Filed as</TableHead><TableHead><span className="sr-only">Re-file</span></TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {data.entries.map((e) => {
              const filing = bankFiling(e);
              // The reason in plain words: without the model's name, with its confidence.
              const said = filingReason(e.aiReason, filing === "duplicate");
              const reason = said.reason && said.confidence != null ? `${said.reason} (${said.confidence}% likely)` : said.reason;
              const by = filedBy(e.categorizedBy);
              const status = <>
                <Badge variant={BADGE[filing]}>{BANK_FILING_WORDS[filing]}</Badge>
                {e.category && <span className="text-xs"> {e.category}</span>}
                <br />
                <span className="text-xs text-muted-foreground">
                  {[by && `By ${by}`, reason].filter(Boolean).join(": ")}
                  {e.partner && <> · Paired with <span className="group-data-[private=true]/shell:blur-sm">{e.partner.description}</span> ({PROVIDER_META[e.partner.provider].name}, {dayRangeLabel(e.partner.occurredOn, e.partner.occurredOn)})</>}
                </span>
              </>;
              // The same name and amount as the phone's rows (and the Overview's): cleaned, pesos first; the bank's own
              // wording on hover.
              const shown = displayTitle(e.description, e.provider);
              const php = pesos(e);
              return <TableRow key={e.id}>
                <TableCell className="whitespace-normal">
                  <span title={shown.title !== e.description ? e.description : undefined} className="group-data-[private=true]/shell:blur-sm">{shown.title}</span>
                  <br />
                  <span className="text-xs text-muted-foreground">{[dayRangeLabel(e.occurredOn, e.occurredOn), shown.type, PROVIDER_META[e.provider].name].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 block md:hidden">{status}</span>
                </TableCell>
                <TableCell className="text-right align-top">
                  <RowAmount
                    php={<FlowAmount value={php ?? e.amount} currency={php == null ? e.currency : "PHP"} muted={!counted(filing)} />}
                    original={php != null && e.currency !== "PHP" ? <Money value={e.amount} currency={e.currency} signed /> : undefined}
                  />
                </TableCell>
                <TableCell className="hidden whitespace-normal align-top md:table-cell">{status}</TableCell>
                <TableCell className="w-10 align-top">
                  <RefileActions id={e.id} description={e.description} income={e.amount > 0} choices={refileChoices(e)} categories={options(e.amount > 0)} />
                </TableCell>
              </TableRow>;
            })}
          </TableBody>
        </Table></Card>
        {/*
          Phones: the list is the page (no card around a feed this long), each day under a header that stays under the
          app bar while its lines scroll by, with the day's net in pesos: what counted, so ignored lines stay out of it.
        */}
        <ListCard variant="page" className="mb-4 sm:hidden">
          {byDay(lines).map(([day, list]) => {
            const kept = list.filter((line) => line.counted);
            const total = kept.every((line) => line.php != null) ? kept.reduce((sum, line) => sum + (line.php ?? 0), 0) : null;
            return (
              <section key={day} aria-label={dayHeading(day, today)}>
                <DayHeader as="h2" sticky day={day} today={today} count={kept.length} total={total == null || !kept.length ? undefined : <FlowAmount value={Math.round(total * 100) / 100} />} />
                <ItemGroup>
                  {list.map((line) => <BankLineRow key={line.id} line={line} categories={options(line.amount > 0)} />)}
                </ItemGroup>
              </section>
            );
          })}
        </ListCard>
      </>
    )}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{data.total} {data.total === 1 ? "entry" : "entries"} · page {page + 1} of {Math.max(1, Math.ceil(data.total / BANK_ACTIVITY_PAGE))}</p>
      <div className="flex gap-2">
        {page > 0 && <Button asChild variant="outline" size="sm"><Link href={href({ page: page - 1 })}>Previous</Link></Button>}
        {(page + 1) * BANK_ACTIVITY_PAGE < data.total && <Button asChild variant="outline" size="sm"><Link href={href({ page: page + 1 })}>Next</Link></Button>}
      </div>
    </div>
    <div className="mt-4 sm:hidden">
      <HowItWorks row title="How bank imports are filed" description="Rules first, then AI; what each label means">
        {howItWorks}
      </HowItWorks>
    </div>
  </>;
}
