"use client";

import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { addMonths, monthLabel } from "@/lib/finance/dates";
import { LinkIcon } from "./link-icon";
import { nextMonthWithin } from "./nav";

/** Years of months the sheet offers, newest first (as the desktop's month picker). */
const YEARS = 3;

/**
 * Phones: the month Earnings is showing, as a button that opens the months in a bottom sheet, the way the Overview's
 * month does: the previous and next month first, a way back to this month after browsing old ones, then every month by
 * year. Every choice closes the sheet. A month's link is `base` followed by the month ("/admin/earnings?month=").
 * Made on the client, trigger included (a trigger made on the server can arrive late and break the sheet).
 */
export function EarningsMonth({ month, current, base }: { month: string; current: string; base: string }) {
  const href = (m: string) => `${base}${m}`;
  const previous = addMonths(month, -1);
  const next = nextMonthWithin(month, current);
  const thisYear = Number(current.slice(0, 4));
  const years = Array.from({ length: YEARS }, (_, i) => thisYear - i).map((year) => ({
    year,
    months: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((m) => m <= current),
  }));
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" aria-label={`Choose month: ${monthLabel(month)}`}>
          {monthLabel(month)}
          <ChevronDown aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="auto" aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>Choose a month</SheetTitle>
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
                  // Nothing is earned in the future, so stepping stops at this month.
                  <Button variant="outline" disabled className="flex-1" aria-label="Next month (this is the latest month)">
                    Next
                    <ChevronRight />
                  </Button>
                )}
              </div>
              {month !== current && (
                <SheetClose asChild>
                  <Button asChild variant="link" className="self-start">
                    <Link href={href(current)}>Back to {monthLabel(current)}</Link>
                  </Button>
                </SheetClose>
              )}
            </div>
            {years.map(({ year, months }) => (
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
                            className={cn(
                              "flex h-12 items-center justify-center rounded-md border-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted",
                              chosen ? "border-border bg-primary font-bold text-primary-foreground" : "border-transparent font-semibold text-foreground"
                            )}
                          >
                            {monthLabel(m, "short").split(" ")[0]}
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
