import { Children, isValidElement, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Popover, PopoverClose, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { addMonths, monthLabel } from "@/lib/finance/dates";
import { formatMoney, formatPct, typesetSign } from "@/lib/finance/format";
import { TERMS } from "./labels";
import { LinkIcon } from "./link-icon";
import { nextMonthWithin } from "./nav";
import { Masked } from "./privacy";
import { InfoNoteClient } from "./info-note";

/* Admin building blocks composed from components/ui. Server-safe (no hooks). */

const wholeFormats = new Map<string, Intl.NumberFormat>();

/** Whole units, no centavos: how an estimate, a projection or a conversion at today's rate is written. Signs as `typesetSign`. */
export function formatWhole(value: number, currency: string, signed = false) {
  const key = `${currency}|${signed}`;
  let format = wholeFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-PH", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0, signDisplay: signed ? "exceptZero" : "auto" });
    wholeFormats.set(key, format);
  }
  return typesetSign(format.format(value));
}

/**
 * How an amount is coloured: one rule in every list, subtotal and figure (decision 5 of .mobile-ux/R4-SPEC.md), so
 * green and red mean the same thing on every page:
 *  - `"flow"`: money that moves. Money in (+) green, money out ink: list rows, day and month subtotals, totals of
 *    entries, transfers, schedules. Pass the signed value (`signed`), so out reads "− ₱…" in ink.
 *  - `"pl"` (or `tone` alone): a result. A gain green, a loss red: profit / loss and return figures only.
 *  - `"muted"`: a line that isn't counted (an ignored or excluded entry; say so in its meta too, "Ignored"), grey
 *    whatever its sign, and left out of the subtotal above it.
 * With Hide amounts on, green and red go (the colour would give the sign away).
 */
export type MoneyTone = "flow" | "pl" | "muted";

/** The colour classes for `tone` (Money, TokenAmount): see `MoneyTone`. */
export function toneClass(tone: boolean | MoneyTone | undefined, value: number): string | undefined {
  const rule = tone === true ? "pl" : tone || null;
  if (rule === "muted") return "text-muted-foreground";
  if (rule && value > 0) return "text-success group-data-[private=true]/shell:text-foreground";
  if (rule === "pl" && value < 0) return "text-destructive group-data-[private=true]/shell:text-foreground";
  return undefined;
}

/**
 * Money amount; blurs and dots out with Hide amounts. Its colour is `tone` (see `MoneyTone`). One rule for how a
 * figure is written (decision 6 of .mobile-ux/R3-SPEC.md), so the same figure reads the same on every page:
 *  - recorded money (entries, month totals, statement and account balances): the default, with centavos;
 *  - `whole`: whole units, no "≈": the rows of a list whose header already says they are converted or
 *    estimated ("in pesos at today's prices"), and conversions at today's rate or price;
 *  - `estimate`: "≈ ₱1,235", whole units: a headline estimate or projection (the "≈" is said once, there);
 *  - `compact`: "₱1.2K" from lg, where a dense desktop tile needs it; whole units on phones, which never
 *    show compact figures. With `estimate`: "≈ ₱1.2K" on a desktop, "≈ ₱1,235" on a phone.
 * A sign is a true minus or a plus, a thin space before the ₱ ("− ₱1,250.00": `typesetSign`), and the figure never
 * breaks across lines. Its face is the parent's: in a list row that is `RowAmount` / `type-amount` (decision 1 of
 * .mobile-ux/R5-SPEC.md); a figure we don't have is `NoFigure`, never a zero.
 */
export function Money({
  value,
  currency = "PHP",
  signed = false,
  compact = false,
  tone = false,
  estimate = false,
  whole = false,
}: {
  value: number;
  currency?: string;
  signed?: boolean;
  /** Compact (K/M) from lg; whole units below lg. */
  compact?: boolean;
  /** `"flow"`: in green, out ink (lists, subtotals). `"pl"` or `true`: gain green, loss red. `"muted"`: not counted. */
  tone?: boolean | MoneyTone;
  /** A headline estimate or projection: "≈" and no centavos. */
  estimate?: boolean;
  /** Whole units without "≈" (a list that says once that its values are converted or estimated). */
  whole?: boolean;
}) {
  const prefix = estimate ? "≈\u00a0" : "";
  const text = prefix + (estimate || whole || compact ? formatWhole(value, currency, signed) : formatMoney(value, currency, { signed }));
  return (
    <span
      className={cn(
        "whitespace-nowrap tabular-nums transition group-data-[private=true]/shell:blur-sm group-data-[variant=primary]/card:text-primary-foreground lg:group-data-[variant=highlight]/card:text-primary-foreground",
        toneClass(tone, value)
      )}
    >
      {compact ? (
        // Phones never show compact figures; the desktop's dense tiles keep them.
        <>
          <span className="lg:hidden">
            <Masked text={text} />
          </span>
          <span className="max-lg:hidden">
            <Masked text={prefix + formatMoney(value, currency, { signed, compact })} />
          </span>
        </>
      ) : (
        <Masked text={text} />
      )}
    </span>
  );
}

/** A private figure that isn't a money amount (a coin quantity): blurred and dotted out with Hide amounts. */
export function PrivateFigure({ children }: { children: string }) {
  return (
    <span className="tabular-nums transition group-data-[private=true]/shell:blur-sm">
      <Masked text={children} />
    </span>
  );
}

/**
 * A figure we don't have (nothing recorded, nothing scheduled, a cost nobody reported): the one look for an empty
 * value in heroes, tiles, tables and rows alike (decision 6 of .mobile-ux/R5-SPEC.md). A muted dash in the figure's
 * place, on phones in the body face at regular weight whatever face the figure would have (so it never reads as a heavy
 * minus or a redaction bar; the desktop keeps the figure's face), named for screen readers by `label`. Why it's empty
 * goes in the line under it (the row's meta, the tile's hint: "Needs the <bank> statement"), never in the figure's
 * slot; an empty figure is never a zero.
 */
export function NoFigure({ label = TERMS.noData }: { label?: string }) {
  return (
    <span className="text-muted-foreground group-data-[variant=primary]/card:text-primary-foreground/70 max-lg:font-sans max-lg:font-normal max-lg:tracking-normal max-lg:normal-case">
      <span aria-hidden>—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Pct({ value, tone = false, lowerIsBetter = false }: { value: number | null; tone?: boolean; lowerIsBetter?: boolean }) {
  if (value == null) return <NoFigure />;
  const improvement = lowerIsBetter ? -value : value;
  return (
    <span className={cn("whitespace-nowrap tabular-nums group-data-[private=true]/shell:blur-sm group-data-[variant=primary]/card:text-primary-foreground lg:group-data-[variant=highlight]/card:text-primary-foreground", tone && improvement > 0 && "text-success group-data-[private=true]/shell:text-foreground", tone && improvement < 0 && "text-destructive group-data-[private=true]/shell:text-foreground")}>
      <Masked text={formatPct(value, { signed: tone })} />
    </span>
  );
}

export function MissingFxAlert({ currencies }: { currencies: string[] }) {
  if (currencies.length === 0) return null;
  return (
    <Alert variant="warning" className="mb-6 max-lg:mb-4">
      <TriangleAlert />
      <AlertTitle>Missing exchange rates</AlertTitle>
      <AlertDescription>No rate yet for {currencies.join(", ")} — those amounts are left out of the PHP totals.</AlertDescription>
    </Alert>
  );
}

/** Compact quote-asset prices without treating USDT as US dollars. `tone` as on Money (`MoneyTone`). */
export function TokenAmount({ value, currency, signed = false, tone = false }: {
  value: number; currency: string; signed?: boolean; tone?: boolean | MoneyTone;
}) {
  // Like Money: with amounts hidden, gains and losses lose their color too, or the color gives them away.
  return <span className={cn("whitespace-nowrap tabular-nums group-data-[private=true]/shell:blur-sm", toneClass(tone, value))}>
    <Masked text={`${typesetSign(value.toLocaleString("en-US", { signDisplay: signed ? "exceptZero" : "auto", ...(value !== 0 && Math.abs(value) < 1
      ? { minimumSignificantDigits: 2, maximumSignificantDigits: 4 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }))} ${currency}`} />
  </span>;
}

/** Below which width a page action is hidden by its own class (`max-lg:hidden`, `max-sm:hidden`); null: shown everywhere. */
function hiddenBelow(child: ReactNode): "lg" | "sm" | null {
  if (!isValidElement<{ className?: unknown }>(child) || typeof child.props.className !== "string") return null;
  const classes = child.props.className.split(/\s+/);
  return classes.includes("max-lg:hidden") ? "lg" : classes.includes("max-sm:hidden") ? "sm" : null;
}

/**
 * A page's title and its actions. From lg the title is the lime sticker beside them. Below lg the app
 * bar carries the title (in ink, with a back arrow on a page under another; see `pageFrame` in nav.ts),
 * so the heading stays here for screen readers and the page opens on its actions: keep those to one or
 * two, in one row (secondary actions are `outline` buttons named for what they add: "New goal"), and put
 * the rest in the page body or a ⋯ menu. `info` is the page's small print (an `InfoNote`, "How this works"):
 * from lg at the end of this row. Alone on a phone it would spend a whole row on one small link, so a page whose
 * row has nothing else there puts it at the end of its own first row (its disclaimer, its search) and passes it
 * here hidden below that width, like an action: `info={<span className="max-lg:hidden"><InfoNote …/></span>}`.
 *
 * Below lg the row takes room only when something in it shows (16px under it, like every other gap): a page whose
 * actions are all for wider screens (each wrapped in `max-lg:hidden`, or `max-sm:hidden` on a phone) leaves no empty
 * row, so every page's content starts the same 16px under the app bar (decision 2 of .mobile-ux/R4-SPEC.md).
 */
export function PageHeader({ title, info, children }: { title: string; info?: ReactNode; children?: ReactNode }) {
  const items = Children.toArray(children);
  const shown = info != null ? [...items, info] : items;
  const actions = shown.length > 0;
  const onTablet = shown.some((child) => hiddenBelow(child) !== "lg");
  const onPhone = shown.some((child) => hiddenBelow(child) == null);
  const infoHidden = info != null ? hiddenBelow(info) : null;
  return (
    <div
      className={cn(
        "mb-6 flex flex-wrap items-center justify-between gap-4",
        actions && "max-lg:justify-start max-lg:gap-2",
        onTablet ? "max-lg:mb-4" : "max-lg:mb-0",
        onPhone ? "max-sm:mb-4" : "max-sm:mb-0"
      )}
    >
      <h1 className="-rotate-1 rounded-lg border-2 border-border bg-primary px-4 py-2 font-display text-2xl text-primary-foreground uppercase shadow-md max-lg:sr-only sm:text-3xl">
        {title}
      </h1>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 max-lg:w-full">
          {children}
          {info != null && <div className={cn("max-lg:ml-auto", infoHidden === "lg" && "max-lg:hidden", infoHidden === "sm" && "max-sm:hidden")}>{info}</div>}
        </div>
      )}
    </div>
  );
}

/**
 * The small print behind a page or a figure: there when wanted, out of the way when not. A popover from sm;
 * on phones a bottom sheet (`InfoPopover`). `variant="text"`: "ⓘ How this works", a text button whose icon
 * lines up with the text edge on phones. `variant="icon"`: a bare ⓘ beside a figure's label, named by
 * `label` ("About net worth"): on phones a 20px glyph with a 44px target, never a tiny corner glyph.
 */
export function InfoNote({ label = "How this works", title, variant = "text", align = "start", children }: {
  label?: string;
  title: string;
  variant?: "text" | "icon";
  align?: "start" | "center" | "end";
  children: ReactNode;
}) {
  return (
    <InfoNoteClient label={label} title={title} variant={variant} align={align}>
      {children}
    </InfoNoteClient>
  );
}

export interface Stat {
  label: string;
  value: ReactNode;
  /** One short line under the figure (Work Sans on phones). */
  hint?: ReactNode;
  /** The small print (what's included, what's out of date): behind an ⓘ beside the label. */
  detail?: ReactNode;
  /** Lime from lg, where the tiles share a row; a plain tile below lg (one hero per phone screen). */
  primary?: boolean;
  /** The page's one hero: lime with the hard shadow at every width (from lg the same as `primary`). */
  hero?: boolean;
}

/**
 * Headline figures: label (the eyebrow), figure, one muted line, caveats behind an ⓘ at the card's top-right (on the
 * label's line, a 44px target), the one place an ⓘ sits on every card. A row of tiles from lg; below sm one column,
 * and in between two columns with an odd last tile spanning both, so no cell is left empty. Below lg the tiles sit
 * 16px apart and 16px above what follows, like every card. A figure we don't have is `NoFigure`, its reason the hint.
 */
export function StatCards({ items }: { items: Stat[] }) {
  return (
    <div className={cn("mb-6 grid grid-cols-2 gap-4 max-lg:mb-4 max-sm:grid-cols-1", items.length === 4 ? "lg:grid-cols-4" : items.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-3")}>
      {items.map((item, i) => (
        <div key={item.label} className={cn("flex", items.length % 2 === 1 && i === items.length - 1 && "sm:max-lg:col-span-2")}>
          <Card variant={item.hero ? "primary" : item.primary ? "highlight" : "default"} className="w-full gap-2 py-4">
            <CardHeader className="gap-2 px-4">
              <CardDescription variant="eyebrow">{item.label}</CardDescription>
              {item.detail != null && (
                <CardAction>
                  <InfoNote variant="icon" label={`About ${item.label.toLowerCase()}`} title={item.label} align="end">
                    {item.detail}
                  </InfoNote>
                </CardAction>
              )}
              <CardTitle className="text-xl tabular-nums sm:text-2xl">{item.value}</CardTitle>
            </CardHeader>
            {item.hint != null && (
              <CardContent className="px-4">
                {/* Below lg the meta face (Work Sans 13px), muted; on the lime hero ink, which reads on lime in both themes. */}
                <p className="font-mono text-xs max-lg:type-meta max-lg:text-muted-foreground max-lg:group-data-[variant=primary]/card:text-primary-foreground/80">{item.hint}</p>
              </CardContent>
            )}
          </Card>
        </div>
      ))}
    </div>
  );
}

/**
 * Card with a title row and optional action (link/button) on the right; `description` is one muted line directly
 * under the title (4px, as on every card: what the figures are, the period they cover); `toolbar` gets its own row
 * under the title (controls: a segmented switch, a search field), 12px apart on phones. A route out of the panel
 * ("See all", "All accounts") ends its content as a `RowLink divider`. `fill` is the dashboard's dense panel: on
 * wide screens it takes the height of its grid cell and the body scrolls on its own (a `ScrollArea`, so the house
 * scrollbar shows on hover) while the title and toolbar stay put; `scroll={false}` lets the body stretch instead
 * (charts). Below lg nothing scrolls inside a panel: its content flows with the page, so sticky day headers in it
 * stick under the app bar. `flat`: below lg no card, the title and rows on the page itself (a long list that is
 * the page's main content: search results; decision 8 of .mobile-ux/R4-SPEC.md); from lg the same panel.
 * `info`: the card's small print, an `<InfoNote variant="icon" label="About …">`, at the header's top-right after any
 * action, its glyph on the title's line (decision 6 of .mobile-ux/R5-SPEC.md: one place for an ⓘ on every card).
 * `className` places the panel (grid area) through a wrapping <section>.
 */
export function Panel({
  title,
  description,
  action,
  info,
  toolbar,
  fill = false,
  scroll = true,
  flat = false,
  focusableHeading = false,
  id,
  className,
  children,
}: {
  title: ReactNode;
  /** One muted line under the title (sentence case; a `MetaList` when it has parts). */
  description?: ReactNode;
  action?: ReactNode;
  /** The card's ⓘ (`InfoNote variant="icon"`): top-right, on the title's line. */
  info?: ReactNode;
  toolbar?: ReactNode;
  fill?: boolean;
  scroll?: boolean;
  /** Below lg, no card: the panel's title and content sit on the page (a long feed such as search results). */
  flat?: boolean;
  /** Lets a filter move keyboard focus to the panel's heading (`id` is required). */
  focusableHeading?: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  const label = { "aria-labelledby": headingId, "aria-label": headingId ? undefined : typeof title === "string" ? title : undefined };
  const heading = (
    <CardTitle>
      <h2 id={headingId} tabIndex={focusableHeading ? -1 : undefined} className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">{title}</h2>
    </CardTitle>
  );
  const card = (
    <Card id={className ? undefined : id} role={className ? undefined : "region"} {...(className ? {} : label)} variant={fill ? "quiet" : "default"} size={fill ? "sm" : "default"} flat={flat} className={cn("min-w-0", fill && "h-full xl:min-h-0")}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3 max-sm:gap-y-3">
        {description != null ? (
          <div className="flex min-w-0 flex-col gap-1">
            {heading}
            <CardDescription>{description}</CardDescription>
          </div>
        ) : (
          heading
        )}
        {/* Wrapped, so an action made on the server and passed through a client component isn't a bare list child (React key warning). */}
        {(action || info != null) && (
          <div className={cn("flex items-center gap-2", info != null && description != null && "self-start")}>
            {action}
            {/* Below lg the ⓘ's 44px target overhangs a title-high box, so its glyph sits on the title's line. */}
            {info != null && <div className="flex items-center max-lg:h-4 max-lg:items-start">{info}</div>}
          </div>
        )}
        {toolbar && <div className="w-full">{toolbar}</div>}
      </CardHeader>
      <CardContent className={cn(fill && "xl:min-h-0 xl:flex-1")}>
        {fill && scroll ? (
          // The scroll area spans the card's padding, so the scrollbar sits at the card's edge; it shows
          // whenever there's more to see.
          <ScrollArea type="auto" flowBelowLg className="-mx-4 h-full">
            <div className="px-4 py-0.5">{children}</div>
          </ScrollArea>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
  return className ? (
    <section id={id} {...label} className={className}>
      {card}
    </section>
  ) : (
    card
  );
}

/** `size="sm"` in the dashboard's dense panels. */
export function EmptyState({ title, size, children, action }: { title: string; size?: "default" | "sm"; children?: ReactNode; action?: ReactNode }) {
  return (
    <Empty size={size}>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

const PICKER_YEARS = 3;

/**
 * Step a month at a time, or open the label to jump straight to one, laid out by year. `href` builds
 * the link for a month (so other filters are kept); `recorded` marks the months that have data, so
 * the empty ones can be skipped at a glance.
 */
export function MonthPicker({ month, current, href, recorded }: { month: string; current: string; href: (month: string) => string; recorded?: string[] }) {
  const next = nextMonthWithin(month, current);
  const thisYear = Number(current.slice(0, 4));
  const years = Array.from({ length: PICKER_YEARS }, (_, i) => thisYear - i).map((year) => ({
    year,
    months: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((m) => m <= current),
  }));
  return (
    <div className="flex items-center gap-2">
      <ButtonGroup aria-label="Month">
        <Button asChild variant="outline" size="icon-sm">
          <Link href={href(addMonths(month, -1))} aria-label="Previous month">
            <LinkIcon>
              <ChevronLeft />
            </LinkIcon>
          </Link>
        </Button>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="sm:w-44" aria-label={`Choose month: ${monthLabel(month)}`} aria-current="date">
              <CalendarDays className="hidden sm:block" />
              <span className="sm:hidden">{monthLabel(month, "short")}</span>
              <span className="hidden sm:inline">{monthLabel(month)}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80">
            <PopoverHeader>
              <PopoverTitle>Choose a month</PopoverTitle>
            </PopoverHeader>
            {/* Below lg every year shows whole: a box that cuts the earlier year off looks like missing months. */}
            <ScrollArea className="mt-3 h-72 max-lg:h-auto">
              <div className="flex flex-col gap-3 p-0.5 pr-3">
                {years.map(({ year, months }) => (
                  <section key={year} aria-label={String(year)}>
                    <h3 className="mb-1 font-mono text-xs font-bold tracking-wider text-muted-foreground">{year}</h3>
                    <ul className="grid grid-cols-4 gap-1">
                      {months.map((m) => (
                        <li key={m}>
                          <PopoverClose asChild>
                            {/* Chosen and recorded months are chips (lime / outlined); months without records are plain. */}
                            <Button asChild size="xs" className="w-full" variant={m === month || !recorded || recorded.includes(m) ? "chip" : "ghost"}>
                              <Link href={href(m)} aria-label={monthLabel(m)} aria-current={m === month ? "date" : undefined}>
                                {monthLabel(m, "short").split(" ")[0]}
                              </Link>
                            </Button>
                          </PopoverClose>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </ScrollArea>
            {recorded && <p className="mt-2 text-xs text-muted-foreground">Outlined months have records.</p>}
          </PopoverContent>
        </Popover>
        {next ? (
          <Button asChild variant="outline" size="icon-sm">
            <Link href={href(next)} aria-label="Next month">
              <LinkIcon>
                <ChevronRight />
              </LinkIcon>
            </Link>
          </Button>
        ) : (
          // Nothing is recorded in the future, so the arrow stops at this month.
          <Button variant="outline" size="icon-sm" disabled aria-label="Next month (this is the latest month)">
            <ChevronRight />
          </Button>
        )}
      </ButtonGroup>
      {/* On phones too: it's the one-tap way back after browsing old months. */}
      {month !== current && (
        <Button asChild variant="outline" size="sm">
          <Link href={href(current)}>Go to {monthLabel(current, "short")}</Link>
        </Button>
      )}
    </div>
  );
}
