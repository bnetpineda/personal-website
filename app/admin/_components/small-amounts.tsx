"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * The "small amounts" fold under a phone list (Holdings, Earnings, History: one threshold, portfolio-format.ts): a
 * native <details> whose rows mount only once it's open, so a closed fold lays nothing out below its summary (nothing to
 * hide under the bottom bar, nothing for a screen reader to stumble on). A hairline above it, like every fold; the
 * chevron sits by the words, so the total stays on the rows' right edge, in their amount column.
 */
export function SmallAmounts({ summary, total, children }: { summary: ReactNode; total: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group/small border-t border-border/15" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="-mx-2 flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-md px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="min-w-0">{summary}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/small:rotate-180" />
        </span>
        <span className="shrink-0 font-mono max-lg:type-amount">{total}</span>
      </summary>
      {open && children}
    </details>
  );
}
