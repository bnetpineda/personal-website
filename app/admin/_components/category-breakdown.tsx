"use client";

import { useState, type ReactElement, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ChevronUp, SlidersHorizontal, Tags } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { RowButton, RowLink } from "@/components/ui/row-link";
import { Swatch } from "@/components/ui/swatch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CashFlowKind } from "@/lib/finance/constants";
import type { TeachGroup } from "@/lib/finance/imports/teach";
import type { FormCategory } from "./cash-flow-form";
import { useDashboardFilters } from "./dashboard-filters";
import { FormSheet } from "./form";
import { TERMS } from "./labels";
import { dashboardCategoryFilter } from "./nav";
import { foldedRows } from "./overview-format";
import { TeachList } from "./teach-jev";
import { EmptyState, Money, Panel, Pct } from "./ui";

export interface BreakdownItem {
  id: number;
  label: string;
  color: string;
  /** null: no recorded amount while the month's statements are incomplete. */
  value: number | null;
  /** With a budget the bar shows value/budget (amber ≥ 85%, red when over). */
  budget: number | null;
}

/** In a busy month the rest fold behind "N more", so the biggest categories are never the ones scrolled out of view. */
const FOLD_AFTER = 6;
/** Phones show each section's top few; "Show all N categories" brings back the rest. */
const PHONE_FOLD = 3;
/** The AI's catch-all: payees it wasn't sure about wait here until they're sorted. */
const CATCH_ALL = "Other";
/** When the catch-all holds this share of the month's spending, the breakdown says little until payees are sorted. */
const MOSTLY_UNSORTED = 0.5;

/** The filtered category, and one over its budget, stay in view however the list is folded. */
const pinnedBy = (active: number | null) => (row: BreakdownItem) => row.id === active || (row.budget != null && row.value != null && row.value > row.budget);

/**
 * Phones preview a section: its top few with something recorded. A category with nothing recorded (one shown for its
 * budget) waits behind "Show all" with the rest, unless it's pinned.
 */
function phoneFold(rows: readonly BreakdownItem[], pinned: (row: BreakdownItem) => boolean): Set<number> {
  const folded = foldedRows(rows, PHONE_FOLD, pinned);
  // A section with nothing recorded at all still shows its first few, rather than a heading over nothing.
  if (!rows.some((row) => row.value)) return folded;
  rows.forEach((row, i) => {
    if (!row.value && !pinned(row)) folded.add(i);
  });
  return folded;
}

/**
 * The month by category, spending or income. Tapping a category filters Activity to it (tap again
 * to clear); on phones the page scrolls down to the list. Budgets (a sheet) and the Categories page
 * are the card's actions: beside the title from sm; on phones two full-width rows that end the card,
 * where each section also shows its top few with the rest behind one "Show all" button. The buttons
 * that open sheets are made here, on the client.
 */
export function CategoryBreakdown({ expense, income, coverageNote, budgets, sort }: {
  expense: BreakdownItem[];
  income: BreakdownItem[];
  coverageNote?: string;
  /** The Budgets sheet's form. */
  budgets: ReactNode;
  /** Payees AI wasn't sure about (their payments sit in Other) and the categories to sort them into. */
  sort?: { groups: TeachGroup[]; categories: Record<CashFlowKind, FormCategory[]> };
}) {
  const filters = useDashboardFilters();
  const [phoneAll, setPhoneAll] = useState(false);
  const showExpense = filters.kind !== "income" && expense.length > 0;
  const showIncome = filters.kind !== "expense" && income.length > 0;

  const pick = (id: number, keyboard: boolean) => {
    filters.set(dashboardCategoryFilter(filters.category, { id }));
    // On smaller screens, move both the viewport and keyboard focus into the filtered results.
    if (!window.matchMedia("(min-width: 80rem)").matches) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("activity")?.scrollIntoView({ behavior: keyboard || reduced ? "instant" : "smooth" });
      document.getElementById("activity-heading")?.focus({ preventScroll: true });
    }
  };

  const pinned = pinnedBy(filters.category);
  const sections = [...(showExpense ? [expense] : []), ...(showIncome ? [income] : [])];
  const phoneFolded = sections.reduce((n, rows) => n + phoneFold(rows, pinned).size, 0);
  const phoneTotal = sections.reduce((n, rows) => n + rows.length, 0);

  // Most of the month in the catch-all: say so, and offer the sorting right here (phones; the bell has it too).
  const spent = expense.reduce((sum, row) => sum + (row.value ?? 0), 0);
  const catchAll = expense.find((row) => row.label === CATCH_ALL);
  const unsorted = catchAll?.value != null && spent > 0 ? catchAll.value / spent : 0;
  const payees = sort?.groups.length ?? 0;

  const heading = "font-mono text-xs tracking-wider text-muted-foreground uppercase max-lg:type-eyebrow";
  const budgetsSheet = (trigger: ReactElement) => (
    <FormSheet title="Budgets" description="Set defaults for every month, or budgets for just the month on screen. Amounts are in PHP." trigger={trigger}>
      {budgets}
    </FormSheet>
  );

  return (
    // Below lg an open section (no card), lighter than the hero and the month card above it.
    <Panel
      fill
      flat
      id="categories"
      title="By category"
      action={
        // From sm: Budgets and an icon link to the Categories page, beside the title (phones have them under the list).
        <div className="flex items-center gap-2 max-sm:hidden">
          {budgetsSheet(
            <Button variant="ghost" size="sm">
              <SlidersHorizontal /> Budgets
            </Button>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button asChild variant="ghost" size="icon-sm">
                <Link href="/admin/categories" aria-label="Manage categories">
                  <Tags />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Manage categories</TooltipContent>
          </Tooltip>
        </div>
      }
      className="h-full"
    >
      {!showExpense && !showIncome ? (
        <EmptyState size="sm" title={filters.kind === "expense" ? "No spending recorded" : filters.kind === "income" ? "No income recorded" : "No categories recorded"} />
      ) : (
        <div className="flex flex-col gap-1.5 max-sm:gap-4">
          {showExpense && (
            <div className="max-sm:flex max-sm:flex-col max-sm:gap-1">
              <h3 className={heading} title={coverageNote}>Spending</h3>
              <Rows rows={expense} active={filters.category} onPick={pick} phoneAll={phoneAll} />
              {sort && payees > 0 && unsorted >= MOSTLY_UNSORTED && (
                <p className="mt-1 text-sm text-muted-foreground sm:hidden">
                  <Pct value={unsorted} /> of spending is still in {CATCH_ALL}, where AI puts payees it wasn&apos;t sure about.{" "}
                  <FormSheet
                    title="Sort these"
                    description="AI wasn't sure about these payees, so their payments sit in Other. Pick a category once: past and future payments follow."
                    trigger={
                      <Button variant="link" size="inline">
                        Sort {payees} {payees === 1 ? "payee" : "payees"}
                      </Button>
                    }
                  >
                    <TeachList groups={sort.groups} categories={sort.categories} />
                  </FormSheet>
                </p>
              )}
            </div>
          )}
          {showIncome && (
            <div className="max-sm:flex max-sm:flex-col max-sm:gap-1">
              <h3 className={heading} title={coverageNote}>Income</h3>
              <Rows rows={income} active={filters.category} onPick={pick} phoneAll={phoneAll} />
            </div>
          )}
          {phoneFolded > 0 && (
            // A row like the routes under it, its chevron saying it opens here rather than going anywhere.
            <RowButton divider chevron={false} end={phoneAll ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />} aria-expanded={phoneAll} onClick={() => setPhoneAll(!phoneAll)} className="sm:hidden">
              {phoneAll ? "Show fewer" : `Show all ${phoneTotal} categories`}
            </RowButton>
          )}
        </div>
      )}
      {/* Phones: the section ends on its two routes, each a full-width row (decision 3 of .mobile-ux/R4-SPEC.md). */}
      <div className={cn("flex flex-col sm:hidden", phoneFolded === 0 && "mt-2")}>
        {budgetsSheet(
          <RowButton divider icon={<SlidersHorizontal />}>
            Budgets
          </RowButton>
        )}
        <RowLink href="/admin/categories" divider icon={<Tags />}>
          Categories and rules
        </RowLink>
      </div>
    </Panel>
  );
}

/**
 * From sm a row is one line (name, then amount · share or budget ›) with a hairline for budget progress. Phones: the
 * amount on the name's line, then a bar under the name in the category's colour (its share of the section, or of its
 * budget when it has one; none for nothing recorded: a bare track reads as nothing), and a budget, when there is one,
 * said once in words under it, as on Categories; a share is printed at its bar's end (each section's bars are shares of
 * that section alone).
 */
function Rows({ rows, active, onPick, phoneAll }: { rows: BreakdownItem[]; active: number | null; onPick: (id: number, keyboard: boolean) => void; phoneAll: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const total = rows.reduce((sum, r) => sum + (r.value ?? 0), 0);
  const pinned = pinnedBy(active);
  // From sm: past FOLD_AFTER behind "N more" (the over-budget and the filtered category stay). Phones: their own fold.
  const folds = rows.length > FOLD_AFTER + 1;
  const wideFolded = folds && !expanded ? foldedRows(rows, FOLD_AFTER, pinned) : new Set<number>();
  const phoneFolded = phoneAll ? new Set<number>() : phoneFold(rows, pinned);
  return (
    <ul className="flex flex-col">
      {rows.map((row, i) => {
        const budget = row.budget != null && row.budget > 0 ? row.budget : null;
        const ratio = row.value == null ? null : budget ? row.value / budget : total > 0 ? row.value / total : 0;
        const variant = budget && ratio != null ? (ratio > 1 ? "destructive" : ratio >= 0.85 ? "warning" : "default") : "default";
        const share = total > 0 && row.value != null ? row.value / total : 0;
        const pressed = active === row.id;
        return (
          <li key={row.id} className={cn("flex flex-col", wideFolded.has(i) && "sm:hidden", phoneFolded.has(i) && "max-sm:hidden")}>
            <button
              type="button"
              aria-pressed={pressed}
              onClick={(event) => onPick(row.id, event.detail === 0)}
              className={cn(
                "-mx-2 flex flex-col justify-center gap-0.5 rounded-md px-2 py-0.5 text-left outline-none pointer-coarse:min-h-11 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-12 max-sm:gap-1.5 max-sm:py-2",
                pressed && "bg-muted"
              )}
            >
              <span className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <Swatch color={row.color} />
                  <span className="sr-only">Show Activity for </span>
                  <span className={cn("truncate", pressed && "font-bold underline underline-offset-4")}>{row.label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1 font-mono text-xs text-muted-foreground max-sm:hidden">
                  <span>
                  {row.value == null ? <span aria-label="No recorded data">—</span> : <Money value={row.value} />}
                  {budget ? (
                    <>
                      {" / "}
                      <Money value={budget} />
                      {/* The bar's color isn't the only sign: near or over budget is said in words too. */}
                      {ratio != null && ratio > 1 && <span className="text-destructive"> · Over</span>}
                      {ratio != null && ratio >= 0.85 && ratio <= 1 && (
                        <span className="text-warning-text">
                          {" · "}
                          <Pct value={ratio} /> used
                        </span>
                      )}
                    </>
                  ) : total > 0 && row.value != null ? (
                    <>
                      {" · "}
                      <Pct value={row.value / total} />
                    </>
                  ) : null}
                  </span>
                  <ChevronRight aria-hidden className="size-3" />
                </span>
                {/* Phones: the amount at the edge; the share is the bar under the name (and a tap away, on Activity). */}
                <span className="shrink-0 font-mono text-sm sm:hidden max-lg:type-amount">
                  {row.value == null ? <span className="font-sans text-muted-foreground">{TERMS.noData}</span> : <Money value={row.value} />}
                </span>
              </span>
              {/* A bar gives the proportion away, so it hides with the amounts. */}
              {budget && ratio != null && <span className="block group-data-[private=true]/shell:blur-sm max-sm:hidden"><Progress thin aria-hidden value={Math.min(ratio, 1) * 100} variant={variant} /></span>}
              {/*
                Phones: a budgeted category's bar is its budget used (amber near it, red over), in its own colour until then
                (the words under it say how much); any other's is its share of the section, printed at the bar's end, so a
                full income bar is read as all of the income, not compared with a spending bar.
              */}
              {row.value != null && row.value > 0 && (budget || total > 0) && (
                <span className="flex items-center gap-3 pl-5 group-data-[private=true]/shell:blur-sm sm:hidden">
                  {budget && ratio != null ? (
                    <span className="min-w-0 flex-1">
                      <Progress thin aria-hidden value={Math.min(ratio, 1) * 100} variant={variant} indicatorColor={variant === "default" ? row.color : undefined} />
                    </span>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1">
                        <Progress thin aria-hidden value={share * 100} indicatorColor={row.color} />
                      </span>
                      <span className="w-10 shrink-0 text-right text-muted-foreground tabular-nums type-meta">
                        <Pct value={share} />
                      </span>
                    </>
                  )}
                </span>
              )}
              {budget && (
                <span className="pl-5 type-meta text-muted-foreground sm:hidden">
                  {row.value == null ? (
                    <>
                      <Money value={budget} /> budget
                    </>
                  ) : ratio != null && ratio > 1 ? (
                    <span className="text-destructive">
                      Over budget by <Money value={row.value - budget} />
                    </span>
                  ) : (
                    <span className={cn(ratio != null && ratio >= 0.85 && "text-warning-text")}>
                      <Pct value={ratio} /> of <Money value={budget} /> budget
                    </span>
                  )}
                </span>
              )}
            </button>
          </li>
        );
      })}
      {folds && (wideFolded.size > 0 || expanded) && (
        <li className="max-sm:hidden">
          <Button variant="subtle" size="xs" className="-mx-2" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Show fewer" : `${wideFolded.size} more`}
          </Button>
        </li>
      )}
    </ul>
  );
}
