import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Pause, Play, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { RowLink } from "@/components/ui/row-link";
import { Swatch } from "@/components/ui/swatch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  getAccounts,
  getCategories,
  getFx,
  getGoals,
  getImportedFlows,
  getManualAccounts,
  getMonthlyTotals,
  getRecurring,
  getStatementBalances,
  getStatementImports,
  type RecurringRow,
} from "@/lib/dal";
import { computeNetWorth, fxToPhp, monthlySeries, sumInPhp } from "@/lib/finance/calc";
import type { CashFlowKind } from "@/lib/finance/constants";
import { dashboardMonth } from "@/lib/finance/dashboard";
import { addDays, addMonths, dayLabel, fullDayLabel, shortDayLabel, todayManila } from "@/lib/finance/dates";
import { cashForecast, unscheduledSpending } from "@/lib/finance/forecast";
import { averageMonthlySpending } from "@/lib/finance/goals";
import { describeSchedule, dueOccurrences, monthlyEquivalent, upcomingOccurrences } from "@/lib/finance/recurrence";
import { importedIncomeSince, nextMonthSameDay, repeatPayers, subscriptions, typicalIncome, type RepeatPayer, type Subscription } from "@/lib/finance/repeat-income";
import { statementPositions } from "@/lib/finance/statement-balances";
import { cn } from "@/lib/utils";
import { deleteRecurring, setRecurringPaused } from "../../_actions/recurring";
import { CashForecastChart } from "../../_components/cash-forecast";
import type { FormCategory } from "../../_components/cash-flow-form";
import { DuePanel, OccurrenceList, nextLabel, whenLabel } from "../../_components/recurring";
import { RecurringForm, type RecurringDTO } from "../../_components/recurring-form";
import { EditableRow } from "../../_components/row-actions";
import { TERMS } from "../../_components/labels";
import { NoFigure, SectionCard, SummaryCard } from "../../_components/summary-card";
import { EmptyState, InfoNote, MissingFxAlert, Money, PageHeader, Panel, StatCards } from "../../_components/ui";
import { ForecastAnswer, ForecastPending, ForecastRow, fullMonths, pendingReason, roughly } from "./forecast-card";
import { ScheduleButton, ScheduleChargeButton, ScheduleChargeRow } from "./schedule-sheets";

/** How far ahead the cash forecast looks. */
const FORECAST_DAYS = 90;
/** The monthly date on or after `today`, stepping on from `day` a month at a time. */
function firstOnOrAfter(day: string, today: string): string {
  let next = day;
  while (next < today) next = nextMonthSameDay(next);
  return next;
}

/** Spending is averaged over this many closed months, as on Goals. */
const SPENDING_MONTHS = 6;

export const metadata: Metadata = {
  title: "Recurring",
};

function toDTO(r: RecurringRow): RecurringDTO {
  return {
    id: r.id,
    amount: r.amount,
    currency: r.currency,
    categoryId: r.categoryId,
    description: r.description,
    account: r.account,
    notes: r.notes,
    frequency: r.frequency,
    startOn: r.startOn,
    secondDay: r.secondDay,
    endOn: r.endOn,
    autoPost: r.autoPost,
  };
}

/** A phone list's figure column: the amount on the title's line, a muted second line under it (meta text). */
function RowFigure({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <span className="flex shrink-0 flex-col items-end self-start font-mono text-sm max-lg:type-amount">
      {children}
      {sub != null && <span className="text-muted-foreground type-meta">{sub}</span>}
    </span>
  );
}

/** An empty section on a phone: one quiet line, not a boxed empty state. */
function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/** A caveat inside a panel on a phone: an amber icon and a sentence, not a box inside the card. */
function Caveat({ title, children }: { title: string; children: ReactNode }) {
  return (
    <p className="flex gap-2 text-sm">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-text" />
      <span>
        <span className="font-semibold">{title}</span> <span className="text-muted-foreground">{children}</span>
      </span>
    </p>
  );
}

/** Server Actions run under the calling page's limit (⌘K can sync from any page); see lib/finance/deadline.ts. */
export const maxDuration = 120;

export default async function RecurringPage() {
  const today = todayManila();
  const current = today.slice(0, 7);
  const lastClosed = addMonths(current, -1);
  const [rows, incomeCategories, expenseCategories, accounts, fx, received, charged, monthly, statements, balances, manual, goals] = await Promise.all([
    getRecurring(),
    getCategories("income"),
    getCategories("expense"),
    getAccounts(),
    getFx(),
    getImportedFlows("income", importedIncomeSince(today)),
    // Card and bank payments only: exchange fees and trade commissions repeat too, but aren't subscriptions.
    getImportedFlows("expense", importedIncomeSince(today), ["payment"]),
    getMonthlyTotals(lastClosed, SPENDING_MONTHS),
    getStatementImports(),
    getStatementBalances(),
    getManualAccounts(),
    getGoals(),
  ]);

  const toForm = (list: typeof incomeCategories): FormCategory[] => list.map(({ id, name, color, archived }) => ({ id, name, color, archived }));
  const formCategories: Record<CashFlowKind, FormCategory[]> = { income: toForm(incomeCategories), expense: toForm(expenseCategories) };
  const categoriesFor = (kind: CashFlowKind) => formCategories[kind];

  const live = rows.filter((r) => !r.paused && r.nextOn != null);
  const perMonth = (kind: CashFlowKind) =>
    sumInPhp(fx, live.filter((r) => r.kind === kind).map((r) => ({ amount: monthlyEquivalent(r.amount, r.frequency), currency: r.currency })));
  const payers = repeatPayers(received, current);
  // The same estimate as the Overview, so the two pages never disagree about monthly income.
  const income = typicalIncome(fx, rows, payers);
  const scheduledExpenses = perMonth("expense");
  // Charges seen every month in imports, unless a schedule already covers them: they're fixed costs too.
  const subs = subscriptions(charged, current, rows.filter((r) => r.kind === "expense").map((r) => r.description));
  const subsMonthly = sumInPhp(fx, subs.map((s) => ({ amount: s.typical, currency: s.currency })));
  const expenses = { total: scheduledExpenses.total + subsMonthly.total, missing: [...scheduledExpenses.missing, ...subsMonthly.missing] };
  const hasFixed = live.some((r) => r.kind === "expense") || subs.length > 0;
  const scheduledCount = (kind: CashFlowKind) => live.filter((r) => r.kind === kind).length;

  const due = dueOccurrences(rows, today);
  const upcoming = upcomingOccurrences(rows, today, today, addDays(today, 30));

  // ---- where cash is heading ----
  // Cash you can spend: bank statement balances and cash accounts entered by hand (not exchange balances).
  const cashNow = computeNetWorth(manual.filter((h) => !h.archived && h.assetClass === "cash"), [], fx, statementPositions(balances));
  const hasCash = balances.length > 0 || manual.some((h) => !h.archived && h.assetClass === "cash");
  const spendingMonths = monthlySeries(lastClosed, SPENDING_MONTHS, monthly).map((p) => dashboardMonth(p, statements, current));
  const spending = averageMonthlySpending(spendingMonths);
  const forecastMissing = new Set<string>(cashNow.missingFx);
  const scheduled = upcomingOccurrences(rows, today, addDays(today, 1), addDays(today, FORECAST_DAYS)).flatMap(({ item, date }) => {
    const rate = fxToPhp(fx, item.currency);
    if (rate == null) {
      forecastMissing.add(item.currency);
      return [];
    }
    return [{ date, amountPhp: (item.kind === "expense" ? -1 : 1) * item.amount * rate }];
  });
  const importedPay = typicalIncome(fx, [], payers);
  for (const c of importedPay.missing) forecastMissing.add(c);
  const forecast = hasCash
    ? cashForecast({
        today,
        days: FORECAST_DAYS,
        cash: cashNow.byClass.cash ?? 0,
        scheduled,
        income: { low: importedPay.low, average: importedPay.average, high: importedPay.high },
        spending: unscheduledSpending(spending, scheduledExpenses.total),
      })
    : null;
  // Until two complete months of statements are in, spending can't come off and a projection would run high: the
  // card shows today's cash and what it waits for, never a line it knows is wrong (decision 15 of R4-SPEC.md).
  const incomplete = spending == null;
  const emergency = goals.find((g) => !g.archived && g.measure === "emergency_fund");
  const floor = emergency && spending ? emergency.target * spending : null;
  const dips = forecast && floor != null ? forecast.points.find((p) => p.low < floor) : undefined;
  const missingFx = [...new Set([...income.missing, ...expenses.missing, ...forecastMissing])];

  /** A PHP figure for an amount in another currency, or null without a rate (MissingFxAlert says so). */
  const inPhp = (amount: number, currency: string) => {
    const rate = fxToPhp(fx, currency);
    return rate == null ? null : amount * rate;
  };

  // From lg the page header holds both; on phones each list's own header has its one, named for what it adds.
  const addButton = (kind: CashFlowKind) => <ScheduleButton kind={kind} categories={categoriesFor(kind)} accounts={accounts} />;
  const phoneAddButton = (kind: CashFlowKind) => (
    <span className="lg:hidden">
      <ScheduleButton kind={kind} categories={categoriesFor(kind)} accounts={accounts} size="sm" />
    </span>
  );

  const scheduleRow = (r: RecurringRow, kind: CashFlowKind, phone: boolean) => {
    const status = r.paused ? "Paused" : r.nextOn == null ? "Ended" : null;
    const perMonthPhp = inPhp(monthlyEquivalent(r.amount, r.frequency), r.currency);
    return (
      <EditableRow
        key={r.id}
        size={phone ? "row" : undefined}
        name={r.description}
        editTitle={kind === "expense" ? "Edit recurring expense" : "Edit recurring income"}
        editForm={<RecurringForm kind={kind} categories={categoriesFor(kind)} accounts={accounts} item={toDTO(r)} />}
        actions={[
          r.paused
            ? { label: "Resume", icon: <Play />, run: setRecurringPaused.bind(null, r.id, false) }
            : { label: "Pause", icon: <Pause />, run: setRecurringPaused.bind(null, r.id, true) },
        ]}
        onDelete={deleteRecurring.bind(null, r.id)}
        deleteWarning="Entries it already added stay. Nothing new will be added."
        media={
          <ItemMedia>
            <Swatch color={r.categoryColor} />
          </ItemMedia>
        }
        aside={
          phone ? (
            // The amount as scheduled; under it, what it comes to a month in PHP when that differs (whole pesos at
            // today's rate: a conversion, not a second estimate).
            <RowFigure sub={perMonthPhp != null && (r.frequency !== "monthly" || r.currency !== "PHP") ? <><Money value={perMonthPhp} whole /> a month</> : undefined}>
              <Money value={r.amount} currency={r.currency} />
            </RowFigure>
          ) : (
            <span className="flex flex-col items-end font-mono text-sm">
              <Money value={r.amount} currency={r.currency} />
              {r.frequency !== "monthly" && (
                <span className="text-xs text-muted-foreground">
                  ≈ <Money value={monthlyEquivalent(r.amount, r.frequency)} currency={r.currency} />/mo
                </span>
              )}
            </span>
          )
        }
      >
        <ItemContent>
          <ItemTitle>
            {phone ? <span className="truncate">{r.description}</span> : r.description}
            {status && <Badge variant="outline">{status}</Badge>}
            {!status && !r.autoPost && <Badge variant="outline">Confirm</Badge>}
          </ItemTitle>
          {phone ? (
            <ItemDescription>
              <MetaList items={[describeSchedule(r), r.categoryName, !status && r.nextOn ? nextLabel(r.nextOn, today) : null]} />
            </ItemDescription>
          ) : (
            <ItemDescription>
              {[describeSchedule(r), r.categoryName, r.account, !status && r.nextOn ? `Next ${whenLabel(r.nextOn, today)}` : null]
                .filter(Boolean)
                .join(" · ")}
            </ItemDescription>
          )}
        </ItemContent>
      </EditableRow>
    );
  };

  /**
   * Pay that arrives through imports, as a phone list record: its monthly average in PHP (what the estimate adds up;
   * the card says once that these are averages), its own currency under it. The name truncates, never the day it was
   * last paid, and the meta line may take two lines.
   */
  const payerRow = (p: RepeatPayer) => {
    const php = inPhp(p.average, p.currency);
    return (
      <Item key={p.key} size="row">
        <ItemMedia>
          <Swatch color={p.categoryColor} />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>
            <span className="truncate">{p.name}</span>
          </ItemTitle>
          <ItemDescription>
            <MetaList items={[p.categoryName, `last paid ${shortDayLabel(p.lastOn)}`]} />
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          <RowFigure sub={php != null && p.currency !== "PHP" ? <Money value={p.average} currency={p.currency} whole /> : undefined}>
            {php != null ? <Money value={php} whole /> : <Money value={p.average} currency={p.currency} whole />}
          </RowFigure>
        </ItemActions>
      </Item>
    );
  };

  const list = (kind: CashFlowKind) => {
    const items = rows.filter((r) => r.kind === kind);
    const imported = kind === "income" ? payers : [];
    if (items.length === 0 && imported.length === 0) {
      return (
        <EmptyState title="Nothing yet">
          {kind === "expense" ? "Add rent, bills and subscriptions so they log themselves." : "Add your salary so it logs itself on payday."}
        </EmptyState>
      );
    }
    return (
      <ItemGroup>
        {items.map((r) => scheduleRow(r, kind, false))}
        {imported.map((p) => (
          <Item key={p.key}>
            <ItemMedia>
              <Swatch color={p.categoryColor} />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>
                {p.name}
                <Badge variant="outline">Imported</Badge>
              </ItemTitle>
              <ItemDescription>
                {[`${p.payments} payments`, p.categoryName, `Last ${dayLabel(p.lastOn)}`].join(" · ")}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <span className="flex flex-col items-end font-mono text-sm max-lg:type-amount">
                {/* The average is what the estimate adds up. */}
                <Money value={p.average} currency={p.currency} />
                <span className="text-xs text-muted-foreground max-lg:type-meta">
                  avg / mo · latest <Money value={p.monthly} currency={p.currency} />
                </span>
              </span>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
    );
  };

  /** Phones: calm two-line records; an empty list is one line, with its Schedule button in the header. */
  const phoneList = (kind: CashFlowKind) => {
    const items = rows.filter((r) => r.kind === kind);
    const imported = kind === "income" ? payers : [];
    if (items.length === 0 && imported.length === 0) {
      return (
        <EmptyLine>
          {kind === "income"
            ? "Nothing yet. Schedule a salary so it logs itself on payday; pay that repeats in your statements shows up here too."
            : subs.length > 0
              ? "Nothing scheduled. Charges your statements show every month are below."
              : "Nothing yet. Schedule rent and bills so they log themselves; card charges that repeat show up here too."}
        </EmptyLine>
      );
    }
    return (
      <ItemGroup>
        {items.map((r) => scheduleRow(r, kind, true))}
        {imported.map(payerRow)}
      </ItemGroup>
    );
  };

  /** What "Schedule this charge" starts from: the charge as the statements show it, asking before each one. */
  const chargeSheet = (s: Subscription) => ({
    name: s.name,
    categories: categoriesFor("expense"),
    accounts,
    defaults: {
      amount: s.typical,
      currency: s.currency,
      categoryId: s.categoryId ?? categoriesFor("expense")[0]?.id ?? 0,
      description: s.name,
      account: s.account ?? null,
      notes: null,
      frequency: "monthly" as const,
      // A past date would backfill charges the imports already have.
      startOn: firstOnOrAfter(s.nextOn, today),
      secondDay: null,
      endOn: null,
      autoPost: false,
    },
  });
  const subscriptionMeta = (s: Subscription) => [`${s.payments} charges`, s.categoryName, s.nextOn >= today ? `Next about ${shortDayLabel(s.nextOn)}` : `Last ${shortDayLabel(s.lastOn)}`];

  // The month card's lines of context, as fragments (MetaList) so a wrapped line never ends on a dot.
  const incomeHint = [scheduledCount("income") > 0 && `${scheduledCount("income")} scheduled`, payers.length > 0 && `${payers.length} repeat ${payers.length === 1 ? "payer" : "payers"}`].filter((part): part is string => Boolean(part));
  // Phones: said once over the income list, so no row needs "≈" or "a month"; one short line beside its button.
  const incomeNote = payers.length === 0 ? undefined : rows.some((r) => r.kind === "income") ? "Schedules and monthly averages" : "Monthly averages";
  const fixedHint = [scheduledCount("expense") > 0 && `${scheduledCount("expense")} scheduled`, subs.length > 0 && `${subs.length} seen every month`].filter((part): part is string => Boolean(part));

  // The small print of the forecast and of the charges seen every month: from lg "How this works" in each card's header;
  // on phones an ⓘ on the card's title line, like the month estimate's (one place for a card's small print).
  const forecastNote = (
    <>
      <p>It starts from the cash in your bank statements and the cash accounts you entered by hand. Exchange and broker balances aren&apos;t counted.</p>
      <p>Schedules land on their dates. Pay from imported payers and the rest of your spending are spread evenly over each month: spending is your average over the last {SPENDING_MONTHS} complete months, minus what schedules already cover.</p>
      <p>The band runs from the pace of your lowest-paid month to your highest. It&apos;s a projection, not a promise.</p>
      <p>It needs two full months of statements to know your spending, so until then only today&apos;s cash shows.</p>
      {floor != null && <p>The dashed line is your emergency fund goal: {emergency!.target} months of spending.</p>}
    </>
  );
  const chargesNote = (
    <>
      <p>Imported charges of about the same amount, about once a month, in at least two of the last six complete months. They count in fixed costs above.</p>
      <p>Make one a schedule to see it in the next 30 days. It asks before adding each charge, so when your statement import already has it, skip it.</p>
    </>
  );

  return (
    <>
      <PageHeader title="Recurring">
        <span className="contents max-lg:hidden">
          {addButton("income")}
          {addButton("expense")}
        </span>
      </PageHeader>

      <div className="max-lg:hidden">
        <StatCards
          items={[
            // With no fixed costs added, net would just repeat income and read like money left over.
            ...(hasFixed ? [{ label: "Estimated net / mo", value: <Money value={income.average - expenses.total} signed />, primary: true }] : []),
            { label: "Estimated income / mo", value: <Money value={income.average} />, primary: !hasFixed, hint: [live.some((r) => r.kind === "income") && `${live.filter((r) => r.kind === "income").length} scheduled`, payers.length > 0 && `${payers.length} from imports`].filter(Boolean).join(" · ") || "None yet" },
            {
              label: "Fixed costs per month",
              value: hasFixed ? <Money value={expenses.total} /> : "—",
              hint: hasFixed
                ? [live.some((r) => r.kind === "expense") && `${live.filter((r) => r.kind === "expense").length} scheduled`, subs.length > 0 && `${subs.length} seen every month`].filter(Boolean).join(" · ")
                : "None scheduled or seen in imports yet",
            },
          ]}
        />
      </div>

      {/* Phones: the month in one card, income less fixed costs: the page's headline estimates, written as the Overview writes the same income estimate (≈, whole pesos). */}
      <div className="mb-4 lg:hidden">
        <SummaryCard
          title="Per month"
          detail={
            <>
              <p>Income is each repeat payer&apos;s average month, plus active income schedules, at today&apos;s exchange rates. Pay that changes with your hours isn&apos;t scheduled, so the months you&apos;re paid less or more than this are normal.</p>
              <p>Fixed costs are your expense schedules plus card charges your statements show about once a month.</p>
            </>
          }
          rows={[
            {
              label: TERMS.income,
              hint: incomeHint.length > 0 ? <MetaList items={incomeHint} /> : "Nothing scheduled or repeating yet",
              value: income.sources > 0 ? <Money value={income.average} estimate /> : <NoFigure label="None yet" />,
              muted: income.sources === 0,
            },
            {
              label: "Fixed costs",
              hint: fixedHint.length > 0 ? <MetaList items={fixedHint} /> : "Nothing scheduled or seen in statements",
              value: hasFixed ? <Money value={expenses.total} estimate /> : <NoFigure label="None yet" />,
              muted: !hasFixed,
            },
            // With no fixed costs, "left over" would only repeat income.
            ...(hasFixed ? [{ label: "Left over", value: <Money value={income.average - expenses.total} signed estimate />, total: true }] : []),
          ]}
        />
      </div>

      <MissingFxAlert currencies={missingFx} />

      {due.length > 0 && (
        <div className="mb-6 max-lg:mb-4">
          <DuePanel due={due} today={today} categories={formCategories} accounts={accounts} />
        </div>
      )}

      <div className="mb-6 max-lg:mb-4">
        <Panel
          id="forecast"
          title={`Cash · next ${FORECAST_DAYS} days`}
          action={
            <>
              <span className="max-lg:hidden">
                <InfoNote title="How the forecast works">{forecastNote}</InfoNote>
              </span>
              <span className="lg:hidden">
                <InfoNote variant="icon" label="About the cash forecast" title="How the forecast works" align="end">
                  {forecastNote}
                </InfoNote>
              </span>
            </>
          }
          toolbar={
            forecast && !incomplete ? (
              <>
                <p className="text-xs text-muted-foreground max-lg:hidden">
                  Now <Money value={forecast.points[0].expected} compact /> · expected <Money value={forecast.end.expected} compact /> by {shortDayLabel(forecast.end.date)} · low <Money value={forecast.end.low} compact /> · high <Money value={forecast.end.high} compact />
                  {forecast.lowest.low < forecast.points[0].low && <> · lowest <Money value={forecast.lowest.low} compact /> on {shortDayLabel(forecast.lowest.date)}</>}
                </p>
                {/*
                  Phones: the answer the card is named for leads, in the largest figure on the card (rounded: it's a
                  projection), its likely range under it; today's cash and the lowest point are quieter rows.
                */}
                <dl className="flex flex-col divide-y divide-border/25 lg:hidden">
                  <ForecastAnswer
                    label={<MetaList items={[`In ${FORECAST_DAYS} days`, fullDayLabel(forecast.end.date)]} />}
                    range={
                      <>
                        Likely <Money value={roughly(forecast.end.low)} whole /> to <Money value={roughly(forecast.end.high)} whole />
                      </>
                    }
                  >
                    <Money value={roughly(forecast.end.expected)} estimate />
                  </ForecastAnswer>
                  <ForecastRow label="Cash now" hint="In your statements and cash accounts" emphasis="quiet">
                    <Money value={forecast.points[0].expected} whole />
                  </ForecastRow>
                  {forecast.lowest.low < forecast.points[0].low && (
                    <ForecastRow label="Lowest point" hint={`Around ${shortDayLabel(forecast.lowest.date)}, at your lowest-paid pace`} emphasis="quiet">
                      <Money value={roughly(forecast.lowest.low)} estimate />
                    </ForecastRow>
                  )}
                </dl>
              </>
            ) : undefined
          }
        >
          {!forecast ? (
            <EmptyState size="sm" title="No cash balance yet">Import a bank statement or add a cash account to see where your cash is heading.</EmptyState>
          ) : incomplete ? (
            // Every width: no line that only adds pay. It would climb with nothing taken off and read like a promise. The
            // card keeps today's cash (a fact) and says what the forecast waits for: on phones as a row with a dash, the
            // way every card writes a figure nobody has yet.
            <>
              <dl className="flex flex-col divide-y divide-border/25 lg:hidden">
                <ForecastRow label="Cash now" hint="In your statements and cash accounts">
                  <Money value={forecast.points[0].expected} whole />
                </ForecastRow>
                <ForecastRow label={`In ${FORECAST_DAYS} days`} hint={pendingReason(fullMonths(spendingMonths))}>
                  <NoFigure label="Not worked out yet" />
                </ForecastRow>
              </dl>
              <div className="flex flex-col gap-3 max-lg:hidden">
                <p className="text-xs text-muted-foreground">
                  Cash now <Money value={forecast.points[0].expected} compact /> · in your statements and cash accounts
                </p>
                <ForecastPending full={fullMonths(spendingMonths)} />
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              {dips && (
                <>
                  <Alert variant="warning" className="max-lg:hidden">
                    <AlertTitle>Cash may dip below your emergency fund</AlertTitle>
                    <AlertDescription>
                      At your lowest-paid months&apos; pace it falls under <Money value={floor!} compact /> around {dayLabel(dips.date)}.
                    </AlertDescription>
                  </Alert>
                  <div className="lg:hidden">
                    <Caveat title="Cash may dip below your emergency fund">
                      around {shortDayLabel(dips.date)}, at your lowest-paid months&apos; pace.
                    </Caveat>
                  </div>
                </>
              )}
              <CashForecastChart points={forecast.points} floor={floor} />
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 max-lg:gap-4 lg:grid-cols-5">
        <div className="flex flex-col gap-6 max-lg:gap-4 lg:col-span-3">
          {/* Phones: each list's header says what its figures are and holds its own "Schedule …" button. */}
          <SectionCard id="recurring-income" title={TERMS.income} description={incomeNote} action={phoneAddButton("income")}>
            <div className="lg:hidden">
              {phoneList("income")}
              {/* Tax is worked out from this income; its page is otherwise only in More. */}
              <RowLink href="/admin/tax" divider description="What it comes to in tax, and when to file">
                Tax estimate
              </RowLink>
            </div>
            <div className="max-lg:hidden">{list("income")}</div>
          </SectionCard>
          <SectionCard id="recurring-spending" title={TERMS.spending} action={phoneAddButton("expense")}>
            <div className="lg:hidden">{phoneList("expense")}</div>
            <div className="max-lg:hidden">{list("expense")}</div>
          </SectionCard>
        </div>
        <div className="flex flex-col gap-6 max-lg:gap-4 lg:col-span-2">
          {/* On a phone, with nothing scheduled at all, the lists above already say so. */}
          <div className={cn(rows.length === 0 && "max-lg:hidden")}>
            <Panel title="Next 30 days">
              <div className="lg:hidden">{upcoming.length === 0 ? <EmptyLine>Nothing due in the next 30 days.</EmptyLine> : <OccurrenceList items={upcoming} today={today} size="row" />}</div>
              <div className="max-lg:hidden">
                {upcoming.length === 0 ? <EmptyState title="Nothing scheduled">{payers.length > 0 && "Pay that arrives through imports isn't scheduled; it's counted in the estimate above."}</EmptyState> : <OccurrenceList items={upcoming} today={today} />}
              </div>
            </Panel>
          </div>
          {/* On a phone, until a charge repeats, Spending says where they'll show up. */}
          <div className={cn(subs.length === 0 && "max-lg:hidden")}>
            <Panel
              id="seen-every-month"
              title="Seen every month"
              action={
                <>
                  <span className="max-lg:hidden">
                    <InfoNote title="Charges that repeat">{chargesNote}</InfoNote>
                  </span>
                  <span className="lg:hidden">
                    <InfoNote variant="icon" label="About charges seen every month" title="Charges that repeat" align="end">
                      {chargesNote}
                    </InfoNote>
                  </span>
                </>
              }
            >
              {subs.length === 0 ? (
                <EmptyState size="sm" title="None spotted">Subscriptions paid by card show up here once two months of statements have them.</EmptyState>
              ) : (
                <>
                  {/* Phones: the row is the button; it opens "Schedule this charge". */}
                  <ItemGroup className="lg:hidden">
                    {subs.map((s) => (
                      <Item key={s.key} size="row" variant="interactive">
                        <ScheduleChargeRow {...chargeSheet(s)}>
                          <ItemMedia>
                            <Swatch color={s.categoryColor} />
                          </ItemMedia>
                          <ItemContent>
                            <ItemTitle>
                              <span className="truncate">{s.name}</span>
                            </ItemTitle>
                            <ItemDescription>
                              <MetaList items={subscriptionMeta(s)} />
                            </ItemDescription>
                          </ItemContent>
                          <RowFigure sub={s.currency !== "PHP" && inPhp(s.typical, s.currency) != null ? <Money value={inPhp(s.typical, s.currency)!} whole /> : undefined}>
                            <Money value={s.typical} currency={s.currency} />
                          </RowFigure>
                        </ScheduleChargeRow>
                      </Item>
                    ))}
                  </ItemGroup>
                  <ItemGroup className="max-lg:hidden">
                    {subs.map((s) => (
                      <Item key={s.key} size="sm">
                        <ItemMedia>
                          <Swatch color={s.categoryColor} />
                        </ItemMedia>
                        <ItemContent>
                          <ItemTitle>{s.name}</ItemTitle>
                          <ItemDescription>{subscriptionMeta(s).join(" · ")}</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <span className="font-mono text-sm max-lg:type-amount">
                            <Money value={s.typical} currency={s.currency} />
                          </span>
                          <ScheduleChargeButton {...chargeSheet(s)} />
                        </ItemActions>
                      </Item>
                    ))}
                  </ItemGroup>
                </>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
