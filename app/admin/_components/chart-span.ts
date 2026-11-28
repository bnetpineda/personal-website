import { addDays, daysBetween } from "@/lib/finance/dates";
import { stableDayRange } from "./stable-dates";

/*
 * What the charts may claim (decision 15 of .mobile-ux/R4-SPEC.md, decision 7 of R5-SPEC.md): range buttons only for
 * spans the data covers, a span named as it really is ("since Sep 20", not "1Y" over ten weeks), a window that starts
 * near its own start (not eight weeks back after a gap), lines broken across a week or more with nothing saved, big steps
 * named by what moved, round axis tops, axis ticks on regular calendar days (month starts, or Mondays on a short chart),
 * and a projection only from a window long and steady enough to carry one. Pure, so it's tested. Month names are written
 * out here, so a label reads the same on the server and in the browser.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Month steps for ticks, each lined up with January; from a year on, the ticks are years. */
const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 60, 120];
const DAY_MS = 86_400_000;

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** "Sep 20", with the year when it isn't `today`'s ("Dec 20, 2025"). */
export function shortDay(day: string, today?: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const label = `${MONTHS[m - 1]} ${d}`;
  return today && today.slice(0, 4) !== day.slice(0, 4) ? `${label}, ${y}` : label;
}

export interface ChartRange {
  value: string;
  /** 0: everything saved. */
  days: number;
}

/**
 * The range buttons worth offering for data that spans `spanDays`: a named range only when it shows clearly less than
 * everything (at least a week, or a tenth of the span, less), then "All". A "1Y" that would draw the same ten weeks as
 * "All" isn't offered; with nothing left but "All", show no switch and name the span instead.
 */
export function rangesFor<R extends ChartRange>(ranges: readonly R[], spanDays: number): R[] {
  const margin = Math.max(7, Math.round(spanDays * 0.1));
  return ranges.filter((r) => r.days === 0 || r.days + margin <= spanDays);
}

/**
 * How a window of data is named: the range's own words ("30 days") when the window is about that long and ends today,
 * "since Sep 20" when it ends today but starts elsewhere, or its dates ("Oct 30 – Nov 4") when it stops before
 * today (an account that stopped syncing). Lower case, to follow a label ("Return · since Sep 20").
 */
export function spanWords(from: string, to: string, today: string, nominal?: { days: number; words: string }): string {
  const current = daysBetween(to, today) <= 1;
  if (!current) return shortRange(from, to, today);
  if (nominal && Math.abs(daysBetween(from, to) - nominal.days) <= Math.max(2, Math.round(nominal.days * 0.1))) return nominal.words;
  return `since ${shortDay(from, today)}`;
}

/** "Oct 30 – Nov 4", "Nov 2 – 25": this year's dates without the year; other years' with it ("Dec 30, 2025 – Jan 2, 2026"). */
export function shortRange(from: string, to: string, today: string): string {
  if (from.slice(0, 4) !== today.slice(0, 4) || to.slice(0, 4) !== today.slice(0, 4)) return stableDayRange(from, to);
  if (from === to) return shortDay(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${shortDay(from)} – ${Number(to.slice(8, 10))}` : `${shortDay(from)} – ${shortDay(to)}`;
}

/** The same, starting a sentence or a caption ("Since Sep 20"). */
export function spanCaption(from: string, to: string, today: string, nominal?: { days: number; words: string }): string {
  const words = spanWords(from, to, today, nominal);
  return words[0].toUpperCase() + words.slice(1);
}

export interface TimeTicks {
  /** UTC midnights (what `Date.parse("YYYY-MM-DD")` gives), oldest first. */
  ticks: number[];
  label: (time: number) => string;
}

/**
 * Regular ticks between two times: month starts (every 1, 2, 3, 6 or 12 months, January included, labelled with the
 * year), or on a span with fewer than two month starts, Mondays (every 1, 2 or 4 weeks), or on a few days, every day or
 * two. At most `max` ticks, so they never crowd a phone's axis.
 */
export function timeTicks(first: number, last: number, max = 5): TimeTicks {
  const from = iso(first);
  const to = iso(last);
  const starts: string[] = [];
  for (let m = `${from.slice(0, 7)}-01`; m <= to; m = nextMonth(m)) if (m >= from) starts.push(m);
  if (starts.length >= 2) {
    const step = MONTH_STEPS.find((s) => starts.filter((m) => monthIndex(m) % s === 0).length <= max) ?? MONTH_STEPS.at(-1)!;
    const picked = starts.filter((m) => monthIndex(m) % step === 0);
    // A step that skips every start in range (a short span with a long step) keeps the first one.
    const days = picked.length ? picked : starts.slice(0, 1);
    return {
      ticks: days.map((d) => Date.parse(d)),
      label: (time) => {
        const d = iso(time);
        const month = Number(d.slice(5, 7));
        return month === 1 || step >= 12 ? d.slice(0, 4) : MONTHS[month - 1];
      },
    };
  }
  const dayLabel = (time: number) => shortDay(iso(time));
  // Days since Monday (1970-01-01, day 0, was a Thursday), then on to the first Monday in range.
  const weekday = (Math.floor(first / DAY_MS) + 3) % 7;
  const mondays: string[] = [];
  for (let d = addDays(from, (7 - weekday) % 7); d <= to; d = addDays(d, 7)) mondays.push(d);
  if (mondays.length >= 2) {
    const step = [1, 2, 4].find((s) => Math.ceil(mondays.length / s) <= max) ?? 4;
    return { ticks: mondays.filter((_, i) => i % step === 0).map((d) => Date.parse(d)), label: dayLabel };
  }
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const step = Math.max(1, Math.ceil(days.length / max));
  return { ticks: days.filter((_, i) => i % step === 0).map((d) => Date.parse(d)), label: dayLabel };
}

function nextMonth(start: string): string {
  const [y, m] = start.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Months since year 0, so a step lines up with January (every 3 months: Jan, Apr, Jul, Oct). */
function monthIndex(start: string): number {
  return Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
}

/** A stretch this long or longer with nothing saved is a gap: a line is broken across it, never drawn as a diagonal. */
export const GAP_DAYS = 8;

/**
 * Where a window that starts on `start` begins (decision 7 of .mobile-ux/R5-SPEC.md): the last saved day on or before
 * `start` while it's within a week of it, so a 30-day window covers about 30 days; after a longer stretch with nothing
 * saved, the first saved day after `start` instead, so "1M" never quietly draws eight weeks. `before`: only days before
 * it count (the window's own last day, or today when the last value is live). Null when nothing is left. Shared by the
 * Overview's net worth change and Portfolio's chart, so the two name the same day.
 */
export function windowAnchor<T extends { date: string }>(points: readonly T[], start: string, before?: string): T | null {
  const candidates = before ? points.filter((p) => p.date < before) : points;
  const atOrBefore = candidates.findLast((p) => p.date <= start);
  if (atOrBefore && daysBetween(atOrBefore.date, start) < GAP_DAYS) return atOrBefore;
  return candidates.find((p) => p.date > start) ?? atOrBefore ?? null;
}

/** The stretches between saved days (oldest first) long enough to break a line: each from the last day before to the next. */
export function dateGaps(dates: readonly string[]): { from: string; to: string }[] {
  const gaps: { from: string; to: string }[] = [];
  for (let i = 1; i < dates.length; i++) if (daysBetween(dates[i - 1], dates[i]) >= GAP_DAYS) gaps.push({ from: dates[i - 1], to: dates[i] });
  return gaps;
}

export interface BigStep {
  /** The first saved day after the step, and the saved day before it. */
  date: string;
  from: string;
  change: number;
  /** The part that moved most (an asset class, or debts), and by how much it moved the total. */
  part: string;
  partChange: number;
}

/**
 * The big steps in a saved series: a move between two saved days of at least `share` of its usual level, the kind a
 * deposit, a debt entered or an account counted for the first time makes, not a market drift. `parts` are what the
 * total is the sum of (each asset class, and debts as a negative), so each step can say what moved. Oldest first.
 */
export function bigSteps(points: readonly { date: string; value: number; parts?: Readonly<Record<string, number>> }[], share = 0.1): BigStep[] {
  if (points.length < 2) return [];
  const sizes = points.map((p) => Math.abs(p.value)).sort((a, b) => a - b);
  const level = sizes[Math.floor(sizes.length / 2)];
  if (!(level > 0)) return [];
  const steps: BigStep[] = [];
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1], after = points[i];
    const change = after.value - before.value;
    if (Math.abs(change) < level * share) continue;
    let part = "", partChange = 0;
    for (const key of new Set([...Object.keys(before.parts ?? {}), ...Object.keys(after.parts ?? {})])) {
      const moved = (after.parts?.[key] ?? 0) - (before.parts?.[key] ?? 0);
      if (Math.abs(moved) > Math.abs(partChange)) [part, partChange] = [key, moved];
    }
    steps.push({ date: after.date, from: before.date, change, part, partChange });
  }
  return steps;
}

/**
 * The top of an axis that starts at zero: the smallest round figure at or above `max` (1, 1.5, 2, 2.5, 3, 4, 5, 6 or 8
 * times a power of ten), so its ticks read ₱200K, not ₱183,210.
 */
export function niceCeil(max: number): number {
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * power >= max * (1 - 1e-9)) ?? 10;
  return step * power;
}

/**
 * Whether a line may be carried forward from the points of the last `windowDays`: they have to cover two thirds of the
 * window, with no stretch of more than two weeks unsaved, and no single step bigger than a tenth of the usual level. One
 * deposit, sale or newly counted account isn't a trend, and a pace read across it would only extend that jump.
 */
export function steadyWindow(points: readonly { date: string; value: number }[], today: string, windowDays = 90): boolean {
  const from = addDays(today, -windowDays);
  const recent = points.filter((p) => p.date >= from && p.date <= today && Number.isFinite(p.value));
  if (recent.length < 4) return false;
  if (daysBetween(recent[0].date, recent.at(-1)!.date) < (windowDays * 2) / 3) return false;
  const sizes = recent.map((p) => Math.abs(p.value)).sort((a, b) => a - b);
  const level = sizes[Math.floor(sizes.length / 2)];
  if (!(level > 0)) return false;
  return recent.every((p, i) => {
    if (i === 0) return true;
    const before = recent[i - 1];
    return daysBetween(before.date, p.date) <= 14 && Math.abs(p.value - before.value) <= level * 0.1;
  });
}
