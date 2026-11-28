import { describe, expect, test } from "bun:test";

/*
 * On a phone, a grid that only sets its columns from a breakpoint up (`lg:grid-cols-5`) falls back to one implicit
 * column, and that column grows to fit the longest one-line text inside it (a truncated schedule or account name), so
 * the whole page scrolls sideways. `grid-cols-1` below the breakpoint is a column that can shrink: text truncates.
 */
describe("phone grids", () => {
  test("a grid whose columns start at a breakpoint also sets grid-cols-1 below it", async () => {
    const offenders: string[] = [];
    for await (const file of new Bun.Glob("**/*.tsx").scan({ cwd: import.meta.dir })) {
      const source = await Bun.file(`${import.meta.dir}/${file}`).text();
      for (const [, classes] of source.matchAll(/(?:className=|cn\(\s*)"([^"]*)"/g)) {
        const tokens = classes.split(/\s+/);
        if (!tokens.includes("grid")) continue;
        const fromBreakpoint = tokens.some((t) => /^(sm|md|lg|xl|2xl):grid-cols-/.test(t));
        const below = tokens.some((t) => /^grid-cols-/.test(t));
        if (fromBreakpoint && !below) offenders.push(`${file}: ${classes}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
