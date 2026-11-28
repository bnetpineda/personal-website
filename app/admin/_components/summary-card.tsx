import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoNote } from "./ui";

/* Server-safe (no hooks). */

export interface SummaryRow {
  label: ReactNode;
  value: ReactNode;
  /** One muted line under the label (where a figure comes from). */
  hint?: ReactNode;
  /** Built on incomplete records, or a state in words ("None yet"): the figure is muted. */
  muted?: boolean;
  /** The row the others add up to: a little heavier. */
  total?: boolean;
}

/**
 * A few related figures in one card, the way the Overview's phone month card shows them: label on the
 * left (a muted line of context under it), the figure on the right in the display face, rows split by
 * hairlines. The header is every card's: the title in the one title style, `description` directly under
 * it, and the small print behind an ⓘ on the title's line (a 44px target, a bottom sheet on phones), not
 * under the numbers.
 */
export function SummaryCard({ title, description, rows, detail, note }: { title: string; description?: ReactNode; rows: SummaryRow[]; detail?: ReactNode; note?: ReactNode }) {
  return (
    <Card size="sm" role="group" aria-label={title}>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {description != null && <CardDescription>{description}</CardDescription>}
        {detail != null && (
          <CardAction>
            <InfoNote variant="icon" label={`About ${title.toLowerCase()}`} title={title} align="end">
              {detail}
            </InfoNote>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col divide-y divide-border/25">
          {rows.map((row, i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-2">
              <dt className="min-w-0">
                <span className={cn("block text-sm", row.total ? "font-semibold" : "font-medium")}>{row.label}</span>
                {row.hint != null && <span className="block text-sm text-muted-foreground">{row.hint}</span>}
              </dt>
              <dd className={cn("shrink-0 text-right font-display text-lg tabular-nums", row.muted && "text-muted-foreground")}>{row.value}</dd>
            </div>
          ))}
        </dl>
        {note != null && <p className="mt-2 text-sm text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

/** A state in words where a figure would be ("None yet"): body type, not the display face, so it never reads as a number. */
export function FigureState({ children }: { children: ReactNode }) {
  return <span className="font-sans text-base font-medium normal-case">{children}</span>;
}

/**
 * A figure nobody has yet (nothing scheduled, nothing seen): the one empty-figure look (ui.tsx `NoFigure`, a muted dash
 * named for screen readers); the row's line of context says why.
 */
export { NoFigure } from "./ui";

/**
 * A page's titled list card (Categories' spending, Recurring's income, Tax's returns). On phones its header is the one
 * every card has: the title, `description` directly under it, the action on the title's row (its extra height goes to
 * the description's row, so the two stay together), then the card's fixed gap before the content. From lg it is
 * exactly a `Panel` (title and action on one row); the description is a phone line, since the desktop says it
 * elsewhere (the title, a table's headings).
 */
export function SectionCard({ id, title, description, action, children }: {
  /** Also names the region (`${id}-heading`). */
  id: string;
  title: ReactNode;
  /** Phones: one muted line under the title (what the figures are, the month they cover). */
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  const heading = (
    <CardTitle>
      <h2 id={headingId}>{title}</h2>
    </CardTitle>
  );
  return (
    <Card id={id} role="region" aria-labelledby={headingId} className="min-w-0">
      {description != null ? (
        <CardHeader className="lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-3">
          {heading}
          <CardDescription className="lg:hidden">{description}</CardDescription>
          {action != null && (
            <CardAction className="lg:self-center">
              <div className="flex items-center gap-2">{action}</div>
            </CardAction>
          )}
        </CardHeader>
      ) : (
        // Nothing under the title: it sits centred beside its action, as in a Panel, at every width.
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          {heading}
          {action != null && <div className="flex items-center gap-2">{action}</div>}
        </CardHeader>
      )}
      <CardContent>{children}</CardContent>
    </Card>
  );
}
