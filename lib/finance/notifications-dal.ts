import "server-only";
import { cache } from "react";
import { and, eq, gte, lt, min, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { totalAmountPhp } from "@/lib/db/money";
import { accountConnections, cashFlows, categories, categoryBudgets, importedEntries, notificationDismissals, recurringCashFlows } from "@/lib/db/schema";
import { monthBudget } from "./calc";
import { statementCoverage } from "./imports/coverage";
import { loadStatementMonths } from "./imports/statement-months";
import { env } from "@/lib/env";
import { currentMonth, monthRange } from "./dates";
import { buildNotifications } from "./notifications";
import { loadDebtsDue, loadSpendingSignals } from "./anomalies-dal";
import { loadDailyRuns } from "./daily-runs";

/** The layout's badge, the Overview and Needs you all ask in one request; cache() runs the queries once. */
export const getNotifications = cache(async function getNotifications() {
  await requireAdmin();
  const month = currentMonth();
  const db = getDb(), { start, end } = monthRange(month);
  const e = importedEntries;
  const [connections, budgets, bills, dismissed, aiBacklog, months, overrides] = await Promise.all([
    db.select({
      provider: accountConnections.provider, enabled: accountConnections.enabled, lastSyncedAt: accountConnections.lastSyncedAt, lastAttemptAt: accountConnections.lastAttemptAt,
      error: accountConnections.error, credentialsExpireOn: accountConnections.credentialsExpireOn,
      historySyncedAt: accountConnections.historySyncedAt, historyError: accountConnections.historyError,
      asOf: sql<string | null>`json_extract(${accountConnections.snapshot}, '$.asOf')`,
    }).from(accountConnections),
    db.select({ id: categories.id, name: categories.name, budget: categories.monthlyBudget,
      spent: totalAmountPhp }).from(categories)
      .leftJoin(cashFlows, and(eq(cashFlows.categoryId, categories.id), eq(cashFlows.kind, "expense"), gte(cashFlows.occurredOn, start), lt(cashFlows.occurredOn, end)))
      // Every expense category: a month's own budget can apply where there's no default.
      .where(and(eq(categories.archived, false), eq(categories.kind, "expense")))
      .groupBy(categories.id),
    db.select({ id: recurringCashFlows.id, description: recurringCashFlows.description, nextOn: recurringCashFlows.nextOn, autoPost: recurringCashFlows.autoPost })
      .from(recurringCashFlows).where(and(eq(recurringCashFlows.paused, false), eq(recurringCashFlows.kind, "expense"))),
    db.select({ key: notificationDismissals.key }).from(notificationDismissals),
    env.aiGatewayApiKey() ? db.select({ waiting: sql<number>`count(*)`.mapWith(Number), oldest: min(e.occurredOn) }).from(e)
      .where(and(eq(e.status, "pending"), lt(e.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)))).then(([row]) => row?.oldest ? { waiting: row.waiting, oldest: row.oldest } : null)
      : Promise.resolve(null),
    loadStatementMonths(),
    db.select({ categoryId: categoryBudgets.categoryId, amount: categoryBudgets.amount }).from(categoryBudgets).where(eq(categoryBudgets.month, month)),
  ]);
  const keys = new Set(dismissed.map((d) => d.key));
  const own = new Map(overrides.map((o) => [o.categoryId, o.amount]));
  const budgeted = budgets.map((b) => ({ ...b, budget: monthBudget({ id: b.id, monthlyBudget: b.budget }, own) ?? 0 })).filter((b) => b.budget > 0);
  const withBudget = new Set(budgeted.map((b) => b.id));
  // Money alerts are extras: a failed read leaves them out rather than taking the account alerts with it.
  const [debts, spending, dailyRuns] = await Promise.all([
    loadDebtsDue().catch(() => []),
    loadSpendingSignals(month, budgets.map((b) => ({ id: b.id, name: b.name, spent: b.spent, budgeted: withBudget.has(b.id) }))).catch(() => undefined),
    loadDailyRuns().catch(() => []),
  ]);
  return buildNotifications({ connections: connections.map(({ asOf, ...connection }) => ({ ...connection, snapshot: asOf ? { asOf } : null })), budgets: budgeted, bills, aiBacklog, statements: statementCoverage(months), debts, spending, dailyRuns })
    .map((alert) => ({ ...alert, dismissed: keys.has(alert.key) }));
});
