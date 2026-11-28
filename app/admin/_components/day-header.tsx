import type { ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { dayHeading } from "./portfolio-format";
import { Money } from "./ui";

/*
 * What every dated list shares (the Overview's Activity, History, Bank activity), so a list read on one page reads
 * the same on the others. Server-safe.
 *
 *   <ListCard variant="page">                     a long feed: no outer card, the rows on the page itself
 *     <section aria-label={…}>
 *       <DayHeader day={…} today={…} sticky count={rows.length} total={<FlowAmount value={…} />} />
 *       <ItemGroup>{rows}</ItemGroup>              Item size="row": title (≤ 2 lines) + RowAmount on line 1,
 *     </section>                                   then a MetaList: [ReviewFlag] · type · category · account
 *   </ListCard>
 *
 * One rule for amounts in every list and subtotal: pesos lead (at the entry's recorded rate) with the original
 * currency under them; money in is green with "+", money out ink; a line that isn't counted (ignored) is grey and left
 * out of its day's total. On phones the amount is the strongest thing on its row (decision 1 of
 * .mobile-ux/R5-SPEC.md): `RowAmount`, or `type-amount` on an amount laid out by hand, never thin grey mono.
 */

/** A day's total says something only over two or more entries; over one it just repeats that entry's amount. */
export function showsDayTotal(count: number) {
  return count >= 2;
}

/**
 * A day over its rows: the day in words on the left ("Today", "Yesterday", "Tue, Nov 24", the year once it isn't this
 * one), sentence case in the body face, and the day's total on the right edge over a hairline. On phones the total is
 * a step under the rows' amounts (the meta face, 13px regular), so it never reads as one more entry; it keeps the sign
 * rule's colours. Pass `count`, the entries the total adds up (ignored lines left out): on phones the total shows only
 * for two or more (`showsDayTotal`). From lg (the Overview's dense panel) it keeps the desktop's mono capitals over an
 * ink rule, and every total.
 * `sticky` (below lg, in a page-wide feed): it stays under whatever is pinned (the app bar, and on Portfolio its
 * section tabs: `top-sticky`) while its day scrolls by, across the page's full width.
 */
export function DayHeader({ day, today, total, count, as: Heading = "h3", sticky = false, className }: {
  day: string;
  today: string;
  /** The day's net (`<FlowAmount value={…} />`); left out when it can't be added up. */
  total?: ReactNode;
  /** How many entries `total` adds up; below lg, with fewer than two the total is left out (it would repeat the entry). */
  count?: number;
  as?: "h2" | "h3";
  sticky?: boolean;
  /** Placement only (the Overview's panel makes it sticky). */
  className?: string;
}) {
  // Over a single entry the total only repeats it: phones leave it out (the desktop's dense panel keeps its column).
  const single = count != null && !showsDayTotal(count);
  return (
    <Heading
      className={cn(
        "text-sm font-semibold text-muted-foreground lg:font-mono lg:text-xs lg:font-bold lg:tracking-wider lg:uppercase",
        sticky && "max-lg:sticky max-lg:top-sticky max-lg:z-10 max-lg:-mx-4 max-lg:bg-background max-lg:px-4 max-lg:pt-2",
        className
      )}
    >
      <span className="flex items-baseline justify-between gap-3 border-b border-border/15 pb-1.5 lg:border-b-2 lg:border-border">
        <span className="min-w-0">{dayHeading(day, today)}</span>
        {total != null && <span className={cn("shrink-0 max-lg:type-meta lg:font-mono lg:font-bold", single && "max-lg:hidden")}>{total}</span>}
      </span>
    </Heading>
  );
}

/**
 * A list's day sections. `card` (short previews): one card with the standard inset on phones. `page` (a long feed
 * that is the page's main content: History, Bank activity): no outer card, the rows on the page itself, full width.
 */
export function ListCard({ children, variant = "card", className }: { children: ReactNode; variant?: "card" | "page"; className?: string }) {
  if (variant === "page") return <div className={cn("flex flex-col gap-4", className)}>{children}</div>;
  return (
    <Card size="sm" className={className}>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

/**
 * An amount by the one sign rule for lists and subtotals: money in green with "+", money out ink with "−". `muted`:
 * a line that isn't counted (ignored), grey whatever its sign. Lists choose their colours here and nowhere else.
 */
export function FlowAmount({ value, currency = "PHP", whole = false, muted = false }: { value: number; currency?: string; whole?: boolean; muted?: boolean }) {
  return <Money value={value} currency={currency} signed whole={whole} tone={muted ? "muted" : "flow"} />;
}

/**
 * A row's amount, the strongest thing on its row: pesos first (the sign rule's colour), and what was recorded in another
 * currency under it. On phones the pesos are `type-amount` (Work Sans 15px semibold, tabular, in ink: the size of the
 * row's title, and the ₱ the face's own) and the original in the meta face (`type-meta`, 13px, muted); from lg the
 * desktop's mono.
 * `original` is left out for peso entries. A row whose amount isn't counted passes `muted` (or a muted `FlowAmount`).
 */
export function RowAmount({ php, original, muted = false }: {
  php: ReactNode;
  /** The amount in its own currency, already formatted (`<Money … signed />`), when it isn't pesos. */
  original?: ReactNode;
  /** A line that is stale or not counted: the whole amount steps back to muted. */
  muted?: boolean;
}) {
  return (
    <span className={cn("flex shrink-0 flex-col items-end font-mono text-sm max-lg:type-amount", muted && "text-muted-foreground")}>
      <span>{php}</span>
      {original != null && <span className="text-muted-foreground type-meta">{original}</span>}
    </span>
  );
}

/**
 * The one mark a row carries about how it was filed, and only when it needs you: AI filed it and wasn't sure. A word
 * with its own shape (not the AI sparkle), in amber, as the first part of the row's MetaList. How everything else was
 * filed is in the entry's sheet, not on the row.
 */
export function ReviewFlag({ reason }: { reason?: string | null }) {
  return (
    <span title={reason ? `AI wasn't sure: ${reason}` : "AI wasn't sure"} className="inline-flex items-baseline gap-1 font-medium text-warning-text">
      <CircleHelp aria-hidden className="size-3.5 shrink-0 self-center" />
      Needs review
    </span>
  );
}
