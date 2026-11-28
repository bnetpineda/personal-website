"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Rows that rarely matter, folded under one 48px row ("13 more · nothing recorded in Nov", "Archived · 3 · not in
 * net worth"). Closed, they're hidden outright (not just collapsed), so they take no space and no taps; their sheets
 * stay mounted. The label is the row's words (pass muted text for things that no longer count).
 */
export function Fold({ label, children }: { label: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-t border-border/15">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="group/fold flex min-h-12 w-full items-center justify-between gap-2 rounded-md text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {label}
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/fold:rotate-180" />
      </button>
      <div id={id} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
