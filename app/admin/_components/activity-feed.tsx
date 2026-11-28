"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Form from "next/form";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Download, GraduationCap, ListFilter, Repeat, Search, Sparkles, X } from "lucide-react";
import { PROVIDERS } from "@/lib/finance/connections/meta";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { RowLink } from "@/components/ui/row-link";
import { SearchField, SearchFieldCount, SearchFieldInput, SearchFieldSubmit } from "@/components/ui/search-field";
import { Swatch } from "@/components/ui/swatch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CashFlowKind } from "@/lib/finance/constants";
import { addDays, dayLabel, monthLabel, monthRange } from "@/lib/finance/dates";
import type { EntryFilters } from "@/lib/finance/entry-filters";
import { filingNote } from "@/lib/finance/notes";
import { deleteCashFlow, restoreCashFlow } from "../_actions/cash-flows";
import { needsCheck, filingReason } from "./bank-lines";
import { CashFlowForm, type FormCategory } from "./cash-flow-form";
import { CategoryPicker } from "./category-picker";
import { useDashboardFilters } from "./dashboard-filters";
import { DayHeader, FlowAmount, ReviewFlag } from "./day-header";
import { displayTitle, type DisplayTitle } from "./display-title";
import { NO_SEARCH, exportCsvHref } from "./nav";
import { accountName, foldedGroups } from "./overview-format";
import { dayHeading } from "./portfolio-format";
import { EditableRow } from "./row-actions";
import { EmptyState, Money, Panel, Pct } from "./ui";

/** One cash-flow entry as the feed needs it. */
export interface ActivityEntry {
  id: string;
  kind: CashFlowKind;
  occurredOn: string;
  description: string;
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  account: string | null;
  notes: string | null;
  amount: number;
  currency: string;
  amountPhp: number;
  recurringId: string | null;
}

export interface ActivityCategory {
  id: number;
  kind: CashFlowKind;
  name: string;
  color: string;
  monthlyBudget: number | null;
}

const KINDS = [
  { value: "all", label: "All" },
  { value: "expense", label: "Spending" },
  { value: "income", label: "Income" },
] as const;

/** Phones preview the month's list on its latest days, at least this many entries; "All activity" has the rest. */
const PHONE_ENTRIES = 4;

/**
 * The month's entries (or a search across all months), grouped by day. Type and category filter
 * on the client — the Spending panel sets the category too — so switching is instant.
 *
 * Phones (decision 8 of .mobile-ux/R5-SPEC.md): the Overview shows a preview, not a ledger: an open section with the
 * latest few days, a Search button that opens the search field already focused, the All/Spending/Income switch (it
 * decides what By category shows too), and "All activity" as a row to the month's whole list. That list, and a
 * search, are a screen of their own (the page hides everything else): the field first, nothing clipped under the app
 * bar, whose back arrow is the one way back; the filters and the CSV download live there.
 */
export function ActivityFeed({
  entries,
  search,
  month,
  current,
  coverageNote,
  lastRecordedMonth,
  today,
  categories,
  formCategories,
  accounts,
  totals,
  className,
}: {
  entries: ActivityEntry[];
  /** Set when the list is a search across all months (`more`: the page that loads older results, when there are any). */
  search: { q: string; filters: EntryFilters; dates: string | null; shown: number; more: number | null } | null;
  /** The month on show and this month (YYYY-MM). */
  month: string;
  current: string;
  coverageNote?: string;
  /** A month that actually contains records, rather than an empty previous month. */
  lastRecordedMonth?: string;
  today: string;
  categories: ActivityCategory[];
  formCategories: Record<CashFlowKind, FormCategory[]>;
  accounts: string[];
  /** The month's PHP totals, for what one category adds up to. */
  totals: { expense: number | null; income: number | null; byCategory: Record<number, number | null> };
  className?: string;
}) {
  const filters = useDashboardFilters();
  const searchInput = useRef<HTMLInputElement>(null);
  const filtersId = useId();
  // Amounts and an account open with their fields showing; dates alone (the month's whole list) are said in words.
  const [filtersOpen, setFiltersOpen] = useState(Boolean(search && (search.filters.min != null || search.filters.max != null || search.filters.account)));
  // Phones: the preview's search field, opened by its button and focused in the same tap (so the keyboard comes up).
  // It belongs to the list it was opened on: after a search, or another month, the preview opens closed again.
  const listKey = `${month}|${JSON.stringify(search?.filters ?? null)}`;
  const [openOn, setOpenOn] = useState<string | null>(null);
  const searchOpen = openOn === listKey;
  const openSearch = () => {
    flushSync(() => setOpenOn(listKey));
    searchInput.current?.focus();
  };
  // A search for words, or a list filtered only by dates, amounts or an account (the month's whole list): "Activity".
  const words = Boolean(search?.q);
  // "/" jumps to the search box from anywhere on the page (not while typing elsewhere).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      event.preventDefault();
      searchInput.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // A category filter implies its kind.
  const category = categories.find((c) => c.id === filters.category) ?? null;
  const kind = category?.kind ?? filters.kind;
  const visible = entries.filter((e) => (!kind || e.kind === kind) && (!category || e.categoryId === category.id));
  // Always signed, so a filter doesn't change how the same entry reads; a day's total is its net cash flow.
  const signedAmount = (e: ActivityEntry) => (e.kind === "expense" ? -e.amountPhp : e.amountPhp);
  const sum = (k: CashFlowKind) => visible.filter((e) => e.kind === k).reduce((a, e) => a + e.amountPhp, 0);

  const byDay = new Map<string, ActivityEntry[]>();
  for (const e of visible) byDay.set(e.occurredOn, [...(byDay.get(e.occurredOn) ?? []), e]);
  // Phones: the month's list opens on its latest few days (whole days, so a day's total matches its rows), keeping the
  // Overview short; the rest is a tap away on "All activity". A search or a chosen category is a list you asked for, so
  // it shows whole.
  const days = [...byDay.entries()];
  const foldable = !search && !category;
  const phoneDays = foldable ? foldedGroups(days.map(([, list]) => list.length), PHONE_ENTRIES) : days.length;
  const folded = days.length > phoneDays;
  // The month's whole list: the search screen, filtered to the month's days (type and category kept).
  const range = monthRange(month);
  const allHref = filters.hrefWith({ ...NO_SEARCH, from: range.start, to: addDays(range.end, -1) });

  const active = search?.filters;
  // Dates, amounts and account: how many are on, for the count on the filter button.
  const filtersOn = active ? [active.from, active.to, active.min, active.max, active.account].filter((v) => v != null && v !== "").length : 0;
  const download = { href: exportCsvHref(filters.params), label: search ? "Download these results as CSV" : `Download ${monthLabel(month)} as CSV` };
  const kindProps = {
    type: "single" as const,
    variant: "outline" as const,
    size: "sm" as const,
    value: kind ?? "all",
    onValueChange: (value: string) => value && filters.set({ kind: value === "all" ? null : (value as CashFlowKind), category: null }),
    "aria-label": "Entry type",
  };
  const kindItems = KINDS.map((k) => (
    <ToggleGroupItem key={k.value} value={k.value}>
      {k.label}
    </ToggleGroupItem>
  ));
  // Beside the title from sm; phones put it under the title, its three segments sharing the width equally.
  const kindSwitch = <ToggleGroup {...kindProps}>{kindItems}</ToggleGroup>;
  const kindSwitchFull = (
    <ToggleGroup {...kindProps} className="w-full">
      {kindItems}
    </ToggleGroup>
  );
  const toolbar = (
    <div className="flex flex-col gap-2">
      {/* Always mounted, so screen readers hear the new count when a filter changes. */}
      <p role="status" className="sr-only">
        {visible.length} {visible.length === 1 ? "entry" : "entries"} shown
      </p>
      {/* Phones: in the preview the field waits behind its button; on the search screen it leads. */}
      <Form action="/admin" role="search" key={JSON.stringify(active ?? null)} className={cn(!search && !searchOpen && "max-sm:hidden")}>
        {filters.month && <input type="hidden" name="month" value={filters.month} />}
        {filters.kind && <input type="hidden" name="kind" value={filters.kind} />}
        {category && <input type="hidden" name="category" value={category.id} />}
        {/*
          The search row every list has: below lg the field (the keyboard's search key submits; ✕ empties it, so a new
          search can be typed: the app bar's arrow is the way back) and the filter button at its height (phones: on the
          search screen); the CSV download sits at the end of the list there. From lg the joined desktop group, with its
          search and download buttons.
        */}
        <SearchField>
          <SearchFieldInput
            name="q"
            defaultValue={search?.q ?? ""}
            ref={searchInput}
            placeholder="Search all months…"
            aria-keyshortcuts="/"
            aria-label="Search entries"
            autoComplete="off"
            clearLabel="Clear search"
          />
          {search ? (
            <Button
              type="button"
              variant={filtersOpen ? "default" : "outline"}
              size="icon"
              className="relative"
              aria-label={filtersOn ? `Filters: dates, amounts, account; ${filtersOn} on` : "Filters: dates, amounts, account"}
              aria-expanded={filtersOpen}
              aria-controls={filtersId}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <ListFilter />
              <SearchFieldCount count={filtersOn} />
            </Button>
          ) : (
            <Button
              type="button"
              variant={filtersOpen ? "default" : "outline"}
              size="icon"
              className="relative max-sm:hidden"
              aria-label="Filters: dates, amounts, account"
              aria-expanded={filtersOpen}
              aria-controls={filtersId}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <ListFilter />
            </Button>
          )}
          <SearchFieldSubmit />
          <Button asChild variant="outline" size="icon" className="max-lg:hidden">
            <a href={download.href} download aria-label={download.label} title="Download as CSV">
              <Download />
            </a>
          </Button>
        </SearchField>
        {filtersOpen && (
          <FieldGroup id={filtersId} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor={`${filtersId}-from`}>From</FieldLabel>
              <DatePicker id={`${filtersId}-from`} name="from" defaultValue={active?.from ?? undefined} today={today} placeholder="Any date" />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${filtersId}-to`}>To</FieldLabel>
              <DatePicker id={`${filtersId}-to`} name="to" defaultValue={active?.to ?? undefined} today={today} placeholder="Any date" />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${filtersId}-account`}>Account</FieldLabel>
              <Input id={`${filtersId}-account`} name="account" list={`${filtersId}-accounts`} maxLength={60} placeholder="Any" defaultValue={active?.account ?? ""} autoComplete="off" />
              <datalist id={`${filtersId}-accounts`}>
                {accounts.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${filtersId}-min`}>At least (PHP)</FieldLabel>
              <Input id={`${filtersId}-min`} name="min" inputMode="decimal" placeholder="0" defaultValue={active?.min ?? ""} autoComplete="off" />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${filtersId}-max`}>At most (PHP)</FieldLabel>
              <Input id={`${filtersId}-max`} name="max" inputMode="decimal" placeholder="Any" defaultValue={active?.max ?? ""} autoComplete="off" />
            </Field>
            <div className="col-span-2 flex items-end gap-2 sm:col-span-1">
              <Button type="submit" size="sm">Apply</Button>
              {search && (
                <Button asChild variant="ghost" size="sm">
                  <Link href={filters.hrefWith(NO_SEARCH)}>Clear</Link>
                </Button>
              )}
            </div>
          </FieldGroup>
        )}
      </Form>
      {/* Phones: the type switch under the field (beside the title from sm), equal segments across the width. */}
      <span className="contents sm:hidden">{kindSwitchFull}</span>
      {(search || category) && (
        // Phones: what's on show in plain type (the search's words and count first, then the way back), and the
        // chosen category as a chip that clears it, like the filters on History and Bank activity.
        <div className="flex flex-wrap items-center gap-2 max-sm:gap-x-3 max-sm:gap-y-1">
          {search && (
            <Button asChild variant="outline" size="xs" touch className="max-sm:hidden">
              <Link href={filters.hrefWith(NO_SEARCH)} aria-label={`Back to ${monthLabel(month)}; clear the search`}>
                <ArrowLeft /> Back to {monthLabel(month, "short")}
              </Link>
            </Button>
          )}
          {category && (
            <>
              <Button size="xs" touch onClick={() => filters.set({ category: null })} aria-label={`Show all categories, not only ${category.name}`} className="max-sm:hidden">
                <Swatch color={category.color} size="sm" />
                {category.name}
                <X />
              </Button>
              <Button variant="chip" size="sm" onClick={() => filters.set({ category: null })} aria-label={`Show all categories, not only ${category.name}`} className="sm:hidden">
                <Swatch color={category.color} size="sm" />
                {category.name}
                <X aria-hidden />
              </Button>
            </>
          )}
          {search && (
            // Phones: the count and what was searched for, in words, then the totals on a quieter line.
            <p className="flex basis-full flex-col text-sm sm:hidden">
              <span className="font-semibold">
                {words ? (
                  <>
                    {visible.length} {visible.length === 1 ? "result" : "results"} for <FilterSummary filters={search.filters} dates={search.dates} />
                  </>
                ) : (
                  <>
                    {visible.length} {visible.length === 1 ? "entry" : "entries"} · <FilterSummary filters={search.filters} dates={search.dates} />
                  </>
                )}
              </span>
              <span className="text-muted-foreground">
                {search.more != null && `Newest ${search.shown} · `}Out <Money value={sum("expense")} /> · in <Money value={sum("income")} />
              </span>
            </p>
          )}
          <p className={cn("font-mono text-xs text-muted-foreground max-sm:font-sans max-sm:text-sm", search && "max-sm:hidden")}>
            {search ? (
              <>
                <FilterSummary filters={search.filters} dates={search.dates} /> · {visible.length} {visible.length === 1 ? "result" : "results"}
                {search.more != null && ` · newest ${search.shown}`} · out <Money value={sum("expense")} /> · in <Money value={sum("income")} />
              </>
            ) : category?.kind === "expense" ? (
              <CategorySummary spent={totals.byCategory[category.id] ?? (coverageNote ? null : 0)} of={totals.expense} budget={category.monthlyBudget} share="spending" />
            ) : category ? (
              <CategorySummary spent={totals.byCategory[category.id] ?? (coverageNote ? null : 0)} of={totals.income} budget={null} share="income" />
            ) : null}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <Panel
      fill
      // Below lg no card: the preview is an open section, and a search (or the month's whole list) a feed on the page.
      flat
      id="activity"
      focusableHeading
      className={className}
      title={
        // Phones: on the search screen the app bar names it ("Search", "Activity"), so the heading is for screen readers.
        <span className={cn(search && "max-sm:sr-only")}>
          {words ? "Search · all months" : "Activity"} <span className="font-mono text-xs text-muted-foreground max-sm:hidden">· {visible.length}</span>
        </span>
      }
      action={
        <>
          <span className="contents max-sm:hidden">{kindSwitch}</span>
          {!search && (
            // Phones: search is a button that opens the field focused; tapped again ("Close") it closes it.
            <Button variant="ghost" size="sm" className="-mr-2.5 sm:hidden" aria-label={searchOpen ? "Close search" : "Search entries"} aria-expanded={searchOpen} onClick={() => (searchOpen ? setOpenOn(null) : openSearch())}>
              {searchOpen ? <X /> : <Search />}
              {searchOpen ? "Close" : "Search"}
            </Button>
          )}
        </>
      }
      toolbar={toolbar}
    >
      {visible.length === 0 ? (
        <EmptyState
          size="sm"
          title={search || entries.length > 0 ? "No matching entries" : `No records for ${monthLabel(month)}${category ? ` · ${category.name}` : ""}`}
          action={!search && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {entries.length > 0 ? (
                <Button variant="outline" size="sm" touch onClick={() => filters.set({ kind: null, category: null })}>Clear filters</Button>
              ) : (
                <>
                  {coverageNote && month <= current && <Button asChild size="sm" touch><Link href="/admin/connections">Import statements <ArrowRight /></Link></Button>}
                  {lastRecordedMonth && <Button asChild variant="outline" size="sm" touch><Link href={filters.monthHref(lastRecordedMonth)}>View {monthLabel(lastRecordedMonth, "short")}</Link></Button>}
                </>
              )}
            </div>
          )}
        >
          {search ? (
            "Try another word — search covers descriptions, notes, accounts and categories."
          ) : (
            entries.length > 0 ? "Try another type or category filter." : month > current ? "This is a future month. No activity has been recorded yet." : coverageNote ? "Import your bank statements to fill in this month. Missing records are not zero totals." : month === current ? "Transactions show up here once they're recorded." : "No entries were recorded for this month."
          )}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {days.map(([day, list], index) => {
            const label = dayHeading(day, today);
            return (
              <section key={day} aria-label={label} className={cn(folded && index >= phoneDays && "max-sm:hidden")}>
                {/*
                  Sticks while its day scrolls by; the background spans the panel's padding so rows don't show beside it.
                  Below lg, search results stick under the app bar, on the page's colour.
                */}
                <DayHeader sticky={search != null} day={day} today={today} count={list.length} total={<FlowAmount value={list.reduce((a, e) => a + signedAmount(e), 0)} />} className="z-20 -mx-4 bg-card px-4 pt-1 max-lg:bg-background xl:sticky xl:top-0" />
                <ItemGroup>
                  {list.map((e) => {
                    const shown = entryTitle(e);
                    return (
                      <EditableRow
                        key={e.id}
                        size="xs"
                        name={shown.title}
                        editTitle={e.kind === "expense" ? "Edit expense" : "Edit income"}
                        // The sheet's Description field has the bank's own wording; the cleaned name says which entry this is.
                        editDescription={shown.title !== e.description ? shown.title : undefined}
                        editForm={
                          <CashFlowForm
                            kind={e.kind}
                            categories={formCategories[e.kind]}
                            accounts={accounts}
                            defaults={{ occurredOn: e.occurredOn }}
                            entry={{
                              id: e.id,
                              occurredOn: e.occurredOn,
                              amount: e.amount,
                              currency: e.currency,
                              categoryId: e.categoryId,
                              description: e.description,
                              account: e.account,
                              notes: e.notes,
                              amountPhp: e.amountPhp,
                            }}
                          />
                        }
                        onDelete={deleteCashFlow.bind(null, e.id)}
                        onRestore={restoreCashFlow}
                        extra={
                          <CategoryPicker
                            entryId={e.id}
                            description={shown.title}
                            current={{ id: e.categoryId, name: e.categoryName, color: e.categoryColor }}
                            options={formCategories[e.kind]}
                          />
                        }
                        media={
                          <ItemMedia>
                            <Swatch color={e.categoryColor} />
                          </ItemMedia>
                        }
                        aside={
                          // Every list leads with pesos (as recorded, so the column adds up to the day's total), the
                          // original currency under them.
                          <span className="flex flex-col items-end font-mono text-sm max-sm:hidden max-lg:type-amount">
                            <FlowAmount value={signedAmount(e)} />
                            {e.currency !== "PHP" && (
                              <span className="text-xs text-muted-foreground max-lg:type-meta">
                                <Original entry={e} />
                              </span>
                            )}
                          </span>
                        }
                      >
                        {/* Phones: two lines, the amount on the title's line at the row's right edge, where the day totals end. */}
                        <ItemContent>
                          <span className="contents max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3">
                            <ItemTitle>
                              <span className="max-sm:line-clamp-2" title={shown.title !== e.description ? e.description : undefined}>
                                {shown.title}
                              </span>
                              <span className="contents max-sm:hidden">
                                {e.recurringId && <Repeat aria-label="Recurring" className="size-3 text-muted-foreground" />}
                                <FiledBy notes={e.notes} />
                              </span>
                            </ItemTitle>
                            <span className="shrink-0 font-mono text-sm sm:hidden max-lg:type-amount">
                              <FlowAmount value={signedAmount(e)} />
                            </span>
                          </span>
                          <span className="contents max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3">
                            <Details entry={e} type={shown.type} withDate={search != null} />
                            {e.currency !== "PHP" && (
                              <span className="shrink-0 text-muted-foreground type-meta sm:hidden">
                                <Original entry={e} />
                              </span>
                            )}
                          </span>
                        </ItemContent>
                      </EditableRow>
                    );
                  })}
                </ItemGroup>
              </section>
            );
          })}
          {!search && !category && (
            // Phones: the preview ends on a row to the month's whole list (with the search, filters and download); a
            // chosen category's list already shows whole.
            <RowLink href={allHref} divider end={visible.length} className="-mt-2 sm:hidden">
              All activity
            </RowLink>
          )}
          {search?.more != null && (
            <Button asChild variant="outline" size="sm" className="self-center">
              <Link href={filters.hrefWith({ page: search.more })} scroll={false}>
                Show older results
              </Link>
            </Button>
          )}
          {/* Below lg the download leaves the search row (it's rarely needed on a phone) for the end of the list; a phone's
              preview ends on "All activity", and the download waits at the end of that whole list. */}
          <span className={cn("contents", !search && "max-sm:hidden")}>
            <Button asChild variant="link" size="sm" className="self-start lg:hidden">
              <a href={download.href} download>
                <Download /> {download.label}
              </a>
            </Button>
          </span>
        </div>
      )}
    </Panel>
  );
}

/** What was recorded in another currency, signed, for the small line under the pesos. */
function Original({ entry: e }: { entry: ActivityEntry }) {
  return <Money value={e.kind === "expense" ? -e.amount : e.amount} currency={e.currency} signed />;
}

/** An account that is one of the connected providers ("GOTYME", "IBKR"): the importer's, not typed by hand. */
const providerAccount = (account: string | null) => Boolean(account && (PROVIDERS as readonly string[]).includes(account.trim().toLowerCase()));

/**
 * The row's name: an imported entry's descriptor cleaned (displayTitle: the same name Bank activity and History give
 * it), with how it was paid for the meta line; what the person typed stays as they typed it.
 */
function entryTitle(e: ActivityEntry): DisplayTitle {
  return filingNote(e.notes) || providerAccount(e.account) ? displayTitle(e.description, e.account) : { title: e.description, type: null };
}

/**
 * How it was paid, account and the person's own note on one line (the date too in search results). The category has
 * its own picker on wide screens, so it only joins the line on phones ("type · category · account", as in every
 * list). A row carries a mark only when it needs you (AI wasn't sure: "Needs review"); how the rest were filed is in
 * the entry's sheet. The day's header already says the date on phones.
 */
function Details({ entry: e, type, withDate }: { entry: ActivityEntry; type: string | null; withDate: boolean }) {
  const filed = filingNote(e.notes);
  const note = filed ? null : e.notes;
  const account = accountName(e.account);
  const said = filed?.by === "ai" ? filingReason(filed.reason) : null;
  const review = said != null && needsCheck("ai", said.confidence);
  const parts = [withDate ? dayLabel(e.occurredOn) : null, type, account, note].filter(Boolean).join(" · ");
  return (
    <>
      {/* Phones: the parts wrap whole (no "·" at a line's end) rather than being cut off. */}
      <ItemDescription clamp="none" className="sm:hidden">
        <MetaList
          items={[
            review && <ReviewFlag reason={said?.reason} />,
            e.recurringId && (
              <span className="inline-flex items-baseline gap-1">
                <Repeat aria-hidden className="size-3.5 shrink-0 self-center" />
                Recurring
              </span>
            ),
            type,
            e.categoryName,
            account,
            note,
          ]}
        />
      </ItemDescription>
      <ItemDescription clamp={1} title={[e.categoryName, parts].filter(Boolean).join(" · ")} className="max-sm:hidden">
        {parts}
      </ItemDescription>
    </>
  );
}

/** Wide screens: how the importer filed it, as an icon after the title (the reason shows on hover). */
function FiledBy({ notes }: { notes: string | null }) {
  const filed = filingNote(notes);
  if (!filed || filed.by === "import") return null;
  const label = filed.by === "ai" ? `Filed by AI: ${filed.reason}` : `Taught: ${filed.reason}`;
  const Icon = filed.by === "ai" ? Sparkles : GraduationCap;
  return (
    <span title={label} className="inline-flex text-muted-foreground">
      <Icon aria-label={label} className="size-3" />
    </span>
  );
}

/** What the search is for, in words: “grab” · Jan 1 – Mar 31, 2026 · ₱1,000 to ₱5,000 · GoTyme. */
function FilterSummary({ filters: f, dates }: { filters: EntryFilters; dates: string | null }) {
  const parts: React.ReactNode[] = [];
  if (f.q) parts.push(<>“{f.q}”</>);
  if (dates) parts.push(dates);
  if (f.min != null && f.max != null) parts.push(<><Money value={f.min} /> to <Money value={f.max} /></>);
  else if (f.min != null) parts.push(<>at least <Money value={f.min} /></>);
  else if (f.max != null) parts.push(<>at most <Money value={f.max} /></>);
  if (f.account) parts.push(f.account);
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {part}
        </span>
      ))}
    </>
  );
}

/** "₱8,200 · 23% of spending · 82% of budget" for the selected category's month. */
function CategorySummary({ spent, of, budget, share }: { spent: number | null; of: number | null; budget: number | null; share: string }) {
  if (spent == null) return <>No recorded data for this category.</>;
  return (
    <>
      <Money value={spent} /> · <Pct value={of != null && of > 0 ? spent / of : null} /> of {share}
      {budget != null && budget > 0 && (
        <>
          {" · "}
          <Pct value={spent / budget} /> of <Money value={budget} /> budget
        </>
      )}
    </>
  );
}
