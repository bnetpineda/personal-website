import type { ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { Swatch } from "@/components/ui/swatch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { connectedHoldingMetrics, fxToPhp, type FxTable } from "@/lib/finance/calc";
import { ASSET_CLASS_META, type AssetClass } from "@/lib/finance/constants";
import { connectionStatus, PROVIDER_META, type ConnectionView } from "@/lib/finance/connections/meta";
import type { ConnectedPosition } from "@/lib/finance/connections/types";
import { formatQty } from "@/lib/finance/format";
import { binanceHoldingRows, type HoldingCost } from "@/lib/finance/imports/holding-costs";
import { BinanceCostDetails } from "./holding-cost-details";
import { formatUnits, holdingName, smallLabel, splitSmall } from "./portfolio-format";
import { GroupHeader } from "./portfolio-rows";
import { SmallAmounts } from "./small-amounts";
import { EmptyState, Money, NoFigure, Pct, PrivateFigure, TokenAmount } from "./ui";

/** One row of the table: a synced balance or position. */
interface Row {
  key: string;
  assetClass: AssetClass;
  valuePhp: number | null;
  title: ReactNode;
  /** The phone's name for it: the ticker first, as History names it ("ABC · Example 500 ETF"). */
  name: string;
  /** Where it is held (account or platform). */
  meta: string | null;
  /** null for cash, where the value already says it all. */
  quantity: string | null;
  /** The same, rounded for a phone (six significant digits at most), with its unit ("12.5 shares", "0.25 XYZ"). */
  units: string | null;
  value: () => ReactNode;
  /** The value in whole units, for a phone's list (at today's prices and rates, like the hero over it). */
  wholeValue: () => ReactNode;
  /** null for cash and positions without a cost. */
  pnl: (() => ReactNode) | null;
  /** The same in whole units, for a phone's list (null where the P/L is only known in a coin, or not at all). */
  wholePnl: (() => ReactNode) | null;
  pnlPct: number | null;
  /** Binance coins: tapping the row opens their cost and P/L details. */
  cost?: HoldingCost;
}

const dash = <span className="text-muted-foreground">—</span>;

/** What a quantity counts: a coin's own symbol, shares of a stock or ETF, units of anything else. */
function unitOf(p: Pick<ConnectedPosition, "assetClass" | "symbol">): string {
  if (p.assetClass === "crypto") return p.symbol;
  return p.assetClass === "stock" || p.assetClass === "etf" ? "shares" : "units";
}

function syncedRows(connection: ConnectionView, fx: FxTable, costs: Map<string, HoldingCost>): Row[] {
  const { provider, snapshot } = connection;
  const all = provider === "binance" ? binanceHoldingRows(snapshot?.positions ?? []) : snapshot?.positions ?? [];
  const usdRate = fxToPhp(fx, "USD");
  return all.map((p) => {
    const cash = p.assetClass === "cash";
    const cost = provider === "binance" ? costs.get(p.symbol) : undefined;
    const estimate = cost?.pnlEstimate;
    const metrics = connectedHoldingMetrics(p, fx);
    const pnl = metrics.pnlPhp ?? metrics.pnl;
    const valueIn = metrics.valuePhp == null ? p.currency : "PHP";
    return {
      key: `${provider}:${p.id}`,
      assetClass: p.assetClass,
      valuePhp: metrics.valuePhp,
      title: cost ? p.symbol : p.name,
      name: cost ? p.symbol : holdingName(p),
      meta: PROVIDER_META[provider].name,
      quantity: cash ? null : formatQty(p.quantity),
      units: cash ? null : `${formatUnits(p.quantity)} ${unitOf(p)}`,
      value: () => p.marketValue == null ? dash : <Money value={metrics.valuePhp ?? p.marketValue} currency={valueIn} />,
      wholeValue: () => p.marketValue == null ? dash : <Money value={metrics.valuePhp ?? p.marketValue} currency={valueIn} whole />,
      pnl: estimate ? () => (usdRate == null ? <TokenAmount value={estimate.pnl} currency="USDT" signed tone /> : <Money value={estimate.pnlUsd * usdRate} signed tone />) :
        !cash && pnl != null ? () => <Money value={pnl} currency={metrics.pnlPhp == null ? p.currency : "PHP"} signed tone /> : null,
      wholePnl: estimate ? (usdRate == null ? null : () => <Money value={estimate.pnlUsd * usdRate} signed tone whole />) :
        !cash && pnl != null ? () => <Money value={pnl} currency={metrics.pnlPhp == null ? p.currency : "PHP"} signed tone whole /> : null,
      pnlPct: estimate ? estimate.pnlPct : cash ? null : metrics.pnlPct,
      cost,
    };
  });
}

/** Only accounts that need attention; healthy ones stay out of the way. */
export function ConnectionStatus({ connections, now }: { connections: ConnectionView[]; now: Date }) {
  const problems = connections.flatMap((connection) => {
    const status = connectionStatus(connection, now);
    return status.attention ? [{ provider: connection.provider, problem: status.label }] : [];
  });
  if (!problems.length) return null;
  return <div className="flex flex-wrap gap-2">
    {problems.map(({ provider, problem }) => <Badge key={provider} asChild variant={/failed/i.test(problem) ? "failure" : "warning"}>
      <Link href="/admin/connections">{PROVIDER_META[provider].name}: {problem}</Link>
    </Badge>)}
  </div>;
}

/**
 * Every synced position's worth in pesos at today's rate, for the small-amount rule (portfolio-format.ts), which the
 * page's "Show small" count, the table and the phone's list share: two or more under ₱50 fold away.
 */
export function positionWorth(p: { marketValue: number | null; currency: string }, fx: FxTable): number | null {
  const rate = fxToPhp(fx, p.currency);
  return p.marketValue == null || rate == null ? null : p.marketValue * rate;
}

/** From lg: every synced holding in one table, largest first, filtered by the page's asset-class links. */
export function HoldingsTable({ connections, fx, filter, showSmall, binanceCosts }: {
  connections: ConnectionView[]; fx: FxTable; filter: AssetClass | null; showSmall: boolean; binanceCosts: HoldingCost[];
}) {
  const costs = new Map(binanceCosts.map((cost) => [cost.symbol, cost]));
  const all = connections.flatMap((connection) => syncedRows(connection, fx, costs));
  const { small } = splitSmall(all, (r) => r.valuePhp, "PHP");
  const rows = all
    .filter((r) => (!filter || r.assetClass === filter) && (showSmall || !small.includes(r)))
    .sort((a, b) => (b.valuePhp ?? -Infinity) - (a.valuePhp ?? -Infinity));
  if (!rows.length) return null;
  const summary = (row: Row) => <span className="flex items-center gap-3">
    <Swatch color={ASSET_CLASS_META[row.assetClass].color} />
    <span className="flex flex-col items-start">
      <span className="flex items-center gap-2 font-semibold">{row.title}</span>
      {row.meta && <span className="text-xs text-muted-foreground">{row.meta}</span>}
    </span>
  </span>;
  const lead = (row: Row) => row.cost ? <BinanceCostDetails cost={row.cost}>{summary(row)}</BinanceCostDetails> : summary(row);

  return <section aria-label="Holdings">
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Asset</TableHead>
            <TableHead className="text-right">Quantity</TableHead>
            <TableHead className="text-right">Value</TableHead>
            <TableHead className="text-right">P/L</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key} className={row.cost ? "relative" : undefined} data-synced-position={row.key}>
              <TableCell>{lead(row)}</TableCell>
              <TableCell className="text-right font-mono">{row.quantity == null ? dash : <PrivateFigure>{row.quantity}</PrivateFigure>}</TableCell>
              <TableCell className="text-right font-mono">{row.value()}</TableCell>
              <TableCell className="text-right font-mono">{row.pnl ? <span className="flex flex-col items-end">{row.pnl()}<span className="text-xs"><Pct value={row.pnlPct} tone /></span></span> : dash}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  </section>;
}

/**
 * Phones and tablets: everything the accounts hold, in one card right under them, so "where is my money?" is answered
 * on the second screen. Grouped by asset class, biggest first: each group's header is its colour, name, share of the
 * portfolio and total (the allocation, so phones need no donut), then its holdings, largest first. A row is the
 * holding's name (ticker first, as History names it), its units and account, and on the right its value in whole
 * pesos with its profit or loss since bought under it, "Cost unknown" when the broker gave none (the card says once
 * what the two figures are). Two or more balances under the small-amount threshold (₱50) fold into one row at the end. A Binance coin opens its cost sheet.
 */
export function HoldingsList({ connections, fx, binanceCosts, classes }: {
  connections: ConnectionView[];
  fx: FxTable;
  binanceCosts: HoldingCost[];
  /** Each asset class's value and share of everything held (the page's allocation), biggest first. */
  classes: { assetClass: AssetClass; value: number; share: number }[];
}) {
  const costs = new Map(binanceCosts.map((cost) => [cost.symbol, cost]));
  const rows = connections.flatMap((connection) => syncedRows(connection, fx, costs))
    .sort((a, b) => (b.valuePhp ?? -Infinity) - (a.valuePhp ?? -Infinity));
  const { shown, small } = splitSmall(rows, (r) => r.valuePhp, "PHP");
  // Classes in the allocation's order; one with no value there (all unpriced) still gets its group, last.
  const order = [...classes.map((c) => c.assetClass), ...new Set(shown.map((r) => r.assetClass))].filter((c, i, all) => all.indexOf(c) === i);
  const groups = order.map((assetClass) => ({ assetClass, rows: shown.filter((r) => r.assetClass === assetClass), share: classes.find((c) => c.assetClass === assetClass) })).filter((g) => g.rows.length > 0);

  const row = (r: Row) => (
    <Item key={r.key} size="row" variant={r.cost ? "interactive" : "default"} data-synced-position={r.key}>
      <ItemContent className="min-w-0">
        <ItemTitle>
          <span className="line-clamp-2">{r.cost ? <BinanceCostDetails cost={r.cost}>{r.name}</BinanceCostDetails> : r.name}</span>
        </ItemTitle>
        <ItemDescription clamp="none">
          <MetaList items={[r.units && <PrivateFigure>{r.units}</PrivateFigure>, r.meta, r.pnl == null && r.assetClass !== "cash" && "cost unknown"]} />
        </ItemDescription>
      </ItemContent>
      {/*
        Its value, then profit / loss since bought as every P/L line on the page reads ("amount · percent", like the
        account rows); no known cost is the one empty-figure dash, its reason in the meta line (decision 6 of R5).
      */}
      <span className="flex shrink-0 flex-col items-end font-mono text-sm max-lg:type-amount">
        {r.wholeValue()}
        {r.pnl != null ? (
          <span className="text-muted-foreground type-meta">
            {r.wholePnl && <>{r.wholePnl()} · </>}
            <Pct value={r.pnlPct} tone />
          </span>
        ) : r.assetClass !== "cash" && (
          <span className="type-meta">
            <NoFigure label="Cost unknown" />
          </span>
        )}
      </span>
    </Item>
  );

  return (
    <Card id="holdings" role="region" aria-labelledby="holdings-heading">
      <CardHeader>
        <CardTitle>
          <h2 id="holdings-heading">Holdings</h2>
        </CardTitle>
        {rows.length > 0 && <CardDescription>Value and profit / loss since bought</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {rows.length === 0 ? (
          <EmptyState size="sm" title="No holdings yet">Connect Binance, IBKR or Hyperliquid and your positions appear here after the first sync.</EmptyState>
        ) : (
          <>
            {groups.map((g) => (
              <section key={g.assetClass} aria-labelledby={`holdings-${g.assetClass}`}>
                <GroupHeader
                  id={`holdings-${g.assetClass}`}
                  label={ASSET_CLASS_META[g.assetClass].plural}
                  color={ASSET_CLASS_META[g.assetClass].color}
                  share={g.share?.share}
                  total={g.share ? <Money value={g.share.value} whole /> : undefined}
                />
                <ItemGroup>{g.rows.map(row)}</ItemGroup>
              </section>
            ))}
            {small.length > 0 && (
              <SmallAmounts
                summary={
                  <>
                    <span className="font-medium">{small.length} small balances</span>
                    <span className="text-muted-foreground"> · {smallLabel("PHP")}</span>
                  </>
                }
                total={<Money value={small.reduce((sum, r) => sum + (r.valuePhp ?? 0), 0)} whole />}
              >
                <ItemGroup aria-label="Small balances">{small.map(row)}</ItemGroup>
              </SmallAmounts>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
