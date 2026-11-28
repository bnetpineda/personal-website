/** How many categories a phone shows in the entry form before "All categories". */
export const SHOWN_CATEGORIES = 5;

/**
 * The categories a phone offers first: the ones past entries used most (then the owner's order), the same set and
 * order in the Add and Edit sheets, so a category keeps its place. The chosen one (an entry's own category) is added
 * after them when it isn't one of them, rather than pushing one out. Everything, when that is about as many.
 */
export function topCategories<C extends { id: number }>(options: C[], usage: readonly { categoryId: number | null }[], chosen: string, count = SHOWN_CATEGORIES): C[] {
  if (options.length <= count + 1) return options;
  const uses = new Map<number, number>();
  for (const { categoryId } of usage) if (categoryId != null) uses.set(categoryId, (uses.get(categoryId) ?? 0) + 1);
  const top = options
    .map((category, order) => ({ category, order, uses: uses.get(category.id) ?? 0 }))
    .sort((a, b) => b.uses - a.uses || a.order - b.order)
    .slice(0, count)
    .map(({ category }) => category);
  const picked = options.find((c) => String(c.id) === chosen);
  if (picked && !top.includes(picked)) top.push(picked);
  return top;
}
