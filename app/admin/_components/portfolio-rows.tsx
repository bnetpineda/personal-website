import type { ReactNode } from "react";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Swatch } from "@/components/ui/swatch";
import { CURRENCIES } from "@/lib/finance/constants";
import { formatMoney } from "@/lib/finance/format";
import { formatCoin, smallLabel, splitSmall } from "./portfolio-format";
import { SmallAmounts } from "./small-amounts";
import { Money, Pct, PrivateFigure, toneClass, type MoneyTone } from "./ui";

/* Portfolio's phone rows: amounts led by their worth in the page currency, the recorded units under it. Server-safe. */

/** The one empty-figure look (ui.tsx), kept importable from here for Portfolio's pages. */
export { NoFigure } from "./ui";

export const isFiat = (currency: string) => (CURRENCIES as readonly string[]).includes(currency);

/**
 * How a Portfolio row's amount is coloured (decision 3 of .mobile-ux/R5-SPEC.md): `"flow"` for money earned or paid
 * (what came in green with a "+", what went out ink), `"ink"` for money that only moved (a deposit, a withdrawal, a
 * trade: not earnings, so never green, whatever its sign), `"muted"` for a line that isn't counted.
 */
export type RowTone = "flow" | "ink" | "muted";
const moneyTone = (tone: RowTone): MoneyTone | undefined => (tone === "ink" ? undefined : tone);

/**
 * What was recorded: money to the centavo, coins to six significant digits (dollar coins to the cent), with the unit.
 * `tone` when it leads a row (see `MoneyTone`); under another figure it stays in that line's grey.
 */
export function Recorded({ value, currency, signed = true, tone }: { value: number; currency: string; signed?: boolean; tone?: MoneyTone }) {
  if (isFiat(currency)) return <Money value={value} currency={currency} signed={signed} tone={tone} />;
  const figure = <PrivateFigure>{formatCoin(value, currency, { signed })}</PrivateFigure>;
  return tone ? <span className={toneClass(tone, value)}>{figure}</span> : figure;
}

/**
 * An amount's worth in the page currency at today's prices, as a list writes it: whole units; under one unit to the
 * cent, so a small reward keeps its sign and colour like every other ("+₱0.04", not a grey "< ₱1"); under a cent,
 * "< ₱0.01".
 */
export function Worth({ value, base, tone = "flow" }: { value: number; base: string; tone?: RowTone }) {
  const size = Math.abs(value);
  if (size >= 1) return <Money value={value} currency={base} signed whole tone={moneyTone(tone)} />;
  if (size >= 0.005) return <Money value={value} currency={base} signed tone={moneyTone(tone)} />;
  return (
    <span className="text-muted-foreground">
      <PrivateFigure>{`< ${formatMoney(0.01, base)}`}</PrivateFigure>
    </span>
  );
}

/**
 * An amount on a phone: its worth in the page currency first (at today's prices and rates, in whole units, no "≈":
 * the page says once, near its top, that its amounts are converted; coloured by `tone`), and what was recorded under
 * it as meta text. Without a price today, or already in the page currency, the recorded amount stands alone.
 */
export function WorthAmount({ amount, currency, value, base, tone = "flow" }: { amount: number; currency: string; value: number | null; base: string; tone?: RowTone }) {
  if (value == null || currency === base) {
    return (
      <span className="flex flex-col items-end font-mono text-sm max-lg:type-amount">
        <Recorded value={amount} currency={currency} tone={moneyTone(tone)} />
      </span>
    );
  }
  return (
    <span className="flex flex-col items-end font-mono text-sm max-lg:type-amount">
      <Worth value={value} base={base} tone={tone} />
      <span className="text-muted-foreground type-meta">
        <Recorded value={amount} currency={currency} />
      </span>
    </span>
  );
}

/**
 * The one sub-header of Portfolio's grouped lists (Holdings' asset classes, Earnings' deposits and costs): the group's
 * name as an eyebrow (12px capitals), its colour and share beside it when it has them, its total on the right in the
 * meta face (a step under the rows' amounts, like a day header's total), a hairline under it.
 */
export function GroupHeader({ id, label, color, share, total }: { id?: string; label: string; color?: string; share?: number | null; total?: ReactNode }) {
  return (
    <h3 id={id} className="flex items-center justify-between gap-3 border-b border-border/15 pb-1.5 text-muted-foreground">
      <span className="flex min-w-0 items-center gap-2 type-eyebrow">
        {color && <Swatch color={color} />}
        <span className="min-w-0 truncate">{label}</span>
        {share != null && <Pct value={share} />}
      </span>
      {total != null && <span className="shrink-0 type-meta">{total}</span>}
    </h3>
  );
}

export interface ValuedRow {
  key: string;
  /** The asset ("USDT", "USD"). */
  label: string;
  /** What it is made of ("Rewards · Realized P/L"). */
  detail?: string | null;
  amount: number;
  currency: string;
  /** Its worth in the page currency, or null without a price today. */
  value: number | null;
}

/**
 * Assets as a list on a phone, worth first and biggest first; ones without a price today come after, and two or more
 * amounts under the small-amount threshold (portfolio-format.ts: one rule on Holdings, Earnings and History) fold into
 * one "N small amounts" row that opens in place, its total coloured like the rows. `tone`: what the amounts are (money
 * earned or paid, or money that only moved in or out). Say once on the page, not over each list, that its amounts are
 * converted.
 */
export function ValuedList({ rows, base, label, tone = "flow" }: { rows: ValuedRow[]; base: string; label: string; tone?: RowTone }) {
  const size = (r: ValuedRow) => (r.value == null ? -1 : Math.abs(r.value));
  const sorted = [...rows].sort((a, b) => size(b) - size(a) || a.label.localeCompare(b.label));
  const { shown, small } = splitSmall(sorted, (r) => r.value, base);
  const smallTotal = small.reduce((sum, r) => sum + (r.value ?? 0), 0);
  const row = (r: ValuedRow) => (
    <Item key={r.key} size="row">
      <ItemContent>
        <ItemTitle>{r.label}</ItemTitle>
        {r.detail && <ItemDescription clamp={1}>{r.detail}</ItemDescription>}
      </ItemContent>
      <ItemActions>
        <WorthAmount amount={r.amount} currency={r.currency} value={r.value} base={base} tone={tone} />
      </ItemActions>
    </Item>
  );
  return (
    <div className="flex flex-col">
      {shown.length > 0 && <ItemGroup aria-label={label}>{shown.map(row)}</ItemGroup>}
      {small.length > 0 && (
        <SmallAmounts
          summary={
            <>
              <span className="font-medium">{small.length} small amounts</span>
              <span className="text-muted-foreground"> · {smallLabel(base)}</span>
            </>
          }
          total={<Worth value={smallTotal} base={base} tone={tone} />}
        >
          <ItemGroup aria-label={`${label}: small amounts`}>{small.map(row)}</ItemGroup>
        </SmallAmounts>
      )}
    </div>
  );
}
