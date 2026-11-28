"use client";

import { useContext, useId, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Label, Pie, PieChart, ReferenceArea, ReferenceLine, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ASSET_CLASSES, ASSET_CLASS_META, type AssetClass } from "@/lib/finance/constants";
import { dayLabel, shortDayLabel } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/format";
import { niceCeil, timeTicks } from "./chart-span";
import { Masked, PrivacyHiddenContext, maskDigits } from "./privacy";
import { TERMS } from "./labels";
import { EmptyState, formatWhole } from "./ui";

const compact = (value: number) => formatMoney(value, "PHP", { compact: true });

/** Axis labels are amounts too: dotted out while amounts are hidden. */
function useTick(format: (value: number) => string) {
  const hidden = useContext(PrivacyHiddenContext);
  return (value: number) => (hidden ? maskDigits(format(value)) : format(value));
}

function TooltipRow({ label, value }: { label: ReactNode; value: string }) {
  return (
    <div className="flex w-full items-center justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono tabular-nums"><Masked text={value} /></span>
    </div>
  );
}

function moneyFormatter(value: unknown, name: unknown, item: { color?: string }, _index: number, payload: unknown, config: ChartConfig) {
  const key = String(name);
  return <TooltipRow label={config[key]?.label ?? key} value={value == null ? "No recorded data" : formatMoney(Number(value))} />;
}

const DAY_MS = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * One account's value (or P/L) over time. The caller picks the range and says what is charted. The axis
 * runs on to `today`, so an account that stopped syncing shows its gap (shaded, "No data since …") instead
 * of ending early as if it were current. Points are joined by straight lines (a smoothed curve invents moves
 * between syncs) and marked while they are few; `moves` (days money went in or out) are dotted lines, so a
 * deposit's jump doesn't read as a gain. Ticks fall on regular days (month starts, or Mondays on a short span),
 * never on whichever days happen to be saved. In light mode the account's colour is deepened toward ink, so the
 * line keeps at least 3:1 on the card (a yellow or teal line on cream is under 2.5:1).
 */
export function PortfolioChart({ points, label, color, currency, today, moves = [] }: { points: { date: string; value: number }[]; label: string; color: string; currency: string; today?: string; moves?: string[] }) {
  const config = { value: { label, theme: { light: `color-mix(in oklab, ${color} 60%, var(--foreground))`, dark: color } } } satisfies ChartConfig;
  const tick = useTick((v) => formatMoney(v, currency, { compact: true }));
  // Spaced by date, not by point, so a gap in the history reads as a gap in time.
  const data = points.map((p) => ({ ...p, time: Date.parse(p.date) }));
  const first = data[0]?.time ?? 0;
  const last = data.at(-1)?.time ?? 0;
  const end = today ? Math.max(last, Date.parse(today)) : last;
  // Two days or more without a point is a sync that stopped, not a quiet market.
  const gap = end - last >= 2 * DAY_MS;
  const since = `No data since ${shortDayLabel(isoDay(last))}`;
  const axis = timeTicks(first, end, 4);
  const moved = [...new Set(moves)].map((day) => Date.parse(day)).filter((t) => t > first && t <= last);
  return (
    <div className="flex flex-col gap-2">
      <div className="transition group-data-[private=true]/shell:blur-sm">
        <ChartContainer config={config} className="aspect-auto h-48 w-full">
          <AreaChart aria-label={`${label} history${gap ? `. ${since}` : ""}`} data={data} margin={{ top: 8, right: 24, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="time" type="number" scale="time" domain={[first, end]} ticks={axis.ticks} interval={0} tickLine={false} axisLine={false} tickMargin={8} tickFormatter={axis.label} />
            <YAxis tickLine={false} axisLine={false} width={72} tickFormatter={tick} domain={["auto", "auto"]} />
            {gap && (
              <ReferenceArea
                x1={last}
                x2={end}
                fill="var(--muted-foreground)"
                fillOpacity={0.12}
                strokeOpacity={0}
                // Named in the shaded stretch when there's room for the words; the chart's label says it either way.
                label={end - last >= (end - first) / 3 ? { value: since, position: "insideTop", className: "fill-muted-foreground" } : undefined}
              />
            )}
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(_label, payload) => dayLabel(String(payload?.[0]?.payload?.date ?? ""))}
                  formatter={(value) => <TooltipRow label={label} value={formatMoney(Number(value), currency)} />}
                />
              }
            />
            {/* A line, not a filled area: the axis doesn't start at zero, and a fill would make small moves look like big ones. */}
            <Area
              dataKey="value"
              type="linear"
              fill="none"
              stroke="var(--color-value)"
              strokeWidth={3}
              dot={data.length <= 12 ? { r: 3, fill: "var(--color-value)", strokeWidth: 0 } : false}
              isAnimationActive={false}
            />
            {moved.map((t) => (
              <ReferenceLine key={t} x={t} stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="2 3" />
            ))}
          </AreaChart>
        </ChartContainer>
      </div>
      {moved.length > 0 && <p className="text-xs text-muted-foreground">Dotted: money moved in or out that day, not a gain or loss.</p>}
    </div>
  );
}

/*
 * Income and spending wear the colours lists give money in and out (decision 5 of .mobile-ux/R4-SPEC.md): money in
 * green, money out ink. No category, asset class or other series uses either, so a colour means one thing.
 */
const cashFlowConfig = {
  income: { label: TERMS.income, color: "var(--success)" },
  expense: { label: TERMS.spending, color: "var(--foreground)" },
} satisfies ChartConfig;

type FlowKind = keyof typeof cashFlowConfig;

/** One month of the cash-flow chart. null is a month without records (unknown), never zero. */
export interface CashFlowPoint {
  label: string;
  income: number | null;
  expense: number | null;
  /** A statement for the month is missing, so its totals can still grow: drawn hatched. */
  incomplete?: boolean;
}

/** Diagonal stripes of a series' colour, the gaps left clear: how a month still missing a statement is filled. */
function Hatch({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width={3} height={6} fill={color} />
    </pattern>
  );
}

/** A key's mark, drawn as the bars are (the same fill and outline), so the key matches the chart exactly. */
function KeyMark({ id, kind, hatched }: { id: string; kind: FlowKind; hatched: boolean }) {
  const color = cashFlowConfig[kind].color;
  return (
    <svg aria-hidden width={12} height={12} viewBox="0 0 12 12" className="shrink-0">
      {hatched && (
        <defs>
          <Hatch id={id} color={color} />
        </defs>
      )}
      <rect x={0.75} y={0.75} width={10.5} height={10.5} rx={2} fill={hatched ? `url(#${id})` : color} stroke="var(--border)" strokeWidth={1.5} />
    </svg>
  );
}

/** Below each month's name: a dash when nothing at all is recorded for it, so a blank never passes for a zero. */
function MonthTick({ x, y, payload, points }: { x?: number | string; y?: number | string; payload?: { value?: unknown; index?: number }; points: readonly CashFlowPoint[] }) {
  const point = points[payload?.index ?? -1];
  const empty = point != null && point.income == null && point.expense == null;
  return (
    <g transform={`translate(${Number(x ?? 0)},${Number(y ?? 0)})`}>
      <text dy={12} textAnchor="middle">
        {String(payload?.value ?? "")}
      </text>
      {empty && (
        <text dy={27} textAnchor="middle">
          –
        </text>
      )}
    </g>
  );
}

/**
 * One row of the chart: one series on its own scale (zero to a round figure), the month axis only under the last row.
 * Both rows share the margins and the axis width, so a month's bars line up across them.
 */
function CashFlowRow({ kind, points, hatchId, fill, axis = false }: { kind: FlowKind; points: CashFlowPoint[]; hatchId: string; fill: boolean; axis?: boolean }) {
  const tick = useTick(compact);
  const { label, color } = cashFlowConfig[kind];
  const max = Math.max(0, ...points.map((p) => p[kind] ?? 0));
  // Nothing above zero in this row: just its zero line, not a made-up "₱1" top.
  const top = max > 0 ? niceCeil(max) : 1;
  const empty = points.some((p) => p.income == null && p.expense == null);
  return (
    // From xl a row keeps enough height to read (a short panel clips the rest rather than squeezing labels together).
    <div className={cn("flex flex-col gap-1", fill && "xl:min-h-24 xl:flex-1")}>
      <p className="font-mono text-xs font-bold tracking-wider text-muted-foreground uppercase max-lg:type-eyebrow">{label}</p>
      <ChartContainer config={cashFlowConfig} className={cn("aspect-auto w-full", axis ? (empty ? "h-32" : "h-28") : "h-20", fill && "xl:h-auto xl:min-h-0 xl:flex-1")}>
        {/* Room under the top row's baseline for its ₱0, which the bottom row's month axis gives it there. */}
        <BarChart aria-label={`Recorded ${label.toLowerCase()} by month, on its own scale`} data={points} margin={{ top: 6, right: 8, left: 0, bottom: axis ? 0 : 8 }} barCategoryGap="24%">
          <defs>
            <Hatch id={hatchId} color={color} />
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" hide={!axis} tickLine={false} axisLine={false} tickMargin={6} height={empty ? 36 : 24} tick={(props) => <MonthTick {...props} points={points} />} />
          <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={tick} domain={[0, top]} ticks={max > 0 ? [0, top] : [0]} interval={0} allowDataOverflow />
          <ChartTooltip
            filterNull={false}
            content={
              <ChartTooltipContent
                labelFormatter={(text, payload) => `${text}${payload?.[0]?.payload?.incomplete ? " · a statement is missing" : ""}`}
                formatter={(value, name, item, index, payload) => moneyFormatter(value, name, item, index, payload, cashFlowConfig)}
              />
            }
          />
          {/* A month with something recorded keeps a few pixels however small it is against its row's largest. */}
          <Bar dataKey={kind} fill={color} stroke="var(--border)" strokeWidth={1.5} radius={[3, 3, 0, 0]} minPointSize={(value) => (value ? 3 : 0)} isAnimationActive={false}>
            {points.map((p) => (
              <Cell key={p.label} fill={p.incomplete ? `url(#${hatchId})` : color} />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  );
}

/**
 * Monthly income and spending (decision 7 of .mobile-ux/R5-SPEC.md): two rows sharing the month axis, each on its own
 * scale and named over it, because pay is many times the spending and on one scale spending was a sliver on the
 * baseline. A month still missing a statement is hatched in both rows (it can still grow); a month with nothing recorded
 * has a dash under its name. The key under the chart is drawn with the bars' own marks and says only what the chart
 * shows: when every month is missing a statement it says that in words, rather than promising a solid "complete" bar
 * that never appears. `fill`: takes the height of its panel from xl (the dashboard).
 */
export function CashFlowChart({ points, fill = false }: { points: CashFlowPoint[]; fill?: boolean }) {
  const id = useId().replace(/:/g, "");
  if (points.every((p) => (p.income ?? 0) === 0 && (p.expense ?? 0) === 0)) {
    return <EmptyState title="No recorded cash flow">Only recorded income and spending are charted. Missing data is not a zero total.</EmptyState>;
  }
  const recorded = points.filter((p) => p.income != null || p.expense != null);
  const partial = recorded.filter((p) => p.incomplete).length;
  const empty = recorded.length < points.length;
  return (
    // From xl it takes what its panel has left and never spills out of it when that's little (a long AI feedback).
    <div className={cn("flex flex-col gap-3", fill && "xl:h-full xl:min-h-0 xl:overflow-hidden")}>
      <div className={cn("flex flex-col gap-2 transition group-data-[private=true]/shell:blur-sm", fill && "xl:min-h-0 xl:flex-1 xl:overflow-hidden")}>
        <CashFlowRow kind="income" points={points} hatchId={`${id}-income`} fill={fill} />
        <CashFlowRow kind="expense" points={points} hatchId={`${id}-expense`} fill={fill} axis />
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-muted-foreground max-lg:type-meta">
        {partial > 0 && partial < recorded.length && (
          <span className="flex items-center gap-1.5">
            <KeyMark id={`${id}-key-income-solid`} kind="income" hatched={false} />
            <KeyMark id={`${id}-key-expense-solid`} kind="expense" hatched={false} />
            Every statement in
          </span>
        )}
        {partial > 0 && (
          <span className="flex items-center gap-1.5">
            <KeyMark id={`${id}-key-income`} kind="income" hatched />
            <KeyMark id={`${id}-key-expense`} kind="expense" hatched />
            {partial === recorded.length ? "Every month here is missing a statement: each can still grow" : "A statement missing: the month can still grow"}
          </span>
        )}
        {empty && <span>– No records</span>}
      </p>
    </div>
  );
}

const allocationConfig = Object.fromEntries(
  ASSET_CLASSES.map((c) => [c, { label: ASSET_CLASS_META[c].plural, color: ASSET_CLASS_META[c].color }])
) satisfies ChartConfig;

/** Donut of holdings by asset class, total in the middle. Pair it with a value/% list. */
export function AllocationChart({ slices }: { slices: { assetClass: AssetClass; value: number }[] }) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const data = slices.map((s) => ({ ...s, fill: `var(--color-${s.assetClass})` }));
  const tick = useTick(compact);
  // Phones never show compact figures: the total in whole pesos, a size smaller so it fits the hole.
  const whole = useTick((value) => formatWhole(value, "PHP"));
  return (
    <div className="transition group-data-[private=true]/shell:blur-sm">
      <ChartContainer config={allocationConfig} className="mx-auto aspect-square h-56">
        <PieChart aria-label="Asset allocation">
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                hideLabel
                formatter={(value, name, item, index, payload) => moneyFormatter(value, name, item, index, payload, allocationConfig)}
              />
            }
          />
          <Pie data={data} dataKey="value" nameKey="assetClass" innerRadius={60} stroke="var(--border)" strokeWidth={2} isAnimationActive={false}>
            <Label
              content={({ viewBox }) =>
                viewBox && "cx" in viewBox ? (
                  <g>
                    <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle" className="max-lg:hidden">
                      <tspan x={viewBox.cx} y={viewBox.cy - 6} className="fill-foreground font-display text-xl">
                        {tick(total)}
                      </tspan>
                      <tspan x={viewBox.cx} y={viewBox.cy + 16} className="fill-muted-foreground font-mono text-xs uppercase">
                        Assets
                      </tspan>
                    </text>
                    <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle" className="lg:hidden">
                      <tspan x={viewBox.cx} y={viewBox.cy - 6} className="fill-foreground font-display text-base">
                        {whole(total)}
                      </tspan>
                      <tspan x={viewBox.cx} y={viewBox.cy + 16} className="fill-muted-foreground type-eyebrow">
                        Assets
                      </tspan>
                    </text>
                  </g>
                ) : null
              }
            />
          </Pie>
        </PieChart>
      </ChartContainer>
    </div>
  );
}

/**
 * A tiny trend line (no axes) for a stat tile, e.g. net worth over the last 90 days. Draws in the
 * tile's text color, so it reads on the lime highlight card too; hover shows the day's value.
 */
export function Sparkline({ points, label }: { points: { date: string; value: number }[]; label: string }) {
  const config = { value: { label, color: "currentColor" } } satisfies ChartConfig;
  // Spaced by date, not by point, so a gap in the history reads as a gap in time.
  const data = points.map((p) => ({ ...p, time: Date.parse(p.date) }));
  return (
    // Decoration for a tile whose figure is already in text: hidden from screen readers and out of
    // the tab order (Recharts would otherwise make the surface a focus stop).
    <div aria-hidden className="transition group-data-[private=true]/shell:blur-sm">
      <ChartContainer config={config} className="aspect-auto h-10 w-full">
        <AreaChart accessibilityLayer={false} data={data} margin={{ top: 4, right: 4, left: 2, bottom: 4 }}>
          <XAxis hide dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]} />
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                labelFormatter={(_label, payload) => dayLabel(String(payload?.[0]?.payload?.date ?? ""))}
                formatter={(value) => <TooltipRow label={label} value={formatMoney(Number(value))} />}
              />
            }
          />
          <Area
            dataKey="value"
            type="linear"
            fill="var(--color-value)"
            fillOpacity={0.15}
            stroke="var(--color-value)"
            strokeWidth={2}
            isAnimationActive={false}
            // A jump today sits in the line's last pixel, so mark where it ends: that's the headline figure.
            dot={({ index, cx, cy }) => (index === points.length - 1 ? <circle key="end" cx={cx} cy={cy} r={3} fill="currentColor" /> : <g key={index} />)}
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}

export interface MiniBar {
  /** Unique key, e.g. the month (YYYY-MM). */
  key: string;
  /** What the tooltip calls it ("Sep 2026"). */
  label: string;
  /** null is a gap in the records, not a zero-height bar. */
  value: number | null;
  incomplete?: boolean;
}

/**
 * A tile-sized bar chart (no axes) for a stat card: one bar per month, the month on show at full
 * strength and the rest dimmed. `tone` colors each bar by sign (net: green up, red down);
 * `reference` draws a dashed line, e.g. the typical month. Hover shows the month and amount.
 */
export function MiniBars({
  points,
  label,
  // The income color, as on the cash-flow chart (money in: green).
  color = "var(--success)",
  tone = false,
  highlight,
  reference,
}: {
  points: MiniBar[];
  label: string;
  color?: string;
  tone?: boolean;
  highlight?: string;
  reference?: number;
}) {
  if (points.every((p) => p.value == null)) return null;
  const config = { value: { label, color } } satisfies ChartConfig;
  return (
    // Decoration: the tile states the figure, and its history is in the cash-flow Details table.
    <div aria-hidden className="transition group-data-[private=true]/shell:blur-sm">
      <ChartContainer config={config} className="aspect-auto h-10 w-full">
        <BarChart accessibilityLayer={false} data={points} margin={{ top: 2, right: 0, left: 0, bottom: 0 }} barCategoryGap={2}>
          {/* Zero stays on the scale, so a negative month hangs below it. */}
          <YAxis hide domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
          <ChartTooltip
            cursor={false}
            filterNull={false}
            content={
              <ChartTooltipContent
                hideIndicator
                labelFormatter={(_label, payload) => `${payload?.[0]?.payload?.label ?? ""}${payload?.[0]?.payload?.incomplete ? " · incomplete records" : ""}`}
                formatter={(value) => <TooltipRow label={label} value={value == null ? "No recorded data" : formatMoney(Number(value), "PHP", { signed: tone })} />}
              />
            }
          />
          {reference != null && <ReferenceLine y={reference} stroke="currentColor" strokeOpacity={0.6} strokeDasharray="3 3" />}
          <Bar dataKey="value" radius={2} isAnimationActive={false}>
            {points.map((p) => (
              <Cell
                key={p.key}
                fill={tone ? (p.value != null && p.value < 0 ? "var(--destructive)" : "var(--success)") : "var(--color-value)"}
                fillOpacity={highlight == null || p.key === highlight ? 1 : 0.35}
              />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  );
}
