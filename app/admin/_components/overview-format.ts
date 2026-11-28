import { PROVIDER_META, PROVIDERS } from "@/lib/finance/connections/meta";
import { CATEGORY_SPARES, categoryColor, categorySpare } from "@/lib/finance/constants";
import { addMonths, monthLabel } from "@/lib/finance/dates";

/* Pure helpers for the Overview's phone layout (month sheet, activity rows). */

/** At most this many years in the phone's month sheet, back from this one. */
const SHEET_YEARS = 3;

/**
 * The phone month sheet's years, newest first, each with its months up to this one. It goes no further back
 * than the first year with records (whole empty years answer nothing), and always shows this year.
 */
export function sheetYears(current: string, recorded: readonly string[]) {
  const thisYear = Number(current.slice(0, 4));
  const first = Math.min(thisYear, ...recorded.filter((m) => m <= current).map((m) => Number(m.slice(0, 4))));
  const count = Math.max(1, Math.min(SHEET_YEARS, thisYear - first + 1));
  return Array.from({ length: count }, (_, i) => thisYear - i).map((year) => ({
    year,
    months: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((m) => m <= current),
  }));
}

/**
 * The net worth hero's link to Accounts: "4 balances out of date". The Needs you sheet's words ("Out of date") and a
 * count of what it counts (balances), so it doesn't read as the bell's count of alerts.
 */
export function staleBalancesLabel(count: number): string {
  return `${count} ${count === 1 ? "balance" : "balances"} out of date`;
}

/** "A", "A and B", "A, B and C". */
function listed(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * What the month's net says in its own place while it can't be worked out, in plain words (decision 12 of
 * .mobile-ux/R5-SPEC.md): the statement it needs, or a month still to come. On a phone it is the control that opens
 * which statements are missing, with their upload buttons: the month's one coverage marker, where it changes the answer.
 */
export function netWaitNote(missing: readonly string[], future: boolean): string {
  if (future) return "Not yet";
  if (missing.length === 1) return `Needs the ${missing[0]} statement`;
  if (missing.length === 2) return `Needs ${missing[0]} and ${missing[1]} statements`;
  return missing.length ? `Needs ${missing.length} statements` : "Needs every statement";
}

/** Months as a phone line names them: "Nov", "Oct and Nov", "Aug–Nov" (a run), with years only across a new year. */
function monthRun(months: readonly string[]): string {
  const years = new Set(months.map((m) => m.slice(0, 4)));
  const label = (m: string) => (years.size > 1 ? monthLabel(m, "short") : monthLabel(m, "short").split(" ")[0]);
  if (months.length <= 2) return listed(months.map(label));
  return `${label(months[0])}–${label(months.at(-1)!)}`;
}

/**
 * The Overview opens on the latest month with both income and spending (openingMonth), so when that isn't this month
 * it says why, precisely, in one line: what the months after it are missing, and which statements they still wait for.
 * `recorded`: every month and kind with entries; `waiting`: the statement banks a month is missing. Null when the month
 * on show is this month or later. Returns the line's parts (a MetaList draws them).
 */
export function openingNote(
  month: string,
  current: string,
  recorded: readonly { month: string; kind: "income" | "expense" }[],
  waiting: (month: string) => readonly string[]
): string[] | null {
  const after: string[] = [];
  for (let m = addMonths(month, 1); m <= current; m = addMonths(m, 1)) after.push(m);
  if (!after.length) return null;
  const has = (m: string, kind: "income" | "expense") => recorded.some((r) => r.month === m && r.kind === kind);
  const noIncome = after.every((m) => !has(m, "income"));
  const noSpending = after.every((m) => !has(m, "expense"));
  const months = monthRun(after);
  const verb = after.length === 1 ? "has" : "have";
  const what =
    noIncome && noSpending ? `Nothing recorded in ${months} yet`
      : noIncome ? `${months} ${verb} no income yet`
        : noSpending ? `${months} ${verb} no spending yet`
          : `${months} ${after.length === 1 ? "is" : "are"} missing income or spending`;
  const banks = [...new Set(after.flatMap((m) => waiting(m)))];
  return banks.length ? [what, `${listed(banks)} ${banks.length === 1 ? "statement" : "statements"} due`] : [what];
}

/** A chart's span named for the months it really covers: "Feb–Sep 2026", "Nov 2025–Sep 2026", "Sep 2026". */
export function chartSpan(months: readonly string[]): string {
  if (!months.length) return "";
  const [first, last] = [months[0], months.at(-1)!];
  if (first === last) return monthLabel(last, "short");
  const from = first.slice(0, 4) === last.slice(0, 4) ? monthLabel(first, "short").split(" ")[0] : monthLabel(first, "short");
  return `${from}–${monthLabel(last, "short")}`;
}

/**
 * The net worth change's period on a phone: the day it counts from (as Portfolio's net worth chart names it) and how
 * long ago that was, so an odd day explains itself ("since Oct 4, 8 weeks ago": the nearest saved day 30 days back,
 * after a gap in the history).
 */
export function changeSpan(days: number, since: string): string {
  const ago = days <= 45 ? `${days} ${days === 1 ? "day" : "days"}` : days <= 120 ? `${Math.round(days / 7)} weeks` : `${Math.round(days / 30.4)} months`;
  return `since ${since}, ${ago} ago`;
}

/**
 * Phones fold a list to its latest few: how many whole groups (days, newest first) to show so at least `atLeast` rows
 * are on screen. A day is never cut in half, so its total always matches the rows under it.
 */
export function foldedGroups(sizes: readonly number[], atLeast: number): number {
  let rows = 0;
  let groups = 0;
  for (const size of sizes) {
    if (rows >= atLeast) break;
    rows += size;
    groups++;
  }
  return groups;
}

/**
 * Phones show a list's first `keep` rows and fold the rest, except rows that must stay in view (`pinned`: the chosen
 * category, one over its budget). Folding a single row would trade it for a button, so a list one longer than `keep`
 * shows whole. The indexes of the rows that fold away.
 */
export function foldedRows<T>(rows: readonly T[], keep: number, pinned: (row: T) => boolean = () => false): Set<number> {
  const folded = new Set<number>();
  if (rows.length <= keep + 1) return folded;
  rows.forEach((row, i) => {
    if (i >= keep && !pinned(row)) folded.add(i);
  });
  return folded;
}

/** An entry's account as the rest of the admin names it: "GOTYME" from a statement reads "GoTyme". */
export function accountName(account: string | null): string | null {
  const trimmed = account?.trim();
  if (!trimmed) return null;
  const provider = PROVIDERS.find((p) => p === trimmed.toLowerCase());
  return provider ? PROVIDER_META[provider].name : trimmed;
}

/** The last resort, once every spare colour is taken: a step of the category's own colour to the ink, then to the paper. */
const SHADES = [
  (color: string) => `color-mix(in oklab, ${color} 60%, var(--foreground))`,
  (color: string) => `color-mix(in oklab, ${color} 55%, var(--background))`,
];

/**
 * Category dots and bars that tell the categories of a kind apart, in the palette's colours (`categoryColor`). A
 * category can only be given one of ten colours, so two of a kind can share one: the first (by id) keeps it, and a
 * later one takes a spare colour of its own instead of a shade of the same hue: first the spare that suits its colour
 * (a different hue well away from it), then any spare left, and only when all four are taken a shade. Archived categories come
 * after the rest, so a live category's colour never depends on them, and the same categories get the same colours on
 * every page (a form's category list, which sees one kind, too). Already worked-out colours pass through unchanged.
 * Stored colours are left alone: this only changes how they're drawn.
 */
export function distinctCategoryColors(categories: readonly { id: number; kind: string; color: string; archived?: boolean }[]): Map<number, string> {
  const colors = new Map<number, string>();
  for (const kind of new Set(categories.map((c) => c.kind))) {
    const mine = categories
      .filter((c) => c.kind === kind)
      .sort((a, b) => Number(Boolean(a.archived)) - Number(Boolean(b.archived)) || a.id - b.id);
    const taken = new Set<string>();
    const take = (id: number, color: string) => {
      taken.add(color);
      colors.set(id, color);
    };
    const second: typeof mine = [];
    for (const c of mine) {
      const color = categoryColor(c.color);
      if (taken.has(color)) second.push(c);
      else take(c.id, color);
    }
    // Each one's own spare first, so one that only suits a later category isn't used up by an earlier one.
    const rest = second.filter((c) => {
      const spare = categorySpare(c.color);
      if (!spare || taken.has(spare)) return true;
      take(c.id, spare);
      return false;
    });
    const shaded = new Map<string, number>();
    for (const c of rest) {
      const spare = CATEGORY_SPARES.find((s) => !taken.has(s));
      if (spare) {
        take(c.id, spare);
        continue;
      }
      const color = categoryColor(c.color);
      const n = shaded.get(color) ?? 0;
      shaded.set(color, n + 1);
      colors.set(c.id, SHADES[n % SHADES.length](color));
    }
  }
  return colors;
}
