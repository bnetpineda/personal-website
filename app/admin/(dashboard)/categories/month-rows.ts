/** A category on the phone list: what it recorded in the month, and its budget for that month. */
export interface MonthRow<C> {
  category: C;
  /** Recorded PHP in the month. */
  total: number;
  /** What the row shows: null while the month's statements are missing and nothing is recorded (unknown, not zero). */
  value: number | null;
  /** The month's budget (spending only, unarchived), or null without one. */
  budget: number | null;
}

/**
 * Splits a kind's categories for the phone list: the ones with something recorded or a budget to watch,
 * biggest first (then by budget), and the rest folded away, kept in their saved order.
 */
export function monthRows<C extends { id: number; archived: boolean }>(
  categories: readonly C[],
  totals: ReadonlyMap<number, number>,
  budgetOf: (category: C) => number | null,
  provisional: boolean
): { shown: MonthRow<C>[]; folded: MonthRow<C>[] } {
  const rows = categories.map((category) => {
    const total = totals.get(category.id) ?? 0;
    const budget = category.archived ? null : budgetOf(category);
    return { category, total, value: provisional && total === 0 ? null : total, budget: budget != null && budget > 0 ? budget : null };
  });
  const shown = rows.filter((r) => r.total > 0 || r.budget != null).sort((a, b) => b.total - a.total || (b.budget ?? 0) - (a.budget ?? 0));
  return { shown, folded: rows.filter((r) => !shown.includes(r)) };
}

/** How many entries each category has in a list of entries (one month's), so a row's count covers its amount's month. */
export function countByCategory(entries: readonly { categoryId: number }[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const entry of entries) counts.set(entry.categoryId, (counts.get(entry.categoryId) ?? 0) + 1);
  return counts;
}
