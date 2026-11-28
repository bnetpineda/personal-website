import { describe, expect, test } from "bun:test";
import { countByCategory, monthRows } from "./month-rows";

const category = (id: number, archived = false, budget: number | null = null) => ({ id, archived, budget });
const budgetOf = (c: ReturnType<typeof category>) => c.budget;

describe("categories on a phone", () => {
  test("what the month recorded comes first, biggest first; the rest fold away in their saved order", () => {
    const { shown, folded } = monthRows([category(1), category(2), category(3), category(4)], new Map([[2, 50], [4, 900]]), budgetOf, false);
    expect(shown.map((r) => r.category.id)).toEqual([4, 2]);
    expect(folded.map((r) => r.category.id)).toEqual([1, 3]);
  });

  test("a budget keeps a category in view even before anything is recorded", () => {
    const { shown } = monthRows([category(1, false, 1000), category(2)], new Map(), budgetOf, false);
    expect(shown.map((r) => r.category.id)).toEqual([1]);
    expect(shown[0]).toMatchObject({ total: 0, value: 0, budget: 1000 });
  });

  test("while statements are missing, nothing recorded is unknown, not zero", () => {
    const { shown } = monthRows([category(1, false, 1000), category(2)], new Map([[2, 30]]), budgetOf, true);
    expect(shown.find((r) => r.category.id === 1)?.value).toBeNull();
    expect(shown.find((r) => r.category.id === 2)?.value).toBe(30);
  });

  test("an archived category has no budget to watch, and folds away unless it recorded something", () => {
    const { shown, folded } = monthRows([category(1, true, 1000), category(2, true)], new Map([[2, 10]]), budgetOf, false);
    expect(folded.map((r) => r.category.id)).toEqual([1]);
    expect(shown.map((r) => r.category.id)).toEqual([2]);
    expect(shown[0].budget).toBeNull();
  });

  test("a zero or negative budget is no budget", () => {
    const { shown, folded } = monthRows([category(1, false, 0)], new Map(), budgetOf, false);
    expect(shown).toEqual([]);
    expect(folded[0].budget).toBeNull();
  });
});

describe("a category's count on a phone", () => {
  test("counts the month's entries per category, so the count and the amount cover the same month", () => {
    const counts = countByCategory([{ categoryId: 1 }, { categoryId: 2 }, { categoryId: 1 }]);
    expect(counts.get(1)).toBe(2);
    expect(counts.get(2)).toBe(1);
    expect(counts.get(3)).toBeUndefined();
  });
});
