import { describe, expect, test } from "bun:test";
import { topCategories } from "./category-rank";

const categories = Array.from({ length: 10 }, (_, i) => ({ id: i + 1 }));
const ids = (list: { id: number }[]) => list.map((c) => c.id);
const used = (...categoryIds: number[]) => categoryIds.map((categoryId) => ({ categoryId }));

describe("categories a phone offers first", () => {
  test("the most used first, then the owner's order", () => {
    expect(ids(topCategories(categories, used(7, 7, 7, 3, 3, 9), ""))).toEqual([7, 3, 9, 1, 2]);
  });

  test("the chosen one is always shown, added after the usual ones without pushing one out", () => {
    expect(ids(topCategories(categories, used(7, 7, 3), "10"))).toEqual([7, 3, 1, 2, 4, 10]);
    expect(ids(topCategories(categories, used(7, 7, 3), "3"))).toEqual([7, 3, 1, 2, 4]);
    // Used equally often: the owner's order decides.
    expect(ids(topCategories(categories, used(7, 3), ""))).toEqual([3, 7, 1, 2, 4]);
  });

  test("Add and Edit offer the same categories in the same places, whatever is chosen", () => {
    const usage = used(5, 5, 8, 8, 8, 2);
    const add = ids(topCategories(categories, usage, "8"));
    const edit = ids(topCategories(categories, usage, "10"));
    expect(edit.slice(0, add.length)).toEqual(add);
  });

  test("without past entries, the owner's order", () => {
    expect(ids(topCategories(categories, [], ""))).toEqual([1, 2, 3, 4, 5]);
  });

  test("all of them when they nearly fit anyway", () => {
    expect(ids(topCategories(categories.slice(0, 6), used(6), "6"))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test("entries without a category don't count", () => {
    expect(ids(topCategories(categories, [{ categoryId: null }, { categoryId: 4 }], ""))).toEqual([4, 1, 2, 3, 5]);
  });
});
