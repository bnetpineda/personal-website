"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { RowLink } from "@/components/ui/row-link";
import { Swatch } from "@/components/ui/swatch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { SyncProvider } from "@/lib/finance/connections/meta";
import { addDays, daysBetween, shortDayLabel } from "@/lib/finance/dates";
import { RANGES, changeSince } from "@/lib/finance/performance";
import { marketReturn, type Flow } from "@/lib/finance/returns";
import { connectionTier, type Tier } from "./account-tiers";
import { rangesFor, spanWords } from "./chart-span";
import { PortfolioChart } from "./charts";
import { SyncConnectionsButton, SyncNowButton } from "./connection-controls";
import { FormSheet } from "./form";
import { stableDayRange } from "./stable-dates";
import { StatusLabel } from "./status-label";
import { EmptyState, Money, NoFigure, Pct } from "./ui";

/** One investment account, already converted to the page currency on the server. */
export interface PortfolioAccount {
  provider: SyncProvider;
  name: string;
  /** What it holds, e.g. "Crypto" or "Stocks & ETFs". */
  kind: string;
  color: string;
  /** "Synced 3 h ago", "Close of Tue, Sep 30", "Sync paused"… */
  status: string;
  /** The account's state in the words every page uses ("Sync failed", "Out of date", "Up to date", "Paused"…). */
  state: string;
  /** The account's state when it needs a look ("Sync failed"…), or null when all is well. */
  attention: string | null;
  /** Whether a sync can be started from here (not paused, not already running). */
  canSync: boolean;
  inNetWorth: boolean;
  value: number;
  valueUsd: number;
  pnl: number | null;
  pnlPct: number | null;
  pnlPartial: boolean;
  /** Saved history ending in the live balances. */
  points: { date: string; value: number; pnl: number | null }[];
  /** Deposits (+) and withdrawals (−) in the page currency, from imported history. */
  flows: Flow[];
  /** Transfers in coins without a price today, so they're left in the return. */
  unpricedFlows: number;
  winners: AccountMover[];
  losers: AccountMover[];
  /** What the P/L leaves out, with where to fix it. */
  note: { text: string; href: string; link: string } | null;
}

export interface AccountMover {
  symbol: string;
  pnl: number;
  pnlPct: number | null;
}

type View = "value" | "pnl";

/** Small labels on the desktop's cards: mono capitals. */
const label = "font-mono text-xs font-bold tracking-wider text-muted-foreground uppercase max-lg:type-eyebrow";
/** A failure needs fixing; out of date is a reminder. */
const failed = (attention: string) => /failed/i.test(attention);
const tierOf = (a: PortfolioAccount): Tier => connectionTier({ label: a.state, attention: a.attention != null });
/** The ranges in words, for a figure's label ("Return · 30 days") when its window really is that long. */
const RANGE_WORDS: Record<string, string> = { "1M": "30 days", "3M": "3 months", "1Y": "1 year" };

/**
 * One switch for Value / P/L and one for the range drive every account. From lg: the switches over a card per
 * account with its chart. Below lg: the accounts as a list of compact rows (status, name, value, P/L), each opening
 * its sheet with the chart, the figures, the best and worst holdings and the fixes; `action` (the phone's Sync)
 * sits in the list's header, where the page header doesn't show it. The range offers only spans the longest
 * account's history covers (decision 15 of .mobile-ux/R4-SPEC.md): a "1Y" over ten weeks would be "All" under
 * another name.
 */
export function PortfolioAccounts({ accounts, currency, today, action }: { accounts: PortfolioAccount[]; currency: string; today: string; action?: ReactNode }) {
  const longest = Math.max(0, ...accounts.map((a) => (a.points.length ? daysBetween(a.points[0].date, today) : 0)));
  const offered = rangesFor(RANGES, longest);
  const [chosen, setRange] = useState<string>("1M");
  const [view, setView] = useState<View>("value");
  // A range the history doesn't cover would show everything anyway, so the choice falls back to All.
  const range = offered.find((r) => r.value === chosen) ?? offered.at(-1)!;
  // "All" starts at the first saved day.
  const since = range.days ? addDays(today, -range.days) : "";
  const controls = (
    <>
      <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => v && setView(v as View)} aria-label="Chart">
        <ToggleGroupItem value="value">Value</ToggleGroupItem>
        <ToggleGroupItem value="pnl">P/L</ToggleGroupItem>
      </ToggleGroup>
      {offered.length > 1 && (
        <ToggleGroup type="single" variant="outline" size="sm" value={range.value} onValueChange={(v) => v && setRange(v)} aria-label="Range">
          {offered.map((r) => (
            <ToggleGroupItem key={r.value} value={r.value}>
              {r.value}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </>
  );

  return (
    <>
      <Card id="investment-accounts" role="region" aria-labelledby="investment-accounts-heading" className="mb-4 lg:hidden">
        <CardHeader>
          <CardTitle>
            <h2 id="investment-accounts-heading">Investment accounts</h2>
          </CardTitle>
          {/* What the two figures on the right are, once for every row; the chevrons say a row opens (its chart). */}
          <CardDescription>Value and profit / loss</CardDescription>
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
        <CardContent>
          <ItemGroup>
            {accounts.map((account) => (
              <AccountRow key={account.provider} account={account} currency={currency}>
                <AccountDetails account={account} since={since} today={today} view={view} range={range.value} currency={currency} controls={controls} />
              </AccountRow>
            ))}
          </ItemGroup>
        </CardContent>
      </Card>

      <section aria-label="Performance by account" className="mb-6 flex flex-col gap-4 max-lg:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">{controls}</div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {accounts.map((account) => (
            <AccountCard key={account.provider} account={account} since={since} today={today} view={view} currency={currency} />
          ))}
        </div>
      </section>
    </>
  );
}

/** What one account's chart and change show for a view and range (the desktop card and the phone sheet alike). */
function accountSeries(a: PortfolioAccount, view: View, since: string) {
  const series = a.points.flatMap((p) => {
    const value = view === "value" ? p.value : p.pnl;
    return value == null ? [] : [{ date: p.date, value }];
  });
  const change = changeSince(series, since);
  // The chart starts where the change does, so the line and the number cover the same days.
  const shown = change ? series.filter((p) => p.date >= change.from) : series;
  // A balance moves with deposits too; the return takes them back out. P/L already leaves them out.
  const result = change && view === "value" ? marketReturn({ date: change.from, value: change.base }, series.at(-1)!, a.flows) : null;
  // A day at zero between real balances is a sync that saw nothing, not a sell-off.
  const zeroDay = view === "value" ? shown.find((p, i) => p.value === 0 && i > 0 && i < shown.length - 1) : undefined;
  // Days money went in or out, marked on the value chart so a deposit's jump isn't read as a gain (dust left out).
  const scale = Math.max(0, ...shown.map((p) => Math.abs(p.value)));
  const moves = view === "value" ? a.flows.filter((f) => Math.abs(f.value) >= scale * 0.02).map((f) => f.date) : [];
  return { series, change, shown, result, zeroDay, moves };
}

/* ---------------------------------------------------------------- phones ---------------------------------------------------------------- */

/**
 * An account as a phone row, like an account on Accounts: its name with its state under it (StatusLabel), its value
 * on the right (muted while it isn't current) with its profit / loss under it, and a chevron. The whole row opens
 * the account's sheet. The trigger is made here, on the client: one made on the server can still be streaming in
 * when the sheet renders, and the sheet can't take hold of it.
 */
function AccountRow({ account: a, currency, children }: { account: PortfolioAccount; currency: string; children: ReactNode }) {
  const tier = tierOf(a);
  return (
    <Item size="row" variant="interactive">
      <FormSheet
        title={a.name}
        description={`${a.kind}${a.inNetWorth ? "" : " · not in net worth"}`}
        trigger={
          <button type="button" className="flex min-w-0 flex-1 items-start gap-3 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">
            <ItemContent>
              <ItemTitle className="flex-wrap">
                {a.name}
                {!a.inNetWorth && <span className="font-normal text-muted-foreground type-meta">Not in net worth</span>}
              </ItemTitle>
              <ItemDescription clamp={1}>
                <StatusLabel tier={tier}>{a.state}</StatusLabel>
              </ItemDescription>
            </ItemContent>
            <span className="flex shrink-0 flex-col items-end gap-1 text-right">
              {/* An account's balance to the centavo, as on Accounts (decision 10 of .mobile-ux/R5-SPEC.md). */}
              <span className={cn("font-mono text-sm max-lg:type-amount", tier !== "ok" && "text-muted-foreground")}>
                <Money value={a.value} currency={currency} />
              </span>
              <span className="text-muted-foreground type-meta">
                {a.pnl == null ? (
                  <NoFigure label="No P/L yet" />
                ) : (
                  <>
                    <Money value={a.pnl} currency={currency} signed tone whole /> · <Pct value={a.pnlPct} tone />
                  </>
                )}
              </span>
            </span>
            <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          </button>
        }
      >
        {children}
      </FormSheet>
    </Item>
  );
}

/**
 * Phones draw an account's chart only when it has something to show: three saved days or more, spread over at least
 * half of the span the chart would cover (its first day to today). A line squeezed into a sliver beside a grey "no
 * data" block, or a deposit's step with nothing around it, only misleads; one line says what there is instead.
 */
function chartable(shown: { date: string }[], today: string) {
  if (shown.length < 3) return false;
  const first = shown[0].date, last = shown.at(-1)!.date;
  return daysBetween(first, last) >= 0.5 * Math.max(1, daysBetween(first, today > last ? today : last));
}

/** One line in place of a chart that has too little to show, saying what there is. */
function noChart(a: PortfolioAccount, view: View, shown: { date: string }[], today: string) {
  if (view === "pnl" && a.pnl == null) {
    return a.provider === "binance" ? "No P/L yet: import your Spot purchases on History to estimate it."
      : a.provider === "hyperliquid" ? "No P/L yet: these coins did not come from this wallet's USDC spot buys, so their cost is unknown."
        : "No P/L yet: the IBKR report has no cost basis for these holdings.";
  }
  if (shown.length < 2) {
    if (view === "pnl") return "No chart yet: P/L is saved with each sync, and the chart starts with the next one.";
    if (a.attention) return `No chart yet. It starts once the account syncs again (${a.attention.toLowerCase()} for now).`;
    return a.provider === "ibkr"
      ? "No chart yet: a point is saved after every statement. To load earlier days, add Net Asset Value (NAV) in Base to your IBKR Flex Query."
      : "No chart yet: a point is saved with each sync, and the chart starts with the next one.";
  }
  const first = shown[0].date, last = shown.at(-1)!.date;
  const days = `${shown.length} ${shown.length === 1 ? "day" : "days"} saved, ${stableDayRange(first, last)}`;
  return `Too little history for a chart: ${days}${last < today ? `, none since ${shortDayLabel(last)}` : ""}.`;
}

/** An account's sheet on a phone: its value and state (with the fix), its figures, its chart, and its best and worst holdings. */
function AccountDetails({ account: a, since, today, view, range, currency, controls }: {
  account: PortfolioAccount; since: string; today: string; view: View; range: string; currency: string; controls: ReactNode;
}) {
  const { series, change, shown, result, zeroDay, moves } = accountSeries(a, view, since);
  const tier = tierOf(a);
  const draw = chartable(shown, today);
  // The figure's span as it really is: "30 days" only when it is about that and ends today; else "since Sep 2", or
  // the dates of an account that stopped syncing ("Oct 30 – Nov 4, 2026").
  const span = change ? spanWords(change.from, series.at(-1)!.date, today, RANGE_WORDS[range] ? { days: RANGES.find((r) => r.value === range)!.days, words: RANGE_WORDS[range] } : undefined) : RANGE_WORDS[range] ?? "all saved days";
  // Best to worst by profit / loss: one list, not two half-width columns.
  const movers = [...a.winners, ...a.losers].sort((x, y) => y.pnl - x.pnl);
  const row = "flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 first:pt-0 last:pb-0";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        {/* Muted while it isn't current, as on Accounts: it's the value at the last sync. To the centavo, as in the list. */}
        <p className={cn("font-display text-3xl tabular-nums", tier !== "ok" && "text-muted-foreground")}>
          <Money value={a.value} currency={currency} />
        </p>
        {currency !== "USD" && (
          <p className="text-muted-foreground type-meta">
            <Money value={a.valueUsd} currency="USD" />
          </p>
        )}
      </div>

      <div className="flex flex-col items-start gap-3">
        <div role="status" className="flex flex-col items-start gap-1">
          <StatusLabel tier={tier}>{a.state}</StatusLabel>
          <p className="text-sm text-muted-foreground">{a.status}</p>
        </div>
        {a.attention && (
          <div className="flex flex-wrap items-start gap-2">
            <SyncConnectionsButton provider={a.provider} disabled={!a.canSync} />
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/connections#${a.provider}`}>{failed(a.attention) ? "Fix in Accounts" : "Open Accounts"}</Link>
            </Button>
          </div>
        )}
      </div>

      <dl className="flex flex-col divide-y divide-border/15">
        <div className={row}>
          <dt className="text-sm font-semibold">Profit / loss</dt>
          <dd className="font-display text-xl tabular-nums">{a.pnl == null ? <NoFigure label="No cost known" /> : <Money value={a.pnl} currency={currency} signed tone whole />}</dd>
          <dd className="basis-full text-muted-foreground type-meta">
            {a.pnl == null ? (
              "No holding here has a known cost yet"
            ) : (
              <>
                <Pct value={a.pnlPct} tone /> of cost · {a.pnlPartial ? "partial: some holdings have no known cost" : a.provider === "ibkr" ? "as IBKR reports it" : "estimated from your imported buys"}
              </>
            )}
          </dd>
        </div>
        <div className={row}>
          <dt className="text-sm font-semibold">
            {view === "pnl" ? "P/L change" : a.unpricedFlows > 0 ? "Return, partial" : "Return"} · {span}
          </dt>
          <dd className="font-display text-xl tabular-nums">
            {result ? <Money value={result.market} currency={currency} signed tone whole /> : change ? <Money value={change.change} currency={currency} signed tone whole /> : <NoFigure label="Not enough history" />}
          </dd>
          {result ? (
            <dd className="basis-full text-muted-foreground type-meta">
              <Pct value={result.pct} tone /> · balance <Money value={result.change} currency={currency} signed whole />, moved in or out <Money value={result.flows} currency={currency} signed whole />
            </dd>
          ) : (
            !change && <dd className="basis-full text-muted-foreground type-meta">Needs balances saved on two days</dd>
          )}
        </div>
      </dl>

      <section aria-label="Chart" className="flex flex-col gap-3 border-t border-border/15 pt-4">
        {/* One row on a 412px phone; on a narrower one the range moves under the view switch rather than off the edge. */}
        <div className="flex flex-wrap items-center justify-between gap-2">{controls}</div>
        {draw ? (
          <PortfolioChart points={shown} label={view === "value" ? "Value" : "P/L"} color={a.color} currency={currency} today={today} moves={moves} />
        ) : (
          <p className="text-sm text-muted-foreground">{noChart(a, view, shown, today)}</p>
        )}
        {draw && zeroDay && <p className="text-muted-foreground type-meta">The value saved for {stableDayRange(zeroDay.date, zeroDay.date)} is zero, with balances before and after it: usually a sync that returned no balances that day.</p>}
      </section>

      {movers.length > 0 && (
        <section aria-label="Best and worst holdings" className="flex flex-col gap-2 border-t border-border/15 pt-4">
          <h3 className="text-muted-foreground type-eyebrow">Best and worst</h3>
          <ul className="flex flex-col">
            {movers.map((m) => (
              <li key={m.symbol} className="flex items-baseline justify-between gap-3 py-1.5">
                <span className="truncate text-sm font-semibold">{m.symbol}</span>
                <span className="flex shrink-0 items-baseline gap-3 font-mono text-sm max-lg:type-amount">
                  <Money value={m.pnl} currency={currency} signed tone whole />
                  <span className="w-14 text-right type-meta">
                    <Pct value={m.pnlPct} tone />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {a.note && (
        // What the P/L leaves out, then where to fill the gap as a row (a route, decision 3 of .mobile-ux/R4-SPEC.md).
        <section aria-label="About this P/L" className="flex flex-col gap-2 border-t border-border/15 pt-4">
          <p className="text-sm text-muted-foreground">{a.note.text}</p>
          <RowLink href={a.note.href}>{a.note.link}</RowLink>
        </section>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- from lg ---------------------------------------------------------------- */

function AccountCard({ account: a, since, today, view, currency }: { account: PortfolioAccount; since: string; today: string; view: View; currency: string }) {
  const { series, change, shown, result, zeroDay, moves } = accountSeries(a, view, since);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Swatch color={a.color} />
            <CardTitle>{a.name}</CardTitle>
          </div>
          {a.attention && (
            // A small label with a full-size touch area (Badge as a link), red when the sync failed.
            <Badge asChild variant={failed(a.attention) ? "failure" : "warning"}>
              <Link href={`/admin/connections#${a.provider}`} aria-label={`${a.name}: ${a.attention}. Open Accounts`}>
                {a.attention}
              </Link>
            </Badge>
          )}
        </div>
        <CardDescription>
          {a.kind} · {a.status}
          {!a.inNetWorth && " · not in net worth"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div>
          <p className="font-display text-3xl tabular-nums">
            <Money value={a.value} currency={currency} />
          </p>
          {currency !== "USD" && (
            <p className="font-mono text-xs text-muted-foreground max-lg:type-meta">
              <Money value={a.valueUsd} currency="USD" />
            </p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div className="flex flex-col gap-1">
            <dt className={label}>{a.pnlPartial && a.pnl != null ? "Partial profit / loss" : a.provider === "ibkr" ? "Profit / loss" : "Estimated profit / loss"}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2 font-mono max-lg:type-amount">
              {a.pnl == null ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <>
                  <Money value={a.pnl} currency={currency} signed tone />
                  <span className="text-xs">
                    <Pct value={a.pnlPct} tone />
                  </span>
                </>
              )}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className={label}>{view === "pnl" ? "P/L change" : a.unpricedFlows > 0 ? "Return, partial" : "Return"}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2 font-mono max-lg:type-amount">
              {result ? (
                <>
                  <Money value={result.market} currency={currency} signed tone />
                  <span className="text-xs">
                    <Pct value={result.pct} tone />
                  </span>
                </>
              ) : change ? (
                <Money value={change.change} currency={currency} signed tone />
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </dd>
            {result && (
              <dd className="text-xs text-muted-foreground">
                Balance <Money value={result.change} currency={currency} signed /> · moved in or out <Money value={result.flows} currency={currency} signed />
              </dd>
            )}
            {change && <dd className="text-xs text-muted-foreground">{stableDayRange(change.from, series.at(-1)!.date)}</dd>}
          </div>
        </dl>

        {shown.length >= 2 ? (
          <PortfolioChart points={shown} label={view === "value" ? "Value" : "P/L"} color={a.color} currency={currency} today={today} moves={moves} />
        ) : (
          <EmptyChart account={a} view={view} />
        )}
        {zeroDay && <p className="text-xs text-muted-foreground">The value saved for {stableDayRange(zeroDay.date, zeroDay.date)} is zero, with balances before and after it: usually a sync that returned no balances that day.</p>}

        {(a.winners.length > 0 || a.losers.length > 0) && (
          <div className="grid grid-cols-2 gap-4">
            <Movers title="Best" movers={a.winners} currency={currency} />
            <Movers title="Worst" movers={a.losers} currency={currency} />
          </div>
        )}

        {a.note && (
          <p className="text-sm text-muted-foreground">
            {a.note.text}{" "}
            <Link href={a.note.href} className="underline underline-offset-4">
              {a.note.link}
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function EmptyChart({ account: a, view }: { account: PortfolioAccount; view: View }) {
  if (view === "pnl" && a.pnl == null) {
    return (
      <EmptyState title="No P/L yet">
        {a.provider === "binance" ? "Import your Spot purchases on History to estimate it."
          : a.provider === "hyperliquid" ? "These coins did not come from this wallet's USDC spot buys, so their cost is unknown."
            : "The IBKR report has no cost basis for these holdings."}
      </EmptyState>
    );
  }
  if (a.attention) {
    // The fix right here: sync again, or open Accounts, where a failed connection is reconnected.
    return (
      <EmptyState
        title="Waiting on this account"
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <SyncNowButton provider={a.provider} label />
            <Button asChild variant="outline" size="xs">
              <Link href={`/admin/connections#${a.provider}`}>{failed(a.attention) ? "Fix in Accounts" : "Open Accounts"}</Link>
            </Button>
          </div>
        }
      >
        The chart starts once it syncs again: {a.attention.toLowerCase()} for now.
      </EmptyState>
    );
  }
  return (
    <EmptyState title="Building history">
      {view === "pnl"
        ? "P/L is saved with each sync; the chart starts with the next one."
        : a.provider === "ibkr"
          ? "A point is saved after every statement. To load earlier days now, add Net Asset Value (NAV) in Base to your IBKR Flex Query."
          : "A point is saved with each sync; the chart starts with the next one."}
    </EmptyState>
  );
}

function Movers({ title, movers, currency }: { title: string; movers: AccountMover[]; currency: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className={label}>{title}</p>
      {movers.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {movers.map((m) => (
            <li key={m.symbol} className="flex items-baseline justify-between gap-2">
              <span className="truncate font-semibold">{m.symbol}</span>
              <span className="flex shrink-0 flex-col items-end font-mono text-xs">
                <Money value={m.pnl} currency={currency} signed tone />
                <Pct value={m.pnlPct} tone />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
