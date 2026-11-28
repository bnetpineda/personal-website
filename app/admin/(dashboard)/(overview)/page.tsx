import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { ChevronRight, TriangleAlert } from "lucide-react";
import { MetaList } from "@/components/ui/meta-list";
import { RowLink } from "@/components/ui/row-link";
import { logError } from "@/lib/log";
import { cn } from "@/lib/utils";
import {
  SEARCH_LIMIT,
  getAccounts,
  getAiSummary,
  getCashFlows,
  getCategories,
  getCategoryTotals,
  getConnections,
  getDebts,
  getFx,
  getImportedIncome,
  getLastEntryDefaults,
  getLatestPortfolioSnapshots,
  getManualAccounts,
  getMonthBudgets,
  getMonthlyTotals,
  getPeriodTotals,
  getRecordedMonths,
  getRecurring,
  getSnapshotsSince,
  getStatementBalances,
  getStatementImports,
  getAutoTaught, getTeachGroups,
} from "@/lib/dal";
import { computeNetWorth, fxToPhp, holdingMetrics, monthBudget, monthlySeries, savingsRate } from "@/lib/finance/calc";
import type { CashFlowKind } from "@/lib/finance/constants";
import { PROVIDER_META, connectionStatus, includedPositions, isConnectionStale, needsNewCredentials } from "@/lib/finance/connections/meta";
import { dashboardMonth } from "@/lib/finance/dashboard";
import { MAX_SEARCH_PAGES, filterDatesLabel, isSearching, parseEntryFilters, searchPage } from "@/lib/finance/entry-filters";
import { addDays, addMonths, currentMonth, dayRangeLabel, daysBetween, isMonth, monthComparison, monthLabel, shortDayLabel, timeAgo, todayManila } from "@/lib/finance/dates";
import { missingBalanceProviders, missingStatementProviders } from "@/lib/finance/imports/coverage";
import { groupAlerts } from "@/lib/finance/notifications";
import { getNotifications } from "@/lib/finance/notifications-dal";
import { optionalRead } from "@/lib/finance/optional-read";
import { dueOccurrences } from "@/lib/finance/recurrence";
import { importedIncomeSince, repeatIncomeByMonth, repeatPayers, typicalIncome } from "@/lib/finance/repeat-income";
import { ensureTodaySnapshot } from "@/lib/finance/service";
import { env } from "@/lib/env";
import { statementPositions } from "@/lib/finance/statement-balances";
import { ActivityFeed, type ActivityEntry } from "../../_components/activity-feed";
import { AiSummaryPanel } from "../../_components/ai-summary";
import { AddEntry } from "../../_components/add-entry";
import { BudgetsForm } from "../../_components/budgets-form";
import type { FormCategory } from "../../_components/cash-flow-form";
import { CashFlowHistoryDetails } from "../../_components/cash-flow-history-details";
import { CategoryBreakdown, type BreakdownItem } from "../../_components/category-breakdown";
import { windowAnchor } from "../../_components/chart-span";
import { CashFlowChart, MiniBars, Sparkline, type MiniBar } from "../../_components/charts";
import { SyncConnectionsButton } from "../../_components/connection-controls";
import { AccountsPanel, CoverageBadge, KpiStrip, NeedsYou, type AccountRow, type InboxProps } from "../../_components/dashboard";
import { TERMS } from "../../_components/labels";
import { MonthNav } from "../../_components/month-nav";
import { dashboardHref, openingMonth } from "../../_components/nav";
import { changeSpan, chartSpan, distinctCategoryColors, netWaitNote, openingNote, staleBalancesLabel } from "../../_components/overview-format";
import { AdminHeader } from "../../_components/shell";
import { TIER_ICON } from "../../_components/status-label";
import { Money, Panel, Pct } from "../../_components/ui";

export const metadata: Metadata = {
  title: "Overview",
};
export const maxDuration = 120;

/**
 * A panel's own data may fail without taking the Overview down: that panel shows empty instead. The
 * money figures (balances, entries, totals, rates) stay required, so a wrong total never shows as a right one.
 */
const optional = <T, F>(label: string, read: Promise<T>, fallback: F) => optionalRead(`Overview ${label}`, read, fallback);

/** Type and category filters are in the URL too, but the client applies them (see useDashboardFilters). */
type Params = { month?: string; q?: string; kind?: string; category?: string; add?: string; from?: string; to?: string; min?: string; max?: string; account?: string; page?: string };

/** Out of date, drawn as it is everywhere an account's state shows (StatusLabel's stale icon). */
const StaleIcon = TIER_ICON.stale;

/** A statement balance older than this reads as out of date next to net worth. */
const STALE_BALANCE_DAYS = 40;
/** A value or debt balance typed in by hand this long ago is worth updating. */
const STALE_MANUAL_DAYS = 60;

/**
 * Everything on one screen: net worth and the month's numbers on top, then what needs you,
 * spending by category, the month's activity, accounts, what's coming and the 12-month trend.
 * Wide screens fit it into the viewport (panels scroll on their own); smaller ones stack it.
 * It renders its own header, which carries the month and the Sync / Add actions.
 */
export default async function OverviewPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const now = new Date();
  const today = todayManila(now);
  const current = currentMonth(now);
  const filters = parseEntryFilters(params);
  const q = filters.q;
  const searching = isSearching(filters);
  const page = searchPage(params);
  const recordedRows = await getRecordedMonths();
  const recordedMonths = [...new Set(recordedRows.map((r) => r.month))];
  const latest = openingMonth(recordedRows, current);
  // Opening with no month chosen lands on data: this month, or the latest one that has records.
  if (latest && !isMonth(params.month) && !searching) redirect(dashboardHref({ month: latest, kind: params.kind, category: params.category, add: params.add }));
  const month = isMonth(params.month) ? params.month : current;
  const comparison = monthComparison(month, today);

  const [
    connections,
    fx,
    snapshots,
    portfolio,
    monthly,
    entries,
    expenseTotals,
    incomeTotals,
    allCategories,
    accounts,
    recurring,
    received,
    balances,
    teach,
    autoTaught,
    statements,
    notifications,
    lastExpense,
    lastIncome,
    selectedPeriod,
    previousPeriod,
    manual,
    debts,
    monthBudgets,
    feedback,
  ] = await Promise.all([
    getConnections(),
    getFx(),
    getSnapshotsSince(addDays(today, -30)),
    getLatestPortfolioSnapshots(),
    getMonthlyTotals(month, 12),
    getCashFlows({ month, filters, limit: searching ? page * SEARCH_LIMIT : undefined }),
    getCategoryTotals("expense", month),
    getCategoryTotals("income", month),
    getCategories(),
    getAccounts(),
    optional("recurring", getRecurring(), []),
    optional("imported income", getImportedIncome(importedIncomeSince(today)), []),
    getStatementBalances(),
    optional("teach groups", getTeachGroups(), []),
    optional("auto-sorted payees", getAutoTaught(), []),
    optional("statement imports", getStatementImports(), {}),
    optional("notifications", getNotifications(), []),
    optional("last expense", getLastEntryDefaults("expense"), null),
    optional("last income", getLastEntryDefaults("income"), null),
    comparison?.monthToDate ? optional("period totals", getPeriodTotals(comparison.selected.start, comparison.selected.end), null) : null,
    comparison?.monthToDate ? optional("period totals", getPeriodTotals(comparison.previous.start, comparison.previous.end), null) : null,
    getManualAccounts(),
    getDebts(),
    optional("month budgets", getMonthBudgets(month), new Map<number, number | null>()),
    optional("AI feedback", getAiSummary(), null),
  ]);

  // Backfill today's history point after responding, in case the daily cron hasn't run yet.
  after(async () => {
    try {
      await ensureTodaySnapshot();
    } catch (err) {
      logError("ensureTodaySnapshot failed", err);
    }
  });

  const aiConfigured = Boolean(env.aiGatewayApiKey());
  // Two categories of a kind can share a palette colour; the later one is drawn in a shade of it, here and in the
  // sheets opened from here, so a dot always says which category it is.
  const dotColor = distinctCategoryColors(allCategories);
  const colorOf = (id: number, stored: string) => dotColor.get(id) ?? stored;
  const formCategories: Record<CashFlowKind, FormCategory[]> = { expense: [], income: [] };
  for (const c of allCategories) formCategories[c.kind].push({ id: c.id, name: c.name, color: colorOf(c.id, c.color), archived: c.archived });

  // ---- net worth, and how fresh each of its sources is ----
  const owned = manual.filter((h) => !h.archived);
  const owed = debts.filter((l) => !l.archived);
  const nw = computeNetWorth(owned, owed, fx, [...includedPositions(connections), ...statementPositions(balances)]);
  const missingBalances = missingBalanceProviders(statements, balances);
  // The change over about 30 days, from the saved day nearest their start (windowAnchor: after a stretch with nothing
  // saved, the first day saved inside them), the same day Portfolio's 1M chart starts on, so the two pages agree.
  const monthAgo = windowAnchor(snapshots.map((s) => ({ date: s.snapshotDate, value: s.netWorthPhp })), addDays(today, -30), today);
  const change = monthAgo ? nw.netWorthPhp - monthAgo.value : null;
  // The same span as the change beside it, ending in the live total, so the line and the figure can't disagree.
  const trendFrom = monthAgo?.date ?? addDays(today, -30);
  const trend = [
    ...snapshots.filter((s) => s.snapshotDate >= trendFrom && s.snapshotDate < today).map((s) => ({ date: s.snapshotDate, value: s.netWorthPhp })),
    { date: today, value: nw.netWorthPhp },
  ];
  const banks = [...new Set(balances.map((b) => b.provider))].map((provider) => {
    const mine = balances.filter((b) => b.provider === provider);
    return { provider, total: computeNetWorth([], [], fx, statementPositions(mine)), asOf: mine.map((b) => b.asOf).sort().at(-1)!, currencies: mine.map((b) => b.currency) };
  });
  const outOfDate = [
    ...connections
      .filter((c) => c.includeInNetWorth && c.snapshot && (c.error || isConnectionStale(c, now)))
      .map((c) => `${PROVIDER_META[c.provider].name} ${c.lastSyncedAt ? timeAgo(c.lastSyncedAt, now).replace(" ago", "") : "never synced"}`),
    ...banks.filter((b) => daysBetween(b.asOf, today) > STALE_BALANCE_DAYS).map((b) => `${PROVIDER_META[b.provider].name} ${shortDayLabel(b.asOf)}`),
    ...missingBalances.map((p) => `${PROVIDER_META[p].name} missing`),
    ...owned.filter((h) => daysBetween(todayManila(h.priceUpdatedAt ?? h.updatedAt), today) > STALE_MANUAL_DAYS).map((h) => `${h.name} ${shortDayLabel(todayManila(h.priceUpdatedAt ?? h.updatedAt))}`),
    ...owed.filter((l) => daysBetween(todayManila(l.updatedAt), today) > STALE_MANUAL_DAYS).map((l) => `${l.name} ${shortDayLabel(todayManila(l.updatedAt))}`),
  ];
  const excluded = connections.filter((c) => !c.includeInNetWorth && c.snapshot).map((c) => PROVIDER_META[c.provider].name);

  // ---- the selected month ----
  const series = monthlySeries(month, 12, monthly);
  const recordedSeries = series.map((p) => dashboardMonth(p, statements, current));
  const recorded = recordedSeries.at(-1)!;
  const [prev, thisMonth] = series.slice(-2);
  const missingStatements = recorded.missing;
  const missingPrevious = missingStatementProviders(statements, addMonths(month, -1));
  const provisional = recorded.incomplete;
  const coverageNote = missingStatements.length
    ? `${missingStatements.map((p) => PROVIDER_META[p].name).join(" and ")} statements are missing for ${monthLabel(month)}. Recorded totals are incomplete.`
    : month > current ? "Future month: only recorded entries are shown." : undefined;
  const rate = provisional || month > current ? null : savingsRate(thisMonth.income, thisMonth.expense);
  /** The month's largest category of a kind: what the tiles say while statements are still missing. */
  const largest = (k: CashFlowKind) => {
    const totals = k === "expense" ? expenseTotals : incomeTotals;
    const top = allCategories.filter((c) => c.kind === k && (totals.get(c.id) ?? 0) > 0).sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0))[0];
    return top ? `Largest: ${top.name}` : k === "expense" ? "No spending recorded" : "No income recorded";
  };
  /** Lower spending and higher income are improvements; the signed percentage still describes the change. */
  const compare = (kind: CashFlowKind) => {
    if (recorded[kind] == null) return "No recorded data";
    if (provisional) return "Incomplete records";
    if (!comparison || missingPrevious.length) return largest(kind);
    const before = (previousPeriod ?? prev)[kind];
    if (before <= 0) return largest(kind);
    const period = comparison.monthToDate ? dayRangeLabel(comparison.previous.start, addDays(comparison.previous.end, -1)) : monthLabel(addMonths(month, -1), "short");
    return (
      <span>
        <Pct value={((selectedPeriod ?? thisMonth)[kind] - before) / before} tone lowerIsBetter={kind === "expense"} /> vs {period}
      </span>
    );
  };
  /**
   * Phones: the line under Spent or Income. An incomplete month's figures stay in ink, and its card says "so far"
   * once instead of under each; a complete one compares with the month before.
   */
  const phoneCompare = (kind: CashFlowKind) => (recorded[kind] == null ? "Missing records" : provisional ? undefined : compare(kind));

  // Hourly work pays differently every month: each client's average month, with everyone's low and high.
  const payers = repeatPayers(received, current);
  const income = typicalIncome(fx, recurring, payers);
  const hasIncomeEstimate = income.sources > 0 && income.missing.length === 0;
  // Tile charts: each month the figure is drawn from (pay by month; the year up to the month on show).
  const bars = (points: { month: string; value: number | null; incomplete?: boolean }[]): MiniBar[] => points.map((p) => ({ key: p.month, label: monthLabel(p.month), value: p.value, incomplete: p.incomplete }));
  const lastSixClosed = Array.from({ length: 6 }, (_, i) => addMonths(current, i - 6));
  const payHistory = repeatIncomeByMonth(fx, payers, lastSixClosed).map((p) => {
    const recorded = dashboardMonth({ month: p.month, income: p.value, expense: 0, net: p.value }, statements, current);
    return { month: p.month, value: recorded.income, incomplete: recorded.incomplete };
  });
  // Read as a floor and a ceiling, so it's the months actually seen, not each payer's low added up.
  const paidMonths = payHistory.flatMap((p) => (p.value != null && p.value > 0 ? [p.value] : []));
  const range = paidMonths.length >= 2 ? { low: Math.min(...paidMonths) + income.fixed, high: Math.max(...paidMonths) + income.fixed } : { low: income.low, high: income.high };

  // ---- needs you ----
  const inbox: InboxProps = {
    groups: groupAlerts(notifications.filter((a) => !a.dismissed)),
    missingFx: [...new Set([...nw.missingFx, ...income.missing])],
    due: dueOccurrences(recurring, today),
    teach,
    autoTaught,
    today,
    categories: formCategories,
    accounts,
  };

  // ---- categories ----
  const breakdown = (k: CashFlowKind): BreakdownItem[] => {
    const totals = k === "expense" ? expenseTotals : incomeTotals;
    return allCategories
      .filter((c) => c.kind === k && ((totals.get(c.id) ?? 0) > 0 || (k === "expense" && !c.archived && (monthBudget(c, monthBudgets) ?? 0) > 0)))
      .map((c) => {
        const value = totals.get(c.id) ?? 0;
        return { id: c.id, label: c.name, color: colorOf(c.id, c.color), value: provisional && value === 0 ? null : value, budget: k === "expense" ? monthBudget(c, monthBudgets) : null };
      })
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  };
  // The Budgets sheet's form; By category makes the sheet and its buttons (on the client, like every trigger).
  const budgetsForm = (
    <BudgetsForm
      month={month}
      categories={allCategories
        .filter((c) => c.kind === "expense" && !c.archived)
        .map((c) => ({ id: c.id, name: c.name, budget: c.monthlyBudget, override: monthBudgets.has(c.id) ? (monthBudgets.get(c.id) ?? null) : undefined, spent: expenseTotals.get(c.id) ?? 0 }))}
    />
  );

  // ---- accounts: synced connections (each with its own sync), then banks by their latest statement ----
  const saved = new Map(portfolio.map((p) => [p.provider, p]));
  const accountRows: AccountRow[] = [
    ...connections.map((c): AccountRow => {
      // No badges here: a marker says a row needs a look, and the Needs you bell has the detail.
      const { label, attention } = connectionStatus(c, now);
      const synced = c.lastSyncedAt ? timeAgo(c.lastSyncedAt, now).replace(" ago", "") : "not synced";
      const status = `${label} · ${synced}`;
      const pnl = saved.get(c.provider);
      return {
        key: c.provider,
        name: PROVIDER_META[c.provider].name,
        href: `/admin/connections#${c.provider}`,
        description: status,
        attention,
        inNetWorth: c.includeInNetWorth,
        value: c.snapshot ? computeNetWorth([], [], fx, c.snapshot.positions).netWorthPhp : null,
        pnlPct: pnl?.pnlUsd != null && pnl.costUsd ? pnl.pnlUsd / pnl.costUsd : null,
        sync: c.error && needsNewCredentials(c.error) ? undefined : { provider: c.provider, disabled: !c.enabled || c.syncing },
      };
    }),
    ...banks.map((b): AccountRow => ({
      key: b.provider,
      name: PROVIDER_META[b.provider].name,
      href: `/admin/connections#${b.provider}`,
      description: `${daysBetween(b.asOf, today) > STALE_BALANCE_DAYS ? "Statement due" : "Statement"} · ${shortDayLabel(b.asOf)}`,
      inNetWorth: true,
      attention: daysBetween(b.asOf, today) > STALE_BALANCE_DAYS,
      value: b.total.netWorthPhp,
      pnlPct: null,
    })),
    ...missingBalances.map((provider): AccountRow => ({
      key: provider,
      name: PROVIDER_META[provider].name,
      href: `/admin/connections#${provider}`,
      description: "No balance yet: import a statement",
      inNetWorth: false,
      value: null,
      pnlPct: null,
    })),
    // Entered by hand: as current as their last edit, which the row says.
    ...owned.map((h): AccountRow => {
      const valuePhp = holdingMetrics(h, fx).valuePhp;
      const day = todayManila(h.priceUpdatedAt ?? h.updatedAt);
      return {
        key: `manual:${h.id}`,
        name: h.name,
        href: "/admin/connections#manual",
        description: `${daysBetween(day, today) > STALE_MANUAL_DAYS ? "Value due" : "Entered by hand"} · ${shortDayLabel(day)}`,
        attention: daysBetween(day, today) > STALE_MANUAL_DAYS,
        inNetWorth: true,
        value: valuePhp,
        pnlPct: null,
      };
    }),
    ...owed.map((l): AccountRow => {
      const rate = fxToPhp(fx, l.currency);
      const day = todayManila(l.updatedAt);
      return {
        key: `debt:${l.id}`,
        name: l.name,
        href: "/admin/connections#debts",
        description: `${daysBetween(day, today) > STALE_MANUAL_DAYS ? "Balance due" : "Debt"} · ${shortDayLabel(day)}`,
        attention: daysBetween(day, today) > STALE_MANUAL_DAYS,
        inNetWorth: true,
        value: rate == null ? null : -l.balance * rate,
        pnlPct: null,
      };
    }),
  ];

  // ---- activity ----
  const activity: ActivityEntry[] = entries.map((e) => ({
    id: e.id,
    kind: e.kind,
    occurredOn: e.occurredOn,
    description: e.description,
    categoryId: e.categoryId,
    categoryName: e.categoryName,
    categoryColor: colorOf(e.categoryId, e.categoryColor),
    account: e.account,
    notes: e.notes,
    amount: e.amount,
    currency: e.currency,
    amountPhp: e.amountPhp,
    recurringId: e.recurringId,
  }));
  const entryDefaults = (last: typeof lastExpense) => ({
    occurredOn: today,
    categoryId: last?.categoryId,
    account: last?.account,
    currency: last?.currency,
  });
  const lastRecordedMonth = monthly.filter((p) => p.month < month).map((p) => p.month).sort().at(-1);
  // Income and spending each on its own scale, months missing a statement hatched (decision 7 of .mobile-ux/R5-SPEC.md).
  const history = <CashFlowChart fill points={recordedSeries.map((p) => ({ label: monthLabel(p.month, "short"), income: p.income, expense: p.expense, incomplete: p.incomplete }))} />;
  const historyAction = <CashFlowHistoryDetails points={recordedSeries} month={month} />;
  // Phones draw only the months the records reach (a range named for what it covers, not "12 months" of blanks).
  const firstRecorded = recordedSeries.findIndex((p) => (p.income ?? 0) > 0 || (p.expense ?? 0) > 0);
  const phoneSeries = firstRecorded > 0 ? recordedSeries.slice(firstRecorded) : recordedSeries;
  const oneYear = new Set(phoneSeries.map((p) => p.month.slice(0, 4))).size === 1;
  const phoneHistory = phoneSeries.map((p) => ({ label: oneYear ? monthLabel(p.month, "short").split(" ")[0] : monthLabel(p.month, "short"), income: p.income, expense: p.expense, incomplete: p.incomplete }));
  // Said out loud whenever the month on show isn't this one because this one is empty.
  const openingLabel = latest === month && (
    <p role="status" className="order-last w-full font-mono text-xs text-muted-foreground max-lg:font-sans sm:order-none sm:w-auto">
      Latest month with income and spending<span className="xl:hidden"> · {monthLabel(current, "short")} isn&apos;t complete yet</span>
    </p>
  );
  // Phones: the same, precisely, in one line: what the later months are missing and which statements they wait for.
  const opening = latest === month ? openingNote(month, current, recordedRows, (m) => missingStatementProviders(statements, m).map((p) => PROVIDER_META[p].name)) : null;
  // The month's net, while a statement is missing: what it needs, as the control that says which and uploads them.
  const netNote = provisional ? netWaitNote(missingStatements.map((p) => PROVIDER_META[p].name), month > current) : TERMS.noData;
  // Phones: a search (or a month's whole list) is a screen of its own: the results under the app bar, nothing above them.
  const searchHides = searching ? "max-sm:hidden" : undefined;
  // Phones: the secondary sections are open (no card), between hairlines under their headers, lighter than the hero and
  // the month card above them (decision 8 of .mobile-ux/R5-SPEC.md); from lg the dashboard's panels as they were. The
  // rules sit on plain wrappers: By category's above and below it, then one above the column of cash flow and AI feedback,
  // and one between those two.
  const ruled = "max-lg:border-y max-lg:border-border/15 max-lg:py-4";
  const ruledAbove = "max-lg:border-t max-lg:border-border/15 max-lg:pt-4";
  // The month sheet's dots: a month recorded in full (income and spending, every statement in), or only partly.
  const completeMonths = recordedMonths.filter((m) => recordedRows.filter((r) => r.month === m).length === 2 && missingStatementProviders(statements, m).length === 0);

  return (
    <>
      {/* Below lg the app bar says "Overview" (the month is the month card's), Needs you joins the frame's icons and Add takes the bottom bar's centre. */}
      <AdminHeader
        wide
        searching={searching}
        title={<MonthNav month={month} current={current} recorded={recordedMonths} searching={searching} searchTitle={q ? "Search" : "Activity"} layout="bar" />}
        needsYou={<NeedsYou {...inbox} />}
        sync={<SyncConnectionsButton compact disabled={!connections.some((c) => c.enabled)} />}
        add={
          <AddEntry
            kind="expense"
            viewedMonth={month}
            categories={formCategories}
            accounts={accounts}
            defaults={{ expense: entryDefaults(lastExpense), income: entryDefaults(lastIncome) }}
          />
        }
      >
        <MonthNav month={month} current={current} recorded={recordedMonths} />
        <div className="hidden sm:block"><CoverageBadge missing={missingStatements} month={month} current={current} /></div>
        {openingLabel}
      </AdminHeader>

      <main id="main-content" tabIndex={-1} className="mx-auto mb-safe flex w-full max-w-screen-2xl flex-1 flex-col gap-3 px-4 pt-4 pb-4 max-lg:gap-4 xl:min-h-0">
        <h1 className="sr-only">Overview · {monthLabel(month)}</h1>
        <KpiStrip
          className={searchHides}
          period={monthLabel(month, "short")}
          // Phones: the month card is headed by the month (the button that opens the months, ‹ › beside it); opened on an
          // earlier month, it says so under the title and ends on the way to this month, with what the later months lack.
          month={{
            header: <MonthNav month={month} current={current} recorded={recordedMonths} complete={completeMonths} note={opening?.join(" · ")} layout="card" />,
            note: opening ? "Latest month with income and spending" : undefined,
            current: opening ? (
              <RowLink href={dashboardHref({ month: current, kind: params.kind, category: params.category })} divider description={<MetaList items={opening} />} className="mt-2">
                See {monthLabel(current).split(" ")[0]} so far
              </RowLink>
            ) : undefined,
          }}
          netWorth={{
            // Old balances don't earn "today" or centavos; the exact sum is one tap away, in the detail. Phones say "Net
            // worth" alone: the ≈ (a size down, so it doesn't compete with the digits) and the out-of-date line say the rest.
            label: outOfDate.length ? "Net worth · latest" : "Net worth today",
            // Phones: the hero is today's, the card under it the month's, so each says its time.
            compactLabel: "Net worth · today",
            value: outOfDate.length ? <><span className="max-sm:align-middle max-sm:text-xl">≈</span> <Money value={nw.netWorthPhp} compact /></> : <Money value={nw.netWorthPhp} />,
            detail: (
              <>
                <p>The latest synced balances, the most recent bank statement balances and the accounts you entered by hand, minus your debts{outOfDate.length > 0 && <>: exactly <Money value={nw.netWorthPhp} /></>}. It doesn&apos;t change with the month you&apos;re viewing.</p>
                {(owed.length > 0 || nw.liabilitiesPhp > 0) && <p>Owned <Money value={nw.assetsPhp} />, owed <Money value={nw.liabilitiesPhp} />.</p>}
                {change != null && <p>The change is since {shortDayLabel(trendFrom)}, the saved day nearest to 30 days ago (after a stretch with nothing saved, the first day saved since). It counts every peso in or out: pay, spending and deposits as well as market moves. For investments alone, see the Return on Portfolio. An account that hasn&apos;t synced can&apos;t add to it.</p>}
                {outOfDate.length > 0 && <div><p className="font-medium">Out of date or missing</p><ul className="list-inside list-disc">{outOfDate.map((source) => <li key={source}>{source}</li>)}</ul></div>}
                {excluded.length > 0 && <p>Left out of this total by your own setting: {excluded.join(", ")}. Change it in Accounts → Manage.</p>}
                <p><Link href="/admin/holdings#net-worth" className="underline underline-offset-4">Net worth over time</Link>, by month and by asset class.</p>
              </>
            ),
            // The 30-day change once there is that much history; then what in the total is out of date.
            // Phones keep two lines: the change and the day it counts from, with how long ago that was ("since Oct 4,
            // 8 weeks ago": Portfolio's chart names the same day), then how many balances are out of date (the Needs you
            // sheet's words and its stale icon, in ink on the lime) as a link to Accounts, where they're fixed (why that
            // day, what's left out, and that it counts all money in and out, are behind the ⓘ there).
            hint: (
              <>
                {change != null && (
                  <span>
                    <Money value={change} signed compact={outOfDate.length > 0} />{" "}
                    <span className="sm:hidden">{changeSpan(daysBetween(monthAgo!.date, today), shortDayLabel(monthAgo!.date))}</span>
                    <span className="max-sm:hidden">since {shortDayLabel(monthAgo!.date)}, all money in and out</span>
                  </span>
                )}
                {outOfDate.length > 0 ? (
                  <>
                    <span className="flex items-center gap-1 font-medium max-sm:hidden">
                      <TriangleAlert aria-hidden className="size-3 shrink-0" />
                      {outOfDate.length} {outOfDate.length === 1 ? "source" : "sources"} out of date or missing
                    </span>
                    <Link
                      href="/admin/connections"
                      className="relative flex w-fit items-center gap-1.5 rounded-sm font-medium text-primary-foreground underline decoration-2 underline-offset-4 outline-none after:absolute after:inset-x-0 after:-inset-y-3 focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
                    >
                      <StaleIcon aria-hidden className="size-4 shrink-0" />
                      {staleBalancesLabel(outOfDate.length)}
                      <ChevronRight aria-hidden className="-ml-0.5 size-4 shrink-0" />
                    </Link>
                  </>
                ) : (
                  change == null && <span>Tracked balances are current</span>
                )}
                {excluded.length > 0 && <span className="max-sm:hidden">Excludes {excluded.join(", ")}</span>}
              </>
            ),
          }}
          trend={trend.length >= 3 ? <><Sparkline points={trend} label="Net worth" /><p className="mt-1 font-mono text-xs opacity-70">Since {shortDayLabel(trendFrom)}</p></> : undefined}
          estimate={{
            label: "Estimated income",
            value: hasIncomeEstimate ? <Money value={income.average} /> : "—",
            chart: hasIncomeEstimate ? <MiniBars label="Historical pay" points={bars(payHistory)} reference={income.average} /> : undefined,
            historyLabel: "6-month pay history",
            // Phones: a line under recorded income, written as the estimate it is (≈, whole pesos, as on Recurring);
            // recorded figures keep their centavos. Its range and how it's made are behind the ⓘ.
            compactHint: hasIncomeEstimate ? (
              <>
                Typically <Money value={income.average} estimate /> a month
              </>
            ) : income.missing.length ? (
              "No income estimate: missing exchange rates"
            ) : (
              "No income estimate yet: it needs repeat payments or a schedule"
            ),
            compactDetail: (
              <>
                <p>
                  What your current payers each pay in an average month, added together, plus active income schedules, at today&apos;s exchange rates
                  {hasIncomeEstimate && <> ({income.sources} repeat {income.sources === 1 ? "source" : "sources"})</>}. A payer who started recently makes this higher than most past months.
                </p>
                {hasIncomeEstimate && (
                  <p>
                    A month has brought from <Money value={range.low} estimate /> to <Money value={range.high} estimate />: your lowest and highest paid months of the last six, plus fixed schedules. Those aren&apos;t limits.
                  </p>
                )}
                {income.missing.length > 0 && <p>Missing exchange rates: {income.missing.join(", ")}.</p>}
                <p>It&apos;s an estimate, not what {monthLabel(month)} recorded: that&apos;s the Income above it.</p>
              </>
            ),
            detail: (
              <>
                <p>What your current payers each pay in an average month, added together, plus active income schedules, at current exchange rates. A payer who started recently makes this higher than most past months.</p>
                <p>This is an estimate, not recorded earnings for {monthLabel(month)}.</p>
                <p>The low and high are your lowest and highest paid months of the last six, plus fixed schedules. They are not guaranteed limits.</p>
              </>
            ),
            hint: hasIncomeEstimate ? (
              <>
                <span>Per month · {income.sources} repeat {income.sources === 1 ? "source" : "sources"}</span>
                <span>Low <Money value={range.low} compact /> · high <Money value={range.high} compact /></span>
              </>
            ) : income.missing.length ? `Missing exchange rates: ${income.missing.join(", ")}` : "Needs repeat payments or a schedule",
          }}
          items={[
            {
              label: `Spent · ${monthLabel(month, "short")}`,
              // A month still missing a statement says its figures are so far, where they're read.
              shortLabel: provisional ? "Spent so far" : "Spent",
              unknown: recorded.expense == null,
              provisional,
              value: recorded.expense == null ? <span aria-label="No recorded spending data">—</span> : <Money value={recorded.expense} />,
              hint: compare("expense"),
              compactHint: phoneCompare("expense"),
              chart: <MiniBars label="Recorded spending" color="var(--foreground)" points={bars(recordedSeries.map((p) => ({ ...p, value: p.expense })))} highlight={month} />,
              historyLabel: "12-month history",
            },
            {
              label: `Income · ${monthLabel(month, "short")}`,
              shortLabel: provisional ? "Income so far" : "Income",
              unknown: recorded.income == null,
              provisional,
              value: recorded.income == null ? <span aria-label="No recorded income data">—</span> : <Money value={recorded.income} />,
              hint: compare("income"),
              compactHint: phoneCompare("income"),
              withEstimate: true,
              chart: <MiniBars label="Recorded income" points={bars(recordedSeries.map((p) => ({ ...p, value: p.income })))} highlight={month} />,
              historyLabel: "12-month history",
            },
            {
              label: `Net · ${monthLabel(month, "short")}`,
              shortLabel: "Net",
              // A net needs both sides: until every statement is in, it waits instead of showing a partial difference.
              unknown: recorded.net == null || provisional,
              provisional,
              // Phones say why it waits in the figure's own place, in words ("Waits for MariBank"; the month card's
              // "Statement due" says the rest), rather than a line of explanation under it.
              missing: netNote,
              missingAction: provisional && missingStatements.length > 0 ? <CoverageBadge look="status" label={netNote} missing={missingStatements} month={month} current={current} /> : undefined,
              compactHint:
                recorded.net == null ? "Missing records" : provisional ? undefined : rate != null ? <>Saved <Pct value={rate} />{month === current && " so far"}</> : "Income minus spending",
              value: recorded.net == null || provisional ? <span aria-label="Net unknown: incomplete records">—</span> : <Money value={recorded.net} signed tone />,
              chart: <MiniBars label="Recorded net" tone points={bars(recordedSeries.map((p) => ({ ...p, value: p.incomplete ? null : p.net })))} highlight={month} />,
              historyLabel: "12-month history",
              detail: (
                <>
                  <p>Income minus spending, from recorded entries only.</p>
                  <p>Amounts in other currencies are converted once, at the rate when they&apos;re recorded, so a closed month&apos;s total doesn&apos;t change with the exchange rate.</p>
                </>
              ),
              hint:
                recorded.net == null ? "Net unknown · missing records" : provisional ? "Waits for every statement" : rate != null ? (
                  <span>
                    Saved <Pct value={rate} />
                    {month === current && " so far"}
                  </span>
                ) : (
                  "Income minus spending"
                ),
            },
          ]}
        />

        {/*
          The same layout every month, so nothing moves when the month changes: Activity and history
          full-height, categories over accounts on the left. Smaller screens follow DOM order: categories,
          Activity, accounts, then history; phones (decision 16 of .mobile-ux/R4-SPEC.md) leave accounts to their
          tab, so after the hero and the month's card come a short category preview, a short activity preview,
          then cash flow and AI feedback, each an open section (decision 8 of R5-SPEC.md).
        */}
        <div className="grid grid-cols-1 gap-3 max-lg:gap-4 md:grid-cols-2 xl:min-h-0 xl:flex-1 xl:grid-cols-12 xl:grid-rows-9">
          <div className={cn("min-w-0 xl:col-span-3 xl:row-span-4 xl:min-h-0", ruled, searchHides)}>
            <CategoryBreakdown expense={breakdown("expense")} income={breakdown("income")} coverageNote={coverageNote} budgets={budgetsForm} sort={{ groups: teach, categories: formCategories }} />
          </div>
          <ActivityFeed
            className="min-w-0 scroll-mt-20 md:col-span-2 xl:col-span-6 xl:row-span-9 xl:min-h-0"
            entries={activity}
            search={searching ? { q, filters, dates: filterDatesLabel(filters), shown: entries.length, more: entries.length >= page * SEARCH_LIMIT && page < MAX_SEARCH_PAGES ? page + 1 : null } : null}
            month={month}
            current={current}
            coverageNote={coverageNote}
            lastRecordedMonth={lastRecordedMonth}
            today={today}
            categories={allCategories.map((c) => ({ id: c.id, kind: c.kind, name: c.name, color: colorOf(c.id, c.color), monthlyBudget: monthBudget(c, monthBudgets) }))}
            formCategories={formCategories}
            accounts={accounts}
            totals={{
              expense: recorded.expense,
              income: recorded.income,
              byCategory: Object.fromEntries([...expenseTotals, ...incomeTotals].map(([id, total]) => [id, provisional && total === 0 ? null : total])),
            }}
          />
          {/* Phones leave the accounts to the Accounts tab: the hero's out-of-date line is their one-line summary. */}
          <AccountsPanel rows={accountRows} className="min-w-0 max-sm:hidden xl:col-span-3 xl:col-start-1 xl:row-span-5 xl:row-start-5 xl:min-h-0" />
          {/*
            The right column: AI feedback takes the height its few lines need, so it never scrolls; the
            chart stretches into whatever is left.
          */}
          <div className={cn("flex min-w-0 flex-col gap-3 max-lg:gap-4 md:col-span-2 xl:col-span-3 xl:col-start-10 xl:row-span-9 xl:row-start-1 xl:min-h-0", ruledAbove, searchHides)}>
            <Panel fill flat scroll={false} title="Cash flow" action={historyAction} toolbar={<p className="text-xs text-muted-foreground max-lg:type-meta">12 months · recorded totals, each row on its own scale</p>} className="min-w-0 max-sm:hidden xl:min-h-40 xl:flex-1">
              {history}
            </Panel>
            {/*
              Phones: the months the records reach, named under the title; income and spending each on its own scale with
              their key under them, then the month-by-month sheet as the section's last row.
            */}
            <Panel fill flat scroll={false} title="Cash flow" description={`${chartSpan(phoneSeries.map((p) => p.month))} · recorded totals`} className="min-w-0 sm:hidden">
              <div className="flex flex-col gap-3">
                <CashFlowChart points={phoneHistory} />
                <CashFlowHistoryDetails row points={recordedSeries} month={month} />
              </div>
            </Panel>
            {/* Under the chart it reads: what the numbers above add up to, and what to do about them. When it was written,
                and from what, so its figures can be squared with the ones on screen. */}
            <div className={cn("min-w-0 shrink-0", ruledAbove)}>
              <AiSummaryPanel
                summary={feedback?.summary ?? null}
                written={feedback ? new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(feedback.createdAt) : null}
                updated={feedback ? timeAgo(feedback.createdAt, now) : null}
                model={feedback?.model ?? null}
                configured={aiConfigured}
                className="min-w-0"
              />
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
