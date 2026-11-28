"use client";

import { useContext, useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ASSET_CLASSES, ASSET_CLASS_META, type AssetClass } from "@/lib/finance/constants";
import { addDays, dayLabel, daysBetween, shortDayLabel } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/format";
import { projectLine, trendPerMonth } from "@/lib/finance/goals";
import { bigSteps, dateGaps, rangesFor, shortDay, shortRange, spanWords, steadyWindow, timeTicks, windowAnchor, type BigStep } from "./chart-span";
import { Masked, PrivacyHiddenContext, maskDigits } from "./privacy";
import { NetWorthDetails } from "./net-worth-details";
import { stableDayRange } from "./stable-dates";
import { EmptyState, Money, Panel, Pct, formatWhole } from "./ui";

export interface NetWorthPoint {
  date: string;
  netWorth: number;
  byClass: Partial<Record<AssetClass, number>>;
}

const RANGES = [
  // The Overview's span: its net-worth change is over the same 30 days, from the same saved day (windowAnchor).
  { value: "1M", days: 30, words: "30 days" },
  { value: "3M", days: 92, words: "3 months" },
  { value: "1Y", days: 366, words: "1 year" },
  { value: "All", days: 0, words: "" },
] as const;

type Range = (typeof RANGES)[number]["value"];
type View = "total" | "classes";

/** Up to this many saved days, each one is marked on the line; past it only the ones standing alone (and the last). */
const DOTS_UP_TO = 60;
/** At most this many big steps are listed under the chart (the largest, in date order). */
const STEPS_LISTED = 4;
const DAY_MS = 86_400_000;

/** What moved in a big step, in words: "stocks up ₱58,312", "debts up ₱57,000" (a debt entered or grown). */
function StepPart({ step }: { step: BigStep }) {
  if (!step.part) return null;
  const debts = step.part === "debts";
  const name = debts ? "debts" : (ASSET_CLASS_META[step.part as AssetClass]?.plural ?? step.part).toLowerCase();
  // Debts count against net worth: a debt that grew pulls the total down.
  const up = debts ? step.partChange < 0 : step.partChange > 0;
  return (
    <>
      {name} {up ? "up" : "down"} <Money value={Math.abs(step.partChange)} whole />
    </>
  );
}

/**
 * Net worth over months, from the daily snapshot, and what it was made of: each asset class stacked, so allocation
 * drift shows over time and not only as today's donut. It draws only what was saved (decision 15 of
 * .mobile-ux/R4-SPEC.md, decision 7 of R5-SPEC.md): straight lines between saved days, broken wherever a week or more
 * went unsaved (the stretch shaded, never bridged by a diagonal nobody observed); each saved day marked (a lone day
 * between gaps always), the latest one labelled with its value; big steps (a tenth of the usual level or more between
 * two saved days) dotted and listed with what moved most, so a jump from a debt entered or an account counted reads as
 * that, not as a gain; a range button only for spans the history covers; a window that starts near its own start (after
 * a long unsaved stretch, at the first day saved inside it), named as it really is; ticks on month starts; and the
 * dashed "at the recent pace" line only from a steady 90 days. The Overview's change uses the same window, so the two
 * pages name the same day.
 *
 * `ranges` and `defaultRange` choose the buttons (the desktop's 3M · 1Y · All; phones add 1M, the Overview's span, and
 * open on it so the two pages tell the same story). `description` is the panel's one line under its title.
 */
export function NetWorthHistory({ points, today, ranges = ["3M", "1Y", "All"], defaultRange = "1Y", description }: {
  points: NetWorthPoint[];
  today: string;
  ranges?: readonly Range[];
  defaultRange?: Range;
  description?: ReactNode;
}) {
  // "All" is always there: it is what every other range falls back to.
  const offered = rangesFor(RANGES.filter((r) => r.days === 0 || ranges.includes(r.value)), points.length ? daysBetween(points[0].date, today) : 0);
  const [chosen, setRange] = useState<Range>(defaultRange);
  const [view, setView] = useState<View>("total");
  const hidden = useContext(PrivacyHiddenContext);
  // A range the history doesn't cover shows everything (the same days), so the choice falls back to All.
  const range = offered.find((r) => r.value === chosen) ?? offered.at(-1)!;
  const last = points.at(-1);
  const anchor = last ? windowAnchor(points, range.days ? addDays(today, -range.days) : "", last.date) : null;
  const change = anchor && last ? { change: last.netWorth - anchor.netWorth, pct: anchor.netWorth > 0 ? (last.netWorth - anchor.netWorth) / anchor.netWorth : null, from: anchor.date } : null;
  const shown = anchor ? points.filter((p) => p.date >= anchor.date) : points;
  const span = change ? spanWords(change.from, shown.at(-1)!.date, today, range.days ? { days: range.days, words: range.words } : undefined) : "";
  const classes = ASSET_CLASSES.filter((c) => shown.some((p) => (p.byClass[c] ?? 0) > 0));
  const config = {
    // Ink, so the line reads on paper in both themes (lime on paper is 1.5:1).
    netWorth: { label: "Net worth", color: "var(--foreground)" },
    projected: { label: "At the recent pace", color: "var(--foreground)" },
    ...Object.fromEntries(classes.map((c) => [c, { label: ASSET_CLASS_META[c].plural, color: ASSET_CLASS_META[c].color }])),
  } satisfies ChartConfig;

  // Where the total heads if the last 90 days' pace holds, drawn on from the latest point, but only when those 90
  // days were steady: a pace read across one big move would only carry that move on.
  const series = points.map((p) => ({ date: p.date, value: p.netWorth }));
  const pace = last && steadyWindow(series, last.date) ? trendPerMonth(series, last.date) : null;
  // Ahead by half the span on show (a month at least, three at most), so history keeps most of the chart.
  const spanDays = shown.length ? daysBetween(shown[0].date, shown.at(-1)!.date) : 0;
  const ahead = Math.min(92, Math.max(30, Math.round(spanDays / 2)));
  const projection = view === "total" && last && pace != null ? projectLine(last.netWorth, pace, last.date, ahead).slice(1) : [];

  // A week or more unsaved breaks the line: an empty point in the middle of the stretch (Recharts stops the line at
  // it) and the stretch shaded. The big steps, each with what moved: every asset class, and debts as what they take off.
  const gaps = dateGaps(shown.map((p) => p.date));
  const steps = bigSteps(
    shown.map((p) => {
      const assets = Object.values(p.byClass).reduce((sum, v) => sum + (v ?? 0), 0);
      return { date: p.date, value: p.netWorth, parts: { ...p.byClass, debts: p.netWorth - assets } };
    })
  );
  const listed = [...steps].sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, STEPS_LISTED).sort((a, b) => a.date.localeCompare(b.date));
  const empty = Object.fromEntries(["netWorth", ...classes].map((key) => [key, null]));
  const data = [
    ...shown.flatMap((p, i) => {
      const point = { date: p.date, time: Date.parse(p.date), netWorth: p.netWorth as number | null, projected: projection.length && p === last ? p.netWorth : undefined, ...Object.fromEntries(classes.map((c) => [c, p.byClass[c] ?? 0])) };
      const next = shown[i + 1];
      if (!next || !gaps.some((g) => g.from === p.date)) return [point];
      return [point, { date: "", time: (Date.parse(p.date) + Date.parse(next.date)) / 2, ...empty }];
    }),
    ...projection.map((p) => ({ date: p.date, time: Date.parse(p.date), projected: p.value })),
  ];
  const first = data[0]?.time ?? 0;
  const end = data.at(-1)?.time ?? 0;
  const axis = timeTicks(first, end);
  const tick = (v: number) => (hidden ? maskDigits(formatMoney(v, "PHP", { compact: true })) : formatMoney(v, "PHP", { compact: true }));
  // A saved day standing alone between two gaps is only a dot: it's always marked, like the latest one.
  const alone = new Set(shown.filter((p, i) => (i === 0 || gaps.some((g) => g.to === p.date)) && (i === shown.length - 1 || gaps.some((g) => g.from === p.date))).map((p) => p.date));
  const prev = shown.at(-2);
  const latestLabel = last ? (hidden ? maskDigits(formatWhole(last.netWorth, "PHP")) : formatWhole(last.netWorth, "PHP")) : "";
  const rangeSwitch = offered.length > 1 && (
    <ToggleGroup type="single" variant="outline" size="sm" value={range.value} onValueChange={(v) => v && setRange(v as Range)} aria-label="Range">
      {offered.map((r) => (
        <ToggleGroupItem key={r.value} value={r.value}>
          {r.value}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  return (
    <Panel
      id="net-worth"
      title="Net worth over time"
      description={description}
      action={
        // Phones: one row that never wraps (shorter words, the month-by-month sheet under the chart instead).
        <div className="flex flex-wrap items-center gap-2 max-lg:flex-nowrap">
          {shown.length >= 2 && (
            <span className="contents max-lg:hidden">
              <NetWorthDetails points={shown} classes={classes} />
            </span>
          )}
          <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => v && setView(v as View)} aria-label="Show">
            <ToggleGroupItem value="total">Total</ToggleGroupItem>
            <ToggleGroupItem value="classes">
              <span className="max-lg:hidden">By asset class</span>
              <span className="lg:hidden">By class</span>
            </ToggleGroupItem>
          </ToggleGroup>
          {rangeSwitch}
        </div>
      }
      toolbar={
        change ? (
          <>
            <p className="text-xs text-muted-foreground max-lg:hidden">
              <Money value={change.change} signed /> (<Pct value={change.pct} />) {stableDayRange(change.from, shown.at(-1)!.date)} · includes deposits and spending, not only market moves
              {view === "classes" && " · assets only, before debts"}
              {projection.length > 0 && (
                <>
                  {" · "}dashed: <Money value={projection.at(-1)!.value} compact /> by {shortDayLabel(projection.at(-1)!.date)} if the last 90 days&apos; pace holds
                </>
              )}
            </p>
            {/* Phones: the change and the span it really covers on one line; what the stack leaves out only when it's shown. */}
            <div className="flex flex-col gap-0.5 lg:hidden">
              <p className="text-sm">
                <span className="font-semibold tabular-nums">
                  <Money value={change.change} signed whole />
                </span>{" "}
                <span className="text-muted-foreground">
                  (<Pct value={change.pct} />) {span}
                </span>
              </p>
              {view === "classes" && <p className="text-muted-foreground type-meta">Assets only, before debts</p>}
            </div>
          </>
        ) : undefined
      }
    >
      {shown.length < 2 ? (
        <EmptyState size="sm" title="Building history">A point is saved every day; the chart starts after the second.</EmptyState>
      ) : (
        <div className="transition group-data-[private=true]/shell:blur-sm">
          <ChartContainer config={config} className="aspect-auto h-64 w-full">
            <AreaChart aria-label={`${view === "total" ? "Net worth history" : "Assets by class history"}, ${span}${gaps.length ? `, with ${gaps.length} ${gaps.length === 1 ? "stretch" : "stretches"} not saved` : ""}`} data={data} margin={{ top: 24, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="time" type="number" scale="time" domain={[first, end]} ticks={axis.ticks} interval={0} tickLine={false} axisLine={false} tickMargin={8} tickFormatter={axis.label} />
              <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={tick} domain={view === "total" ? ["auto", "auto"] : [0, "auto"]} />
              {gaps.map((g) => {
                const from = Date.parse(g.from), to = Date.parse(g.to);
                return (
                  <ReferenceArea
                    key={g.from}
                    x1={from + DAY_MS / 2}
                    x2={to - DAY_MS / 2}
                    fill="var(--muted-foreground)"
                    fillOpacity={0.1}
                    strokeOpacity={0}
                    // Named in the shaded stretch when there's room for the words; the key under the chart says it either way.
                    label={to - from >= (end - first) / 4 ? { value: "Not saved", position: "insideTop", className: "fill-muted-foreground" } : undefined}
                  />
                );
              })}
              {listed.map((s) => (
                <ReferenceLine key={s.date} x={Date.parse(s.date)} stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="2 3" />
              ))}
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(_label, payload) => dayLabel(String(payload?.[0]?.payload?.date ?? ""))}
                    formatter={(value, name) => (
                      <div className="flex w-full items-center justify-between gap-4">
                        <span className="text-muted-foreground">{config[String(name) as keyof typeof config]?.label ?? String(name)}</span>
                        <span className="font-mono tabular-nums"><Masked text={formatMoney(Number(value))} /></span>
                      </div>
                    )}
                  />
                }
              />
              {view === "total" ? (
                // A line: the axis doesn't start at zero, so a fill would exaggerate the moves. Straight between saved
                // days, broken across unsaved weeks; each saved day a dot ringed in the card's colour so it stands off
                // the line, and the latest a size up with its value beside it.
                <>
                  <Area
                    dataKey="netWorth"
                    type="linear"
                    fill="none"
                    stroke="var(--color-netWorth)"
                    strokeWidth={3}
                    isAnimationActive={false}
                    dot={(props: { index?: number; cx?: number; cy?: number; payload?: { date?: string } }) => {
                      const { index = 0, cx, cy, payload } = props;
                      const day = payload?.date ?? "";
                      if (!day || cx == null || cy == null || !Number.isFinite(cx) || !Number.isFinite(cy)) return <g key={index} />;
                      const latest = day === last?.date;
                      if (!latest && shown.length > DOTS_UP_TO && !alone.has(day)) return <g key={index} />;
                      // The value sits above the dot, or under it when the line comes down to it (so it isn't on the line).
                      const below = prev != null && last != null && prev.netWorth > last.netWorth;
                      return (
                        <g key={index}>
                          <circle cx={cx} cy={cy} r={latest ? 5.5 : 4} fill="var(--color-netWorth)" stroke="var(--card)" strokeWidth={2} />
                          {latest && (
                            <text x={cx - 9} y={below ? cy + 19 : cy - 11} textAnchor="end" className="fill-foreground font-mono text-xs font-bold">
                              {latestLabel}
                            </text>
                          )}
                        </g>
                      );
                    }}
                  />
                  {projection.length > 0 && <Area dataKey="projected" type="linear" fill="none" stroke="var(--color-projected)" strokeWidth={2} strokeDasharray="6 4" connectNulls isAnimationActive={false} />}
                </>
              ) : (
                classes.map((c) => <Area key={c} dataKey={c} type="linear" stackId="classes" fill={`var(--color-${c})`} fillOpacity={0.6} stroke={`var(--color-${c})`} isAnimationActive={false} />)
              )}
              {view === "classes" && <ChartLegend content={<ChartLegendContent />} />}
            </AreaChart>
          </ChartContainer>
        </div>
      )}
      {shown.length >= 2 && (gaps.length > 0 || listed.length > 0 || projection.length > 0) && (
        // What the marks mean, then the big steps with what moved: a jump explained, not read as a gain or a loss.
        <div className="mt-3 flex flex-col gap-1 text-xs text-muted-foreground max-lg:type-meta">
          {(gaps.length > 0 || listed.length > 0) && (
            <p>
              {[
                gaps.length > 0 && `Shaded: nothing saved ${gaps.length === 1 ? shortRange(addDays(gaps[0].from, 1), addDays(gaps[0].to, -1), today) : "on those days"}`,
                listed.length > 0 && "Dotted: a big step, listed below",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {listed.length > 0 && (
            <ul aria-label="Big steps" className="flex flex-col gap-0.5">
              {listed.map((s) => (
                <li key={s.date} className="flex items-baseline gap-3">
                  <span className="w-12 shrink-0">{shortDay(s.date, today)}</span>
                  <span className="w-20 shrink-0 text-right font-semibold text-foreground tabular-nums">
                    <Money value={s.change} signed whole />
                  </span>
                  <span className="min-w-0">
                    <StepPart step={s} />
                  </span>
                </li>
              ))}
              {steps.length > listed.length && <li>and {steps.length - listed.length} smaller {steps.length - listed.length === 1 ? "step" : "steps"}</li>}
            </ul>
          )}
          {projection.length > 0 && (
            <p className="lg:hidden">
              Dashed: <Money value={projection.at(-1)!.value} compact estimate /> by {shortDayLabel(projection.at(-1)!.date)} at the last 90 days&apos; pace
            </p>
          )}
        </div>
      )}
      {shown.length >= 2 && (
        // Phones: the month-by-month sheet as the card's last row.
        <div className="mt-3 flex flex-col lg:hidden">
          <NetWorthDetails points={shown} classes={classes} row />
        </div>
      )}
    </Panel>
  );
}
