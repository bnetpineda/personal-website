import Link from "next/link";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface FilterLink {
  key: string;
  label: ReactNode;
  href: string;
  active: boolean;
}

/**
 * Filters that need new data from the server (History's account and type, Holdings' asset class): chips
 * that narrow a list. One look everywhere (`Button variant="chip"`): from lg the active filter is lime and
 * the rest outlined; below lg pills with a thin ink outline in one row that scrolls sideways (never
 * wrapping, the page's 16px gutter kept at both ends), the active one lime with a check. The active link
 * says so to screen readers with aria-current. More than about six options: one "Filters" chip opening a
 * bottom sheet instead, with the active ones shown as removable chips. Switching between views of the same
 * data is not a filter: use `SegmentedLinks`.
 */
export function FilterLinks({ label, links, children }: { label: string; links: FilterLink[]; children?: ReactNode }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 max-lg:-mx-4 max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:px-4 max-lg:scrollbar-none">
      {links.map((link) => (
        <Button key={link.key} asChild size="sm" variant="chip">
          <Link href={link.href} aria-current={link.active ? "true" : undefined}>
            {link.active && (
              <span data-slot="chip-check" className="flex lg:hidden">
                <Check aria-hidden />
              </span>
            )}
            {link.label}
          </Link>
        </Button>
      ))}
      {children}
    </nav>
  );
}

/**
 * A view switch made of links (views that need new data from the server: Earnings' All time / By month,
 * Tax's year): the link version of a segmented `ToggleGroup`, and the same look on phones: joined
 * segments in one ink outline, the chosen one lime with ink text and a leading check (Material's
 * segmented button). From lg the options keep the desktop's chip look, so swapping `FilterLinks` for this
 * changes phones only. On phones the segments are equal widths (the widest label's; `fill`: the row's full width
 * shared), and each keeps room for the check, so moving the choice never moves a divider.
 */
export function SegmentedLinks({ label, links, fill = false }: { label: string; links: FilterLink[]; fill?: boolean }) {
  return (
    <nav aria-label={label} className={cn("flex flex-wrap items-center gap-2 max-lg:grid max-lg:auto-cols-fr max-lg:grid-flow-col max-lg:gap-0", fill ? "max-lg:w-full" : "max-lg:w-fit")}>
      {links.map((link) => (
        <Button key={link.key} asChild size="sm" variant="segment">
          <Link href={link.href} aria-current={link.active ? "page" : undefined}>
            {link.active && (
              <span className="flex lg:hidden">
                <Check aria-hidden />
              </span>
            )}
            {link.label}
          </Link>
        </Button>
      ))}
    </nav>
  );
}
