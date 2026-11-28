"use client";

import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoPopover } from "@/components/ui/info-popover";
import { RowButton } from "@/components/ui/row-link";

/** A headline figure: its label (the eyebrow over it), the figure, one meta line under it, the small print behind an ⓘ. */
export interface PhoneFigure {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  detail?: ReactNode;
}

/**
 * The ⓘ beside a figure's label: a 20px glyph with a 44px target, pulled in so it sits on the label's line and the
 * card's text edge; its small print opens in a bottom sheet on phones. Made here, on the client: a trigger made on the
 * server can still be streaming in when the sheet renders, and the sheet then can't take hold of it.
 */
function FigureInfo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <InfoPopover
      title={label}
      align="end"
      trigger={
        <Button variant="ghost" size="info" aria-label={`About ${label.toLowerCase()}`} className="-mt-3.5 -mr-3 -mb-2">
          <Info />
        </Button>
      }
    >
      {children}
    </InfoPopover>
  );
}

/**
 * Phones and tablets: a page's "ⓘ How this works" (Earnings, Tax, Bank activity). `row`: the one page-level help
 * pattern on phones, a full-width row (ⓘ, the title, a muted `description`, a chevron) that ends the page, like
 * History's tools, where it costs no row at the top and never wraps under a switch; otherwise a text button at the
 * right end of a row. Made on the client, trigger included, like `FigureInfo`.
 */
export function HowItWorks({ title, row = false, description, children }: { title: string; row?: boolean; description?: ReactNode; children: ReactNode }) {
  return (
    <InfoPopover
      title={title}
      align="end"
      trigger={
        row ? (
          <RowButton divider icon={<Info />} description={description}>
            {title}
          </RowButton>
        ) : (
          <Button variant="ghost" size="sm" className="-mr-2.5">
            <Info /> How this works
          </Button>
        )
      }
    >
      {children}
    </InfoPopover>
  );
}

/**
 * Phones and tablets: a Portfolio view's headline, the way the Overview opens. The figure that answers the view is the
 * page's one lime hero (with the hard shadow); what qualifies it sits in one plain card under it, smaller, so it
 * supports the hero instead of competing with it. Every figure is written the same way: say so with the props
 * (`<Money whole>` or `estimate`). From lg the page shows its row of tiles.
 *  - `figure`: one figure (Holdings' profit / loss since bought), its eyebrow with the card's one ⓘ at the top right,
 *    one meta line under it, and `footer`: a second, lesser figure demoted to a quiet line under a hairline, with the
 *    period it covers named (decision 10 of .mobile-ux/R5-SPEC.md: one headline, never two figures of equal weight
 *    that seem to disagree).
 *  - `pair`: two figures side by side that break the hero down (Earnings' earned and paid); the hero's ⓘ explains
 *    them, so the pair carries none of its own (an ⓘ only top right of a card, decision 6).
 */
export function PhoneHeadline({ name, hero, figure, pair }: {
  name: string;
  hero: PhoneFigure;
  figure?: PhoneFigure & { footer?: ReactNode };
  pair?: [Omit<PhoneFigure, "detail">, Omit<PhoneFigure, "detail">];
}) {
  return (
    <section aria-label={name} className="mb-4 flex flex-col gap-4 lg:hidden">
      <Card variant="primary" className="gap-2 py-4">
        <CardHeader className="gap-2 px-4">
          <CardDescription variant="eyebrow">{hero.label}</CardDescription>
          {hero.detail != null && (
            <CardAction>
              <FigureInfo label={hero.label}>{hero.detail}</FigureInfo>
            </CardAction>
          )}
          <CardTitle className="text-4xl tabular-nums">{hero.value}</CardTitle>
        </CardHeader>
        {hero.hint != null && (
          <CardContent className="px-4">
            <p className="type-meta">{hero.hint}</p>
          </CardContent>
        )}
      </Card>
      {figure && (
        <Card className="gap-2 py-4">
          <CardHeader className="gap-2 px-4">
            <CardDescription variant="eyebrow">{figure.label}</CardDescription>
            {figure.detail != null && (
              <CardAction>
                <FigureInfo label={figure.label}>{figure.detail}</FigureInfo>
              </CardAction>
            )}
            <CardTitle className="text-2xl tabular-nums">{figure.value}</CardTitle>
          </CardHeader>
          {(figure.hint != null || figure.footer != null) && (
            <CardContent className="flex flex-col gap-3 px-4">
              {figure.hint != null && <p className="text-muted-foreground type-meta">{figure.hint}</p>}
              {figure.footer != null && <div className="border-t border-border/15 pt-3">{figure.footer}</div>}
            </CardContent>
          )}
        </Card>
      )}
      {pair && (
        <Card className="py-4">
          <CardContent className="px-4">
            <div className="grid grid-cols-2 divide-x divide-border/15">
              {pair.map((item, i) => (
                <div key={item.label} className={cn("flex min-w-0 flex-col gap-1", i === 0 ? "pr-3" : "pl-3")}>
                  <p className="text-muted-foreground type-eyebrow">{item.label}</p>
                  <p className="font-display text-xl tabular-nums">{item.value}</p>
                  {item.hint != null && <p className="text-muted-foreground type-meta">{item.hint}</p>}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
