import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RowLink } from "@/components/ui/row-link";
import { getGoals, getMonthlyTotals, getNetWorthNow, getSnapshots, getStatementImports } from "@/lib/dal";
import { monthlySeries } from "@/lib/finance/calc";
import { PROVIDER_META } from "@/lib/finance/connections/meta";
import { dashboardMonth } from "@/lib/finance/dashboard";
import { addDays, addMonths, currentMonth, fullDayLabel, todayManila } from "@/lib/finance/dates";
import { PACE_WINDOW_DAYS, averageMonthlySpending, goalPace, goalProgress, projectGoal, type GoalProjection } from "@/lib/finance/goals";
import { PortfolioSections } from "../../_components/admin-nav";
import { AddGoalButton, GoalList, type GoalDTO } from "../../_components/goals";
import { steadyWindow } from "../../_components/chart-span";
import { needsStatements } from "../../_components/labels";
import { InfoNote, Money, NoFigure, PageHeader, PrivateFigure, StatCards } from "../../_components/ui";

export const metadata: Metadata = { title: "Goals" };

/** Spending is averaged over this many closed months for the emergency fund. */
const SPENDING_MONTHS = 6;

/**
 * The projection in plain words, or null when there's nothing to say (reached, or a hand-tracked goal). `uneven`: the
 * last 90 days moved in jumps (a deposit, a sale, an account newly counted), so no pace is carried forward from them
 * (decision 15 of .mobile-ux/R4-SPEC.md) and the row says so instead of asking for more history.
 */
function paceLabel(p: GoalProjection, uneven: boolean): string | null {
  switch (p.status) {
    case "reached": return null;
    case "unknown": return p.reason.startsWith("A goal you update") ? null : uneven ? "Too uneven lately to say when, at the recent pace" : `At the recent pace: ${p.reason.toLowerCase()}`;
    case "not-closer": return "At the recent pace it isn't getting closer";
    case "too-far": return "At the recent pace it's more than 50 years away";
    case "on-pace": return `At the recent pace: around ${fullDayLabel(p.on)}${p.late === true ? ", after the date you set" : p.late === false ? ", in time" : ""}`;
  }
}

/** What you're saving towards, measured against live figures: net worth, cash, investments, or months of spending. */
/** Server Actions run under the calling page's limit (⌘K can sync from any page); see lib/finance/deadline.ts. */
export const maxDuration = 120;

export default async function GoalsPage() {
  const now = new Date();
  const today = todayManila(now);
  const current = currentMonth(now);
  const lastClosed = addMonths(current, -1);
  const [goals, nw, monthly, statements, snapshots] = await Promise.all([getGoals(), getNetWorthNow(), getMonthlyTotals(lastClosed, SPENDING_MONTHS), getStatementImports(), getSnapshots()]);
  // The daily net-worth history the pace is read from, with today's live figures as its last point.
  const since = addDays(today, -PACE_WINDOW_DAYS);
  const history = [
    ...snapshots.filter((s) => s.snapshotDate >= since && s.snapshotDate < today).map((s) => ({ date: s.snapshotDate, netWorth: s.netWorthPhp, assets: s.assetsPhp, cash: s.byClass.cash ?? 0 })),
    ...(nw.empty ? [] : [{ date: today, netWorth: nw.netWorthPhp, assets: nw.assetsPhp, cash: nw.byClass.cash ?? 0 }]),
  ];

  // Closed months only, and only those with complete statements, so a gap doesn't pass for a frugal month.
  const months = monthlySeries(lastClosed, SPENDING_MONTHS, monthly).map((p) => dashboardMonth(p, statements, current));
  const spending = averageMonthlySpending(months);
  // What keeps the average from being worked out: the banks whose statements are missing for those months.
  const missingBanks = [...new Set(months.flatMap((m) => m.missing))].map((p) => PROVIDER_META[p].name).sort();
  const known = !nw.empty;
  const cash = known ? (nw.byClass.cash ?? 0) : null;
  const figures = {
    netWorth: known ? nw.netWorthPhp : null,
    cash,
    investments: known ? nw.assetsPhp - (nw.byClass.cash ?? 0) : null,
    monthlySpending: spending,
  };
  // The daily series each measure's pace is read from; a pace only comes from a steady window of it.
  const seriesOf = (measure: GoalDTO["measure"]) => history.map((p) => ({ date: p.date, value: measure === "net_worth" ? p.netWorth : measure === "investments" ? p.assets - p.cash : p.cash }));
  const rows: GoalDTO[] = goals.map((g) => {
    const progress = goalProgress(g, figures, today);
    const uneven = g.measure !== "manual" && !steadyWindow(seriesOf(g.measure), today, PACE_WINDOW_DAYS);
    const projection = projectGoal(progress, uneven ? null : goalPace(g.measure, history, spending, today), today, g.targetOn, g.measure === "manual");
    return {
      id: g.id,
      name: g.name,
      measure: g.measure,
      target: g.target,
      saved: g.saved,
      targetOn: g.targetOn,
      archived: g.archived,
      progress,
      due: g.targetOn ? `by ${fullDayLabel(g.targetOn)}` : null,
      pace: paceLabel(projection, uneven),
    };
  });
  const runway = cash != null && spending ? cash / spending : null;

  // A function, so the desktop note and the phone's each get their own copy.
  const measured = () => (
    <>
      <p>Net worth, cash and investments are today&apos;s totals, the same as the Overview and Portfolio. Debts come off net worth only.</p>
      <p>The emergency fund divides your cash by your average monthly spending over the last {SPENDING_MONTHS} closed months, counting only months whose statements are all in.</p>
      <p>&ldquo;Save a month&rdquo; spreads what&apos;s left evenly until the goal&apos;s date. It doesn&apos;t count growth or interest.</p>
      <p>&ldquo;At the recent pace&rdquo; draws a straight line through the last {PACE_WINDOW_DAYS} days of daily history and carries it on to the target. Deposits, spending and market moves all count, so one big month moves it.</p>
    </>
  );

  // The banks whose statements the average waits on, in plain words ("Needs the A and B statements").
  const statementsNeeded = missingBanks.length > 0 ? needsStatements(missingBanks) : null;
  // Named, with the fix one tap away, when spending can't be averaged yet.
  const spendingGap = statementsNeeded ? (
    <>
      Shown once two full months of statements are in. {statementsNeeded}.
      {/* From lg the fix ends the sentence; on phones it is a text button on its own line, with a full-size target. */}
      <span className="max-lg:hidden">
        {" "}
        <Button asChild variant="link" size="inline">
          <Link href="/admin/connections">Upload statements</Link>
        </Button>
      </span>
      <span className="flex lg:hidden">
        <Button asChild variant="link" size="sm">
          <Link href="/admin/connections">Upload statements</Link>
        </Button>
      </span>
    </>
  ) : "Shown once two full months of statements are in";

  // Phones: the figures the emergency fund reads, as rows. A figure we don't have yet is a dash with when it shows in the
  // line under it (decision 6 of .mobile-ux/R5-SPEC.md); while spending can't be averaged, one row goes to the fix and
  // says which statements it needs (average spending joins once it's known).
  const runwayWords = runway == null ? null : `${runway.toLocaleString("en-PH", { maximumFractionDigits: 1 })} months`;
  const figure = "flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 first:pt-0 last:pb-0";
  const measures = (
    <div className="flex flex-col gap-1">
      <dl className="flex flex-col divide-y divide-border/15">
        <div className={figure}>
          <dt className="text-sm font-semibold">Cash runway</dt>
          <dd className="font-display text-xl tabular-nums">{runwayWords == null ? <NoFigure /> : <PrivateFigure>{runwayWords}</PrivateFigure>}</dd>
          <dd className="basis-full text-muted-foreground type-meta">
            {runway != null ? (
              <>
                Cash <Money value={cash!} compact /> over spending of <Money value={spending!} compact /> a month
              </>
            ) : spending == null ? (
              "Shown once two full months of statements are in"
            ) : (
              "Needs a cash balance"
            )}
          </dd>
        </div>
        {spending != null && (
          <div className={figure}>
            <dt className="text-sm font-semibold">Average spending</dt>
            <dd className="font-display text-xl tabular-nums">
              <Money value={spending} estimate />
            </dd>
            <dd className="basis-full text-muted-foreground type-meta">A month, over the last {SPENDING_MONTHS} complete months</dd>
          </div>
        )}
      </dl>
      {spending == null && statementsNeeded && (
        <RowLink href="/admin/connections" divider description={statementsNeeded}>
          Upload statements
        </RowLink>
      )}
    </div>
  );

  return (
    <>
      {/* Below lg New goal and How this works move under the tabs, so the tabs sit in the same place on every Portfolio view. */}
      <PageHeader title="Portfolio">
        <span className="contents max-lg:hidden">
          <AddGoalButton />
        </span>
      </PageHeader>
      <PortfolioSections />

      {/*
        Phones and tablets: the goals first, in one card that ends with its add button (where the thumb is) and carries
        "How goals are measured" as its ⓘ, so no row is spent on either above it. With none yet, the card says in one
        line what a goal can track (net worth and investments first: this is Portfolio) and leads with the suggested
        first goal as the lime action, an emergency fund, with New goal for anything else. Cash runway, which the
        emergency fund reads, follows in its own card either way.
      */}
      <div className="flex flex-col gap-4 lg:hidden">
        <Card role="region" aria-labelledby="goals-heading">
          <CardHeader>
            <CardTitle>
              <h2 id="goals-heading">Goals</h2>
            </CardTitle>
            {rows.length === 0 && <CardDescription>Targets for net worth, investments, cash or an emergency fund, tracked from your accounts.</CardDescription>}
            <CardAction>
              <InfoNote variant="icon" label="How goals are measured" title="How goals are measured" align="end">
                {measured()}
              </InfoNote>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {rows.length > 0 ? (
              <>
                <GoalList goals={rows} bare />
                <AddGoalButton wide variant="outline" />
              </>
            ) : (
              <>
                <AddGoalButton wide emergency />
                <AddGoalButton wide variant="outline" />
              </>
            )}
          </CardContent>
        </Card>
        <Card role="region" aria-label="Cash runway and average spending">
          <CardContent>{measures}</CardContent>
        </Card>
      </div>

      <div className="max-lg:hidden">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <InfoNote title="How goals are measured">{measured()}</InfoNote>
        </div>
        <StatCards
          items={[
            {
              label: "Cash runway",
              value: runway == null ? <NoFigure label="Not enough data" /> : <PrivateFigure>{`${runway.toLocaleString("en-PH", { maximumFractionDigits: 1 })} months`}</PrivateFigure>,
              primary: true,
              hint: runway == null ? (spending == null ? "Needs your average spending" : "Needs a cash balance") : <>Cash <Money value={cash!} compact /> over spending of <Money value={spending!} compact /> a month</>,
            },
            {
              label: "Average spending",
              value: spending == null ? <NoFigure label="Not enough data" /> : <Money value={spending} estimate />,
              hint: spending == null ? spendingGap : `A month, over the last ${SPENDING_MONTHS} complete months`,
            },
          ]}
        />
        <GoalList goals={rows} />
      </div>
    </>
  );
}
