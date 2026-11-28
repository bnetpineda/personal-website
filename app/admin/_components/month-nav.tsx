"use client";

import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { COVERAGE_LABEL, CoverageKey, CoverageMark } from "@/components/ui/coverage-mark";
import { RowLink } from "@/components/ui/row-link";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { addMonths, monthLabel } from "@/lib/finance/dates";
import { useDashboardFilters } from "./dashboard-filters";
import { LinkIcon } from "./link-icon";
import { NO_SEARCH, nextMonthWithin } from "./nav";
import { sheetYears } from "./overview-format";
import { MonthPicker } from "./ui";

/**
 * Choosing a month exits all-time search; the shared type and category filters stay put. `header`: the
 * stepper and popover beside the header's other controls (from lg). `card` (phones): the month card's own header,
 * the month on show as a button opening a bottom sheet of months, with ‹ › to step a month at a time, where the thumb
 * reaches (decision 8 of .mobile-ux/R5-SPEC.md). `bar`: the phone's app bar title (pass it as `AdminHeader`'s `title`):
 * "Overview", the screen and not the month (the hero above the month card is today's, so the screen isn't the
 * month's); during a search it names the search instead, with the one way back to the month.
 */
export function MonthNav({ month, current, recorded, complete, note, searching = false, searchTitle = "Search", layout = "header" }: {
  month: string;
  current: string;
  recorded: string[];
  /** Phones' sheet: the months recorded in full (income and spending, every statement in); the rest get a hollow dot. */
  complete?: string[];
  /** Phones' sheet: why the Overview opened on this month instead of this one (said under the way back to it). */
  note?: string;
  /** A search across all months is on: the bar's title is the search, not a month. */
  searching?: boolean;
  /** What the bar calls a search: "Search" for words, "Activity" for a list filtered by dates, amounts or account. */
  searchTitle?: string;
  layout?: "header" | "bar" | "card";
}) {
  const { monthHref, hrefWith } = useDashboardFilters();
  if (layout === "bar" && searching) return <SearchBar month={month} title={searchTitle} href={hrefWith(NO_SEARCH)} />;
  if (layout === "bar") return <p className="truncate font-display text-xl leading-none uppercase">Overview</p>;
  if (layout === "card") return <MonthCardHeader month={month} current={current} recorded={recorded} complete={complete} note={note} href={monthHref} />;
  return <MonthPicker month={month} current={current} recorded={recorded} href={monthHref} />;
}

/**
 * Phones, while a search is on: the app bar names it ("Search", or "Activity" for the month's whole list), not the
 * month, with a back arrow to the month on show, which ends it: the one way back (the results don't repeat it).
 * Drawn as every sub-page's title is: the arrow, then the title in the display face.
 */
function SearchBar({ month, title, href }: { month: string; title: string; href: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Button asChild variant="bar" size="bar" className="-ml-3">
        <Link href={href} aria-label={`Back to ${monthLabel(month)}`}>
          <ArrowLeft />
        </Link>
      </Button>
      <p className="truncate font-display text-xl leading-none uppercase">{title}</p>
    </div>
  );
}

/**
 * Phones: the month card's header. The month's name is the button that opens the months ("Choose month: September
 * 2026"), in the card title's face; ‹ › step to the month before and after (› stops at this month: nothing is recorded
 * ahead), 44px each at the card's right edge, under the thumb.
 */
function MonthCardHeader({ month, current, recorded, complete, note, href }: { month: string; current: string; recorded: string[]; complete?: string[]; note?: string; href: (month: string) => string }) {
  const previous = addMonths(month, -1);
  const next = nextMonthWithin(month, current);
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      {/* The card's heading: the month, as the button that opens the months. */}
      <h2 className="flex min-w-0">
        <MonthBar month={month} current={current} recorded={recorded} complete={complete} note={note} href={href} look="card" />
      </h2>
      <div className="-my-1 -mr-1 flex shrink-0 items-center gap-1">
        <Button asChild variant="outline" size="icon">
          <Link href={href(previous)} aria-label={`Previous month, ${monthLabel(previous)}`}>
            <LinkIcon>
              <ChevronLeft />
            </LinkIcon>
          </Link>
        </Button>
        {next ? (
          <Button asChild variant="outline" size="icon">
            <Link href={href(next)} aria-label={`Next month, ${monthLabel(next)}`}>
              <LinkIcon>
                <ChevronRight />
              </LinkIcon>
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="icon" disabled aria-label="Next month (this is the latest month)">
            <ChevronRight />
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Phones: the month on show as a button ("SEPTEMBER 2026 ▾", the month card's title, `look="card"`). It opens the
 * months in a bottom sheet: the previous and next month first, a way back to this
 * month after browsing old ones (a row, with why the Overview didn't open on it, when it didn't), then every
 * month by year, each with a 12px mark of how much of it is recorded (`CoverageMark`: a filled disc, a half-filled
 * one, an empty ring for no data; the key is the sheet's subtitle), months without data still tappable, just
 * quieter. Every choice closes the sheet.
 */
function MonthBar({ month, current, recorded, complete, note, href, look = "bar" }: { month: string; current: string; recorded: string[]; complete?: string[]; note?: string; href: (month: string) => string; look?: "bar" | "card" }) {
  const previous = addMonths(month, -1);
  const next = nextMonthWithin(month, current);
  const has = new Set(recorded);
  const full = new Set(complete ?? recorded);
  const coverage = (m: string) => (!has.has(m) ? "none" : full.has(m) ? "full" : "partial");
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={`Choose month: ${monthLabel(month)}`}
          className={cn(
            "-ml-2 flex min-h-11 min-w-0 items-center gap-1 rounded-md px-2 text-left font-display leading-none uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted",
            look === "card" ? "text-lg" : "text-xl"
          )}
        >
          <span className="truncate">{monthLabel(month)}</span>
          <ChevronDown aria-hidden className="size-5 shrink-0" />
        </button>
      </SheetTrigger>
      <SheetContent side="auto">
        <SheetHeader>
          <SheetTitle>Choose a month</SheetTitle>
          <SheetDescription>
            {/* The marks' key: a filled, a half-filled and an empty ring (12px), each with its words. */}
            <CoverageKey />
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex gap-2">
                <SheetClose asChild>
                  <Button asChild variant="outline" className="flex-1">
                    <Link href={href(previous)} aria-label={`Previous month, ${monthLabel(previous)}`}>
                      <LinkIcon>
                        <ChevronLeft />
                      </LinkIcon>
                      {monthLabel(previous, "short")}
                    </Link>
                  </Button>
                </SheetClose>
                {next ? (
                  <SheetClose asChild>
                    <Button asChild variant="outline" className="flex-1">
                      <Link href={href(next)} aria-label={`Next month, ${monthLabel(next)}`}>
                        {monthLabel(next, "short")}
                        <LinkIcon>
                          <ChevronRight />
                        </LinkIcon>
                      </Link>
                    </Button>
                  </SheetClose>
                ) : (
                  // Nothing is recorded in the future, so stepping stops at this month.
                  <Button variant="outline" disabled className="flex-1" aria-label="Next month (this is the latest month)">
                    Next
                    <ChevronRight />
                  </Button>
                )}
              </div>
              {month !== current && (
                <SheetClose asChild>
                  <RowLink href={href(current)} description={note}>
                    Back to {monthLabel(current)}
                  </RowLink>
                </SheetClose>
              )}
            </div>
            {sheetYears(current, recorded).map(({ year, months }) => (
              <section key={year} aria-label={String(year)} className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold text-muted-foreground">{year}</h3>
                <ul className="grid grid-cols-4 gap-1">
                  {months.map((m) => {
                    const chosen = m === month;
                    return (
                      <li key={m}>
                        <SheetClose asChild>
                          <Link
                            href={href(m)}
                            aria-label={monthLabel(m)}
                            aria-current={chosen ? "date" : undefined}
                            aria-description={COVERAGE_LABEL[coverage(m)]}
                            className={cn(
                              "flex h-12 flex-col items-center justify-center gap-1 rounded-md border-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted",
                              chosen ? "border-border bg-primary font-bold text-primary-foreground" : "border-transparent",
                              !chosen && (has.has(m) ? "font-semibold text-foreground" : "text-muted-foreground")
                            )}
                          >
                            {monthLabel(m, "short").split(" ")[0]}
                            <CoverageMark coverage={coverage(m)} />
                          </Link>
                        </SheetClose>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
