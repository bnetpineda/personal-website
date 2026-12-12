import { describe, expect, test } from "bun:test";
import { clayTitleLayout, titleHeight, titleWidth } from "./lettering";

describe("clay model titles", () => {
  test("the alphabet covers all 64 cells, with version punctuation", () => {
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-.";
    for (const [index, letter] of Array.from(letters).entries()) {
      const title = clayTitleLayout(letter)!;
      expect(title.tiles[0].index).toBe(index);
      expect(title.tiles[0].x + title.size / 2).toBe(titleWidth / 2);
    }
  });

  test("balances long names on word boundaries and preserves versions", () => {
    for (const [name, rows] of [
      ["Claude Opus 5.5", 1], ["GPT-6.3 Astra", 1],
      ["Gemini Pro Orchestrator Neon", 2], ["Muse Spark 1.3 Contributor", 2],
    ] as const) {
      const title = clayTitleLayout(name)!;
      expect(title.tiles).toHaveLength(name.replaceAll(" ", "").length);
      expect(new Set(title.tiles.map((tile) => tile.y)).size).toBe(rows);
      for (const tile of title.tiles) {
        const x = tile.x + title.size / 2;
        const y = tile.y + title.size / 2;
        expect(x > 0 && x < titleWidth && y > 0 && y < titleHeight).toBe(true);
      }
    }
  });

  test("prefers native text to unrecognizable or tiny lettering", () => {
    for (const name of ["", "  ", "Model 妙", "Example:free", "M".repeat(24)]) {
      expect(clayTitleLayout(name)).toBeNull();
    }
  });
});
