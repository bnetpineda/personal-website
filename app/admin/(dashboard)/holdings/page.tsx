import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Button } from "@/components/ui/button";
import { Swatch } from "@/components/ui/swatch";
import { getConnections, getFx, getPortfolioSnapshots, getSnapshots } from "@/lib/dal";
import { allocation, computeNetWorth, fxToPhp, isSmallHolding, knownCost, type FxTable } from "@/lib/finance/calc";
import { ASSET_CLASSES, ASSET_CLASS_META, type AssetClass } from "@/lib/finance/constants";
import { connectionStatus, PROVIDER_META, type ConnectionView, type SyncProvider } from "@/lib/finance/connections/meta";
import { addDays, dayLabel, dayRangeLabel, shortDayLabel, timeAgo, todayManila } from "@/lib/finance/dates";
import { getBinanceHoldingCosts, getInvestmentFlows } from "@/lib/finance/imports/dal";
import { binanceHoldingRows, type HoldingCost } from "@/lib/finance/imports/holding-costs";
import { RANGES, accountTotals, changeSince, moverRows, profitLossCoverage, snapshotDay, topMovers, withCurrent, type PortfolioPoint } from "@/lib/finance/performance";
import { changedPortfolioRows, portfolioRows, savePortfolioRows } from "@/lib/finance/portfolio";
import { amountInUsd, combineReturns, marketReturn, returnBase, unitPricesUsd } from "@/lib/finance/returns";
import { PortfolioSections } from "../../_components/admin-nav";
import { AllocationChart } from "../../_components/charts";
import { ConnectedValuationNotice } from "../../_components/connected-accounts";
import { SyncConnectionsButton } from "../../_components/connection-controls";
import { spanWords } from "../../_components/chart-span";
import { ConnectionStatus, HoldingsList, HoldingsTable, positionWorth } from "../../_components/holdings-table";
import { FilterLinks } from "../../_components/filter-links";
import { NetWorthHistory } from "../../_components/net-worth-history";
import { PortfolioAccounts, type PortfolioAccount } from "../../_components/portfolio-accounts";
import { recentWindow, splitSmall } from "../../_components/portfolio-format";
import { PhoneHeadline } from "../../_components/portfolio-summary";
import { MetaList } from "@/components/ui/meta-list";
import { EmptyState, MissingFxAlert, Money, NoFigure, PageHeader, Panel, Pct, StatCards } from "../../_components/ui";
import { logError } from "@/lib/log";

export const metadata: Metadata = {
  title: "Portfolio",
};
export const maxDuration = 120;

const ACCOUNT_COLOR: Record<SyncProvider, string> = { binance: ASSET_CLASS_META.crypto.color, ibkr: ASSET_CLASS_META.stock.color, hyperliquid: "var(--chart-7)" };

/** "Crypto", or the biggest non-cash asset classes an account holds ("Stocks & ETFs"). */
function holds(connection: ConnectionView, fx: FxTable): string {
  if (connection.provider !== "ibkr") return ASSET_CLASS_META.crypto.plural;
  const { byClass } = computeNetWorth([], [], fx, connection.snapshot?.positions ?? []);
  const classes = (Object.entries(byClass) as [AssetClass, number][]).filter(([c]) => c !== "cash").sort((a, b) => b[1] - a[1]);
  return classes.length ? classes.slice(0, 2).map(([c]) => ASSET_CLASS_META[c].plural).join(" & ") : ASSET_CLASS_META.cash.plural;
}

/** Where an account's P/L comes from, what it leaves out, and where to fill the gap. */
function costNote(connection: ConnectionView, fx: FxTable, costs: readonly HoldingCost[]): PortfolioAccount["note"] {
  const positions = connection.snapshot?.positions ?? [];
  if (connection.provider === "binance") {
    // USDT is what the purchase estimates are measured in, so it never needs one.
    const coins = binanceHoldingRows(positions).filter((p) => p.symbol !== "USDT" && !isSmallHolding(p.marketValue, p.currency, fx));
    const estimated = coins.filter((p) => costs.some((c) => c.symbol === p.symbol && c.pnlEstimate)).length;
    return estimated < coins.length
      ? { text: `P/L is estimated from imported Spot buys for ${estimated} of ${coins.length} coins.`, href: "/admin/history", link: "Import Spot costs" }
      : { text: "P/L is estimated from your imported Spot buys; tap a coin under Holdings for how.", href: "/admin/history?provider=binance", link: "Purchase history" };
  }
  const missing = positions.filter((p) => p.assetClass !== "cash" && knownCost(p) == null).length;
  if (connection.provider === "hyperliquid") {
    const history = { href: "/admin/history?provider=hyperliquid", link: "Trade history" };
    return missing
      ? { text: `P/L leaves out ${missing} ${missing === 1 ? "holding" : "holdings"} that did not come from this wallet's USDC spot buys.`, ...history }
      : { text: "P/L is estimated from this wallet's spot buys and staking rewards.", ...history };
  }
  if (!missing) return null;
  const text = missing === 1 ? "1 holding has no cost basis in the IBKR report, so it is left out of P/L." : `${missing} holdings have no cost basis in the IBKR report, so they are left out of P/L.`;
  return { text, href: "/admin/connections", link: "Check the report" };
}

/** "A", "A and B", "A, B and C". */
function listWords(names: readonly string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}

/** Every investment account together: how each one is doing, then everything they hold. */
export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ class?: string; small?: string }> }) {
  const params = await searchParams;
  const showSmall = params.small === "1";
  const filter = ASSET_CLASSES.includes(params.class as AssetClass) ? (params.class as AssetClass) : null;

  const now = new Date();
  const today = todayManila(now);
  // Binance costs need only the connections, so they load alongside everything else.
  const connectionsRead = getConnections();
  const costsRead = connectionsRead.then((all) => getBinanceHoldingCosts(all.find((c) => c.provider === "binance")?.snapshot ?? null));
  const [connections, fx, history, flowRows, netWorthHistory, binanceCosts] = await Promise.all([connectionsRead, getFx(), getPortfolioSnapshots(), getInvestmentFlows(), getSnapshots(), costsRead]);
  // Transfers in coins are valued at today's prices, from the accounts' own balances.
  const prices = unitPricesUsd(connections.flatMap((c) => c.snapshot?.positions ?? []), fx);

  // Keep today's point current. Balances only change on sync, so most views have nothing to write.
  const changed = changedPortfolioRows(portfolioRows(connections, fx, binanceCosts), history);
  if (changed.length) {
    after(async () => {
      try {
        await savePortfolioRows(changed);
      } catch (err) {
        logError("portfolio snapshot failed", err);
      }
    });
  }

  // The portfolio is every connected account, whether or not it counts in net worth.
  const usdRate = fxToPhp(fx, "USD");
  const currency = usdRate == null ? "USD" : "PHP";
  const toPage = (usd: number) => (usdRate == null ? usd : usd * usdRate);
  const tracked = connections.flatMap((connection) => {
    const snapshot = connection.snapshot;
    if (!snapshot) return [];
    const costs = connection.provider === "binance" ? binanceCosts : [];
    const totals = accountTotals(connection.provider, snapshot.positions, fx, costs);
    const coverage = profitLossCoverage(connection.provider, snapshot.positions, fx, costs);
    const saved = history
      .filter((h) => h.provider === connection.provider)
      .map((h): PortfolioPoint => ({ date: h.snapshotDate, valueUsd: h.valueUsd, pnlUsd: h.pnlUsd }));
    const points = withCurrent(saved, { date: snapshotDay(connection.provider, snapshot.asOf), valueUsd: totals.valueUsd, pnlUsd: totals.pnlUsd });
    const mine = flowRows.filter((f) => f.provider === connection.provider);
    const flows = mine.flatMap((f) => {
      const usd = amountInUsd(f.amount, f.currency, prices, fx);
      return usd == null ? [] : [{ date: f.date, value: toPage(usd) }];
    });
    const unpricedFlows = mine.length - flows.length;
    return [{ connection, costs, totals, points, coverage, flows, unpricedFlows }];
  });

  const accounts: PortfolioAccount[] = tracked.map(({ connection, costs, totals, points, coverage, flows, unpricedFlows }) => {
    const { winners, losers } = topMovers(moverRows(connection.provider, connection.snapshot!.positions, fx, costs));
    const mover = (m: (typeof winners)[number]) => ({ symbol: m.symbol, pnl: toPage(m.pnlUsd), pnlPct: m.pnlPct });
    return {
      provider: connection.provider,
      name: PROVIDER_META[connection.provider].name,
      kind: holds(connection, fx),
      color: ACCOUNT_COLOR[connection.provider],
      state: connectionStatus(connection, now).label,
      canSync: connection.enabled && !connection.syncing,
      status: !connection.enabled
        ? "Sync paused"
        : connection.provider === "ibkr"
          ? `Close of ${dayLabel(snapshotDay("ibkr", connection.snapshot!.asOf))}`
          : connection.lastSyncedAt
            ? `Synced ${timeAgo(connection.lastSyncedAt, now)}${connectionStatus(connection, now).attention ? ", value and P/L from then" : ""}`
            : "Not synced yet",
      attention: connectionStatus(connection, now).attention ? connectionStatus(connection, now).label : null,
      inNetWorth: connection.includeInNetWorth,
      value: toPage(totals.valueUsd),
      valueUsd: totals.valueUsd,
      pnl: totals.pnlUsd == null ? null : toPage(totals.pnlUsd),
      pnlPct: totals.pnlUsd != null && totals.costUsd ? totals.pnlUsd / totals.costUsd : null,
      pnlPartial: coverage.missing > 0,
      points: points.map((p) => ({ date: p.date, value: toPage(p.valueUsd), pnl: p.pnlUsd == null ? null : toPage(p.pnlUsd) })),
      flows,
      unpricedFlows,
      winners: winners.map(mover),
      losers: losers.map(mover),
      note: costNote(connection, fx, costs),
    };
  });

  const valueUsd = tracked.reduce((sum, a) => sum + a.totals.valueUsd, 0);
  const withCost = tracked.filter((a) => a.totals.pnlUsd != null);
  const pnlUsd = withCost.length ? withCost.reduce((sum, a) => sum + a.totals.pnlUsd!, 0) : null;
  const costUsd = withCost.reduce((sum, a) => sum + (a.totals.costUsd ?? 0), 0);
  const missingCosts = tracked.reduce((sum, a) => sum + a.coverage.missing, 0);
  const missingCostValue = tracked.reduce((sum, a) => sum + a.coverage.missingValue, 0);
  const estimatedPnl = withCost.some((a) => a.connection.provider !== "ibkr");
  // The same 30 days, page currency and transfers as each account card's 1M view, so the cards add up to this.
  const since = addDays(today, -(RANGES.find((r) => r.value === "1M")?.days ?? 30));
  const changes = tracked.flatMap((a) => {
    const series = a.points.map((p) => ({ date: p.date, value: toPage(p.valueUsd) }));
    const change = changeSince(series, since);
    if (!change) return [];
    const start = { date: change.from, value: change.base }, end = series.at(-1)!;
    return [{ result: marketReturn(start, end, a.flows), base: returnBase(start, end, a.flows), from: change.from, to: end.date, unpriced: a.unpricedFlows }];
  });
  const month = combineReturns(changes);
  const unpricedFlows = changes.reduce((sum, c) => sum + c.unpriced, 0);
  const windows = new Set(changes.map((a) => `${a.from}|${a.to}`));
  const periodHint = changes.length < tracked.length ? "Some accounts have no history to compare yet" : windows.size > 1
    ? `Sum of the ${changes.length} accounts below, each over its own latest 30 days` : changes.length ? dayRangeLabel(changes[0].from, changes[0].to) : "History starts today";
  // The return stands as a recent figure only while some account's window ends within the last week (decision 10 of
  // .mobile-ux/R5-SPEC.md): a few days that ended weeks ago (accounts that stopped syncing) is "Not enough recent data",
  // at every width, not a figure labelled "30 days". The days it covers are named as they are (decision 15 of R4):
  // "30 days" only when that's about the window and it ends today, else "since Sep 2".
  const recent = recentWindow(changes, today, { accounts: tracked.length });
  const latestReturnDay = changes.map((c) => c.to).sort().at(-1);
  const returnSpan = recent ? spanWords(recent.from, recent.to, today, { days: 30, words: "30 days" }) : "30 days";
  const returnPartial = recent != null && (recent.partial || unpricedFlows > 0);

  // Visibility is independent of net-worth inclusion; pausing sync keeps the last positions visible.
  const positions = connections.flatMap((connection) =>
    connection.provider === "binance" ? binanceHoldingRows(connection.snapshot?.positions ?? []) : (connection.snapshot?.positions ?? [])
  );
  const all = computeNetWorth([], [], fx, connections.flatMap((c) => c.snapshot?.positions ?? []));
  // One small-amount rule at every width (portfolio-format.ts): two or more holdings worth under ₱50 fold away.
  const smallOnes = splitSmall(positions, (p) => positionWorth(p, fx), "PHP").small;
  const visible = positions.filter((p) => showSmall || !smallOnes.includes(p));
  const smallCount = showSmall ? 0 : smallOnes.length;
  const countClass = (c: AssetClass) => visible.filter((p) => p.assetClass === c).length;
  const classes = ASSET_CLASSES.filter((c) => countClass(c) > 0);
  const alloc = allocation(all.byClass);
  const notInNetWorth = connections.filter((c) => c.snapshot && !c.includeInNetWorth).map((c) => PROVIDER_META[c.provider].name);
  const netWorthPoints = netWorthHistory.map((s) => ({ date: s.snapshotDate, netWorth: s.netWorthPhp, byClass: s.byClass }));
  const needsLook = connections.filter((c) => c.snapshot && connectionStatus(c, now).attention).map((c) => PROVIDER_META[c.provider].name);

  // The headline figures' words and small print, for a desktop's tiles and a phone's headline (each gets its own copy).
  // Phones write estimates in whole pesos, so the phone's small print carries the exact figures; and they keep one
  // hedge on the hero, its "≈", with "latest known" (which accounts, the exact sum) behind its ⓘ.
  const valueLabel = needsLook.length > 0 ? "Portfolio value · latest known" : "Portfolio value";
  // So it can be reconciled with net worth on the Overview.
  const valueHint = notInNetWorth.length > 0 ? `Net worth leaves out ${listWords(notInNetWorth)}` : currency !== "USD" ? <Money value={valueUsd} currency="USD" /> : undefined;
  const valueDetail = () => <>
    {currency !== "USD" && <p>In US dollars: <Money value={valueUsd} currency="USD" />.</p>}
    {notInNetWorth.length > 0 && <p>{notInNetWorth.join(", ")} {notInNetWorth.length === 1 ? "counts" : "count"} here but not in net worth (your choice, in Accounts → Manage), so this can be more than net worth on the Overview.</p>}
    {needsLook.length > 0 && <p>{needsLook.join(", ")} {needsLook.length === 1 ? "isn't" : "aren't"} up to date, so {needsLook.length === 1 ? "its" : "their"} last known values are used. Exact sum: <Money value={toPage(valueUsd)} currency={currency} />.</p>}
  </>;
  const pnlPct = pnlUsd != null && costUsd > 0 ? pnlUsd / costUsd : null;
  const pnlDetail = (phone: boolean) => pnlUsd == null ? undefined : <>
    <p>Today&apos;s value of what you hold against what it cost{phone && <>: <Money value={toPage(pnlUsd)} currency={currency} signed /> on <Money value={toPage(costUsd)} currency={currency} /> of known cost</>}.</p>
    {missingCosts > 0 && <p>Leaves out {missingCosts} {missingCosts === 1 ? "holding" : "holdings"} worth <Money value={missingCostValue} />, with no known cost.</p>}
    {estimatedPnl && <p>Crypto costs are estimated from imported purchases (tap a coin under Holdings for how); IBKR reports its own.</p>}
  </>;
  const returnDetail = (phone: boolean) => month && recent ? <>
    <p>{phone ? "Return: what" : "What"} the investments did by themselves: the balance change minus money moved in or out, so the accounts below add up to it.</p>
    <p>{phone && <><Money value={month.market} currency={currency} signed /> · </>}Balance <Money value={month.change} currency={currency} signed /> · moved in or out <Money value={month.flows} currency={currency} signed /></p>
    {unpricedFlows > 0 && <p>{unpricedFlows} {unpricedFlows === 1 ? "transfer has" : "transfers have"} no price today and {unpricedFlows === 1 ? "is" : "are"} counted as gains.</p>}
    <p>{periodHint}</p>
  </> : month && latestReturnDay ? (
    <p>{phone ? "Return: no" : "No"} account has a balance saved in the last week (the latest is from {shortDayLabel(latestReturnDay)}), so there&apos;s no recent figure. It comes back once they sync.</p>
  ) : (
    <p>{phone ? "Return: it needs" : "It needs"} balances saved on two days; it starts with the next sync.</p>
  );

  const filterHref = (c: AssetClass | null, small = showSmall) => {
    const q = new URLSearchParams();
    if (c) q.set("class", c);
    if (small) q.set("small", "1");
    const s = q.toString();
    return s ? `/admin/holdings?${s}` : "/admin/holdings";
  };

  return (
    <>
      {/* Below lg Sync moves into the header of the accounts list, so the tabs sit in the same place on every Portfolio view. */}
      <PageHeader title="Portfolio">
        <span className="contents max-lg:hidden">
          <SyncConnectionsButton disabled={!connections.some((c) => c.enabled)} />
        </span>
      </PageHeader>
      <PortfolioSections />

      {/*
        Phones: the value is the page's hero; under it one figure qualifies it, profit / loss since bought, with what it
        leaves out in its meta, and the return demoted to a quiet line under a hairline with its real period named, or
        "Not enough recent data" when its window ended weeks ago (decision 10 of .mobile-ux/R5-SPEC.md). Out-of-date
        accounts make the value "≈"; which ones, and the exact sum, are behind the hero's ⓘ.
      */}
      <PhoneHeadline
        name="Portfolio summary"
        hero={{ label: "Portfolio value", value: <Money value={toPage(valueUsd)} currency={currency} estimate={needsLook.length > 0} />, hint: valueHint, detail: valueDetail() }}
        figure={{
          label: "Profit / loss since bought",
          value: pnlUsd == null ? <NoFigure label="No cost known yet" /> : <Money value={toPage(pnlUsd)} currency={currency} signed tone whole />,
          hint: pnlUsd == null ? (
            "No holding has a known cost yet"
          ) : (
            <MetaList items={[<Pct key="pct" value={pnlPct} tone />, missingCosts > 0 && "partial", missingCosts > 0 && `${missingCosts} ${missingCosts === 1 ? "holding" : "holdings"} without a cost`]} />
          ),
          detail: (
            <>
              {pnlDetail(true)}
              {returnDetail(true)}
            </>
          ),
          footer: (
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 type-meta">
              <span className="text-muted-foreground">Return · {returnSpan}</span>
              {month && recent ? (
                <MetaList
                  className="justify-end"
                  items={[<Money key="market" value={month.market} currency={currency} signed tone whole />, <Pct key="pct" value={month.pct} tone />, returnPartial && "partial"]}
                />
              ) : (
                <span className="text-muted-foreground">Not enough recent data</span>
              )}
            </p>
          ),
        }}
      />
      <div className="max-lg:hidden">
        <StatCards
          items={[
            {
              // Out-of-date accounts make it the latest known value, written like net worth: "≈", the exact sum in its ⓘ.
              label: valueLabel,
              value: <Money value={toPage(valueUsd)} currency={currency} estimate={needsLook.length > 0} />,
              hint: valueHint,
              detail: valueDetail(),
              primary: true,
            },
            {
              label: missingCosts > 0 && pnlUsd != null ? "Partial profit / loss" : estimatedPnl ? "Estimated profit / loss" : "Profit / loss",
              value: pnlUsd == null ? <NoFigure /> : <Money value={toPage(pnlUsd)} currency={currency} signed tone />,
              hint: pnlUsd == null ? "Needs a cost basis" : <><Pct value={pnlPct} tone /> on <Money value={toPage(costUsd)} currency={currency} /> known cost</>,
              detail: pnlDetail(false),
            },
            {
              // What the investments did by themselves: the balance change minus money moved in or out. A window that
              // ended weeks ago isn't "30 days": no figure, and the reason (every width).
              label: returnPartial ? "Return · 30 days, partial" : "Return · 30 days",
              value: month && recent ? <Money value={month.market} currency={currency} signed tone /> : <NoFigure />,
              hint: month && recent ? <><Pct value={month.pct} tone /> · transfers left out</> : month ? "Not enough recent data" : "History starts today",
              detail: returnDetail(false),
            },
          ]}
        />
      </div>

      <MissingFxAlert currencies={all.missingFx} />
      <ConnectedValuationNotice missingPrices={all.missingPrices} />

      {accounts.length === 0 ? (
        <div className="mb-6 max-lg:mb-4">
          <EmptyState title="No accounts yet">
            <Link href="/admin/connections" className="underline underline-offset-4">Connect Binance, IBKR or Hyperliquid</Link> and their performance shows up here after the first sync.
          </EmptyState>
        </div>
      ) : (
        <PortfolioAccounts accounts={accounts} currency={currency} today={today} action={<SyncConnectionsButton label="Sync all" disabled={!connections.some((c) => c.enabled)} />} />
      )}

      {/*
        Phones and tablets: what the accounts hold comes right after them, grouped by asset class (which is also the
        allocation, so no donut), then net worth over time: titled as the Overview's figure, not this page's, and opening
        on the Overview's span so the two pages tell the same story. From lg the page keeps its order: the chart, the
        allocation, then the table with its filters.
      */}
      <div className="mb-4 flex flex-col gap-4 lg:hidden">
        {accounts.length > 0 && <HoldingsList connections={connections} fx={fx} binanceCosts={binanceCosts} classes={alloc} />}
        <NetWorthHistory today={today} points={netWorthPoints} ranges={["1M", "3M", "1Y", "All"]} defaultRange="1M" description="Everything you own less debts, as on the Overview" />
      </div>

      <div className="max-lg:hidden">
        <div className="mb-6">
          <NetWorthHistory today={today} points={netWorthPoints} />
        </div>

        {alloc.length > 0 && (
          <div className="mb-6">
            <Panel title="Allocation">
              <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-2">
                <AllocationChart slices={alloc} />
                <ul className="flex flex-col gap-2 text-sm">
                  {alloc.map((a) => (
                    <li key={a.assetClass} className="flex items-center gap-2">
                      <Swatch color={ASSET_CLASS_META[a.assetClass].color} />
                      <span className="flex-1">{ASSET_CLASS_META[a.assetClass].plural}</span>
                      <span className="font-mono text-xs">
                        <Money value={a.value} />
                      </span>
                      <span className="w-12 text-right font-mono text-xs text-muted-foreground">
                        <Pct value={a.share} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <FilterLinks
            label="Filter by asset class"
            links={[
              { key: "all", label: `All · ${visible.length}`, href: filterHref(null), active: !filter },
              ...classes.map((c) => ({ key: c, label: `${ASSET_CLASS_META[c].plural} · ${countClass(c)}`, href: filterHref(c), active: filter === c })),
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <ConnectionStatus connections={connections} now={now} />
            {(showSmall || smallCount > 0) && (
              <Button asChild size="sm" variant={showSmall ? "default" : "outline"}>
                {/* The label names what the link does, so its state needs no extra announcement. */}
                <Link href={filterHref(filter, !showSmall)}>{showSmall ? "Hide small" : `Show small · ${smallCount}`}</Link>
              </Button>
            )}
          </div>
        </div>

        {visible.filter((p) => !filter || p.assetClass === filter).length === 0 ? (
          <EmptyState title={positions.length > 0 ? "No holdings match these filters" : "No holdings yet"}>
            {positions.length > 0 ? "Show small balances or choose All." : "Connect Binance, IBKR or Hyperliquid and your positions appear here after the first sync."}
          </EmptyState>
        ) : (
          <HoldingsTable connections={connections} fx={fx} filter={filter} showSmall={showSmall} binanceCosts={binanceCosts} />
        )}
      </div>

      {/*
        Credit for the prices and rates behind these values (CoinGecko's free API asks for it where its prices show). On a
        touchscreen each link's target reaches 44px tall without moving the line.
      */}
      <p className="mt-8 font-mono text-xs text-muted-foreground max-lg:mt-0 max-lg:type-meta">
        Crypto prices by{" "}
        <a className="relative underline underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3" href="https://www.coingecko.com/" target="_blank" rel="noopener noreferrer">
          CoinGecko
        </a>{" "}
        · FX by{" "}
        <a className="relative underline underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3" href="https://frankfurter.dev/" target="_blank" rel="noopener noreferrer">
          Frankfurter
        </a>{" "}
        (ECB)
      </p>
    </>
  );
}
