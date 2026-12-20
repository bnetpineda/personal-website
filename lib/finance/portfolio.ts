import "server-only";
import { and, eq, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { getDb } from "@/lib/db";
import { accountConnections, importedEntries, investmentSyncs, portfolioSnapshots } from "@/lib/db/schema";
import { round2, type FxTable } from "./calc";
import { normalizeBinanceSnapshot } from "./connections/binance-positions";
import type { ConnectionSnapshot, SyncProvider } from "./connections/types";
import { holdingCosts, type HoldingCost } from "./imports/holding-costs";
import { readSpotFifo } from "./imports/spot-fifo";
import { accountTotals, navTotals, snapshotDay, type NavPoint } from "./performance";
import { loadFxTable } from "./service";
import { logError } from "@/lib/log";

/*
 * Portfolio history. No auth check here: shared by the cron route (CRON_SECRET) and by pages and
 * Server Actions, which call requireAdmin() first.
 */

/** Purchase cost estimates for the coins in a Binance snapshot, from imported Spot fills. */
export async function loadBinanceHoldingCosts(snapshot: ConnectionSnapshot | null): Promise<HoldingCost[]> {
  if (!snapshot?.accountKey) return holdingCosts(snapshot, [], []);
  const db = getDb();
  const accountKey = snapshot.accountKey;
  const e = importedEntries;
  const [prepared, other, jobs] = await Promise.all([
    readSpotFifo(accountKey, snapshot.asOf),
    // Only which coins had rewards, transfers or non-trade fees matters, not every daily Earn reward row.
    db.selectDistinct({ currency: e.currency }).from(e).where(and(eq(e.provider, "binance"), eq(e.accountKey, accountKey),
      isNull(e.trade), ne(e.status, "ignored"), lte(e.occurredOn, snapshot.asOf.slice(0, 10)),
      or(ne(e.kind, "fee"), sql`substr(${e.externalId}, 1, 5) <> 'spot:'`))),
    db.select({ accountKey: investmentSyncs.accountKey, scope: investmentSyncs.scope, completedAt: investmentSyncs.completedAt,
      lastSyncedAt: investmentSyncs.lastSyncedAt, error: investmentSyncs.error }).from(investmentSyncs).where(eq(investmentSyncs.accountKey, accountKey)),
  ]);
  return holdingCosts(snapshot, [], jobs, { ...prepared, otherActivity: new Set(other.map((row) => row.currency)) });
}

type PortfolioRow = typeof portfolioSnapshots.$inferInsert;

/**
 * One row per connected account for the day its saved balances describe. An account holding a currency
 * without an exchange rate is skipped rather than recorded short.
 */
export function portfolioRows(
  connections: readonly { provider: SyncProvider; snapshot: ConnectionSnapshot | null }[],
  fx: FxTable,
  binanceCosts: readonly HoldingCost[]
): PortfolioRow[] {
  return connections.flatMap(({ provider, snapshot }) => {
    if (!snapshot) return [];
    const totals = accountTotals(provider, snapshot.positions, fx, provider === "binance" ? binanceCosts : []);
    if (totals.missingFx.length) return [];
    const usd = (n: number | null) => (n == null ? null : round2(n));
    return [{ provider, snapshotDate: snapshotDay(provider, snapshot.asOf), valueUsd: round2(totals.valueUsd),
      costUsd: usd(totals.costUsd), pnlUsd: usd(totals.pnlUsd), source: "balances" as const, updatedAt: new Date() }];
  });
}

/** The rows that would change what's saved: a new day, other numbers, or a NAV fill that balances replace. */
export function changedPortfolioRows(rows: readonly PortfolioRow[], saved: readonly Pick<PortfolioRow, "provider" | "snapshotDate" | "valueUsd" | "costUsd" | "pnlUsd" | "source">[]): PortfolioRow[] {
  return rows.filter((row) => {
    const same = saved.find((s) => s.provider === row.provider && s.snapshotDate === row.snapshotDate);
    return !same || same.source !== row.source || same.valueUsd !== row.valueUsd || (same.costUsd ?? null) !== (row.costUsd ?? null) || (same.pnlUsd ?? null) !== (row.pnlUsd ?? null);
  });
}

/** Balance rows replace whatever their day held before, an IBKR NAV fill included. */
export async function savePortfolioRows(rows: PortfolioRow[]): Promise<void> {
  if (!rows.length) return;
  const db = getDb();
  // 12 rows x 7 columns stays under D1's 100 bound parameters per statement; all chunks
  // share one transactional batch.
  const statements: BatchItem<"sqlite">[] = [];
  for (let i = 0; i < rows.length; i += 12) {
    statements.push(db.insert(portfolioSnapshots).values(rows.slice(i, i + 12)).onConflictDoUpdate({
      target: [portfolioSnapshots.provider, portfolioSnapshots.snapshotDate],
      set: {
        valueUsd: sql`excluded.value_usd`,
        costUsd: sql`excluded.cost_usd`,
        pnlUsd: sql`excluded.pnl_usd`,
        source: sql`excluded.source`,
        updatedAt: sql`excluded.updated_at`,
      },
    }));
  }
  const [first, ...rest] = statements;
  await db.batch([first!, ...rest]);
}

/** Records every connected account's saved balances (not only those counted in net worth). */
export async function recordPortfolio(): Promise<void> {
  const [fx, rows] = await Promise.all([
    loadFxTable(),
    getDb().select({ provider: accountConnections.provider, snapshot: accountConnections.snapshot }).from(accountConnections),
  ]);
  const connections = rows.map((r) => ({ provider: r.provider, snapshot: r.provider === "binance" && r.snapshot ? normalizeBinanceSnapshot(r.snapshot) : r.snapshot }));
  const binance = connections.find((c) => c.provider === "binance")?.snapshot ?? null;
  await savePortfolioRows(portfolioRows(connections, fx, binance ? await loadBinanceHoldingCosts(binance) : []));
}

/** For after() and the cron: a history failure must never break the request that triggered it. */
export async function recordPortfolioQuietly(): Promise<void> {
  try {
    await recordPortfolio();
  } catch (err) {
    logError("portfolio snapshot failed", err);
  }
}

/**
 * The value a provider itself reports per day (IBKR's NAV, Hyperliquid's account value) fills the days before
 * balances were recorded. It never replaces a recorded day, so the chart keeps one way of valuing each day.
 * Returns how many days were added.
 */
export async function saveNav(provider: SyncProvider, points: readonly NavPoint[]): Promise<number> {
  if (!points.length) return 0;
  const days = navTotals(points, await loadFxTable());
  if (!days.length) return 0;
  const db = getDb();
  const values = days.map((d) => ({ provider, snapshotDate: d.date, valueUsd: round2(d.valueUsd), source: "nav" as const }));
  // 20 rows x 4 columns stays under D1's 100 bound parameters per statement; one batch for all.
  const statements = [];
  for (let i = 0; i < values.length; i += 20) {
    statements.push(db.insert(portfolioSnapshots)
      .values(values.slice(i, i + 20))
      .onConflictDoNothing()
      .returning({ date: portfolioSnapshots.snapshotDate }));
  }
  const [first, ...rest] = statements;
  const results = await db.batch([first, ...rest]);
  return results.reduce((n, rows) => n + rows.length, 0);
}
