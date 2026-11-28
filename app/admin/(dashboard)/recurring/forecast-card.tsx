import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { EmptyState } from "../../_components/ui";

/* The cash forecast card's parts (Recurring). Server-safe, pure: the page works the figures out and passes them in. */

/** How many months the spending average needs before the forecast can take spending off (as `averageMonthlySpending`). */
export const FULL_MONTHS_NEEDED = 2;

/**
 * Months the spending average can use: every bank's statement in, and some spending recorded (the same months
 * `averageMonthlySpending` counts, so the card's "one so far" agrees with it).
 */
export function fullMonths(months: readonly { expense: number | null; incomplete?: boolean }[]): number {
  return months.filter((m) => m.expense != null && m.expense > 0 && !m.incomplete).length;
}

/**
 * A projection written as precisely as it is known: three significant figures (₱123,456 → ₱123,000; ₱4,321 →
 * ₱4,320), so a range of guesses doesn't read as a figure to the last peso.
 */
export function roughly(value: number, digits = 3): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const step = 10 ** Math.max(magnitude - digits + 1, 0);
  return Math.round(value / step) * step;
}

/**
 * What the card is for, on phones: where cash is heading, the largest figure on the card (display face), with what it
 * covers above it and its likely range under it (decision 15 of .mobile-ux/R4-SPEC.md: the answer leads, today's cash
 * is context).
 */
export function ForecastAnswer({ label, range, children }: { label: ReactNode; range: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 pb-3">
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="font-display text-3xl tabular-nums">{children}</dd>
      <dd className="text-sm text-muted-foreground">{range}</dd>
    </div>
  );
}

/**
 * One line of the forecast's phone summary, like the month card's: what it is on the left (a muted line of context
 * under it), the figure on the right. `figure`: the card's one key figure, in the display face (cash today, while
 * there's no forecast); `quiet`: a figure that sets the answer in context, in the list's mono.
 */
export function ForecastRow({ label, hint, emphasis = "figure", children }: {
  label: string;
  hint?: ReactNode;
  emphasis?: "figure" | "quiet";
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <dt className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint != null && <span className="block text-sm text-muted-foreground">{hint}</span>}
      </dt>
      <dd className={cn("shrink-0 text-right tabular-nums", emphasis === "figure" ? "font-display text-lg" : "font-mono text-base max-lg:type-amount")}>{children}</dd>
    </div>
  );
}

/** How far along that is: "none so far", "one so far". */
function progress(full: number): string {
  return `${full === 0 ? "none" : full === 1 ? "one" : full} so far`;
}

/** When the forecast shows, and how far along that is, in plain words: the phone row's line under "In 90 days". */
export function pendingReason(full: number): string {
  return `Shown once two full months of statements are in; ${progress(full)}`;
}

/**
 * In place of the chart until spending can be taken off (decision 15 of .mobile-ux/R4-SPEC.md): a line that only adds
 * pay would run high, so it isn't drawn at all. The desktop panel's state; phones say the same as a row with a dash.
 */
export function ForecastPending({ full }: { full: number }) {
  return (
    <EmptyState size="sm" title="Shown once two full months of statements are in">
      It needs them to know your spending: {progress(full)}.
    </EmptyState>
  );
}
