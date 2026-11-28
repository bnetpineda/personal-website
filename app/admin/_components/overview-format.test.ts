import { describe, expect, test } from "bun:test";
import { categoryColor } from "@/lib/finance/constants";
import { accountName, changeSpan, chartSpan, distinctCategoryColors, foldedGroups, foldedRows, netWaitNote, openingNote, sheetYears, staleBalancesLabel } from "./overview-format";

describe("the net worth hero's out-of-date link", () => {
  test("counts balances, in the Needs you sheet's words", () => {
    expect(staleBalancesLabel(4)).toBe("4 balances out of date");
    expect(staleBalancesLabel(1)).toBe("1 balance out of date");
  });
});

describe("why the month's net can't be worked out yet", () => {
  test("names the statement it needs, in plain words, short enough for the figure's place", () => {
    expect(netWaitNote(["Wise"], false)).toBe("Needs the Wise statement");
    expect(netWaitNote(["Wise", "MariBank"], false)).toBe("Needs Wise and MariBank statements");
    expect(netWaitNote(["Wise", "MariBank", "GoTyme"], false)).toBe("Needs 3 statements");
    expect(netWaitNote([], false)).toBe("Needs every statement");
  });

  test("a month still to come says so instead", () => {
    expect(netWaitNote(["Wise"], true)).toBe("Not yet");
  });
});

describe("why the Overview opens on an earlier month", () => {
  const rows = (list: [string, "income" | "expense"][]) => list.map(([month, kind]) => ({ month, kind }));
  const none = () => [];

  test("says what the later months are missing, and which statements they wait for", () => {
    const recorded = rows([["2026-09", "income"], ["2026-09", "expense"], ["2026-10", "expense"], ["2026-11", "expense"]]);
    expect(openingNote("2026-09", "2026-11", recorded, none)).toEqual(["Oct and Nov have no income yet"]);
    const waiting = (m: string) => (m === "2026-10" ? ["Wise", "MariBank"] : ["MariBank"]);
    expect(openingNote("2026-09", "2026-11", recorded, waiting)).toEqual(["Oct and Nov have no income yet", "Wise and MariBank statements due"]);
  });

  test("one month, a run of months, a new year, and the other side missing", () => {
    expect(openingNote("2026-10", "2026-11", rows([["2026-11", "income"]]), none)).toEqual(["Nov has no spending yet"]);
    expect(openingNote("2026-07", "2026-11", [], () => ["Wise"])).toEqual(["Nothing recorded in Aug–Nov yet", "Wise statement due"]);
    expect(openingNote("2025-12", "2026-01", rows([["2026-01", "expense"]]), none)).toEqual(["Jan has no income yet"]);
    expect(openingNote("2025-11", "2026-01", rows([["2025-12", "expense"], ["2026-01", "expense"]]), none)).toEqual(["Dec 2025 and Jan 2026 have no income yet"]);
  });

  test("months missing different sides say so plainly", () => {
    const recorded = rows([["2026-10", "expense"], ["2026-11", "income"]]);
    expect(openingNote("2026-09", "2026-11", recorded, none)).toEqual(["Oct and Nov are missing income or spending"]);
  });

  test("nothing to explain on this month", () => {
    expect(openingNote("2026-11", "2026-11", [], none)).toBeNull();
  });
});

describe("a chart's span", () => {
  test("names the months it covers, with the year once", () => {
    expect(chartSpan(["2026-02", "2026-03", "2026-09"])).toBe("Feb–Sep 2026");
    expect(chartSpan(["2025-11", "2026-09"])).toBe("Nov 2025–Sep 2026");
    expect(chartSpan(["2026-09"])).toBe("Sep 2026");
    expect(chartSpan([])).toBe("");
  });
});

describe("the net worth change's period", () => {
  test("the day it counts from, and how long ago: days up to a month and a half, then weeks, then months", () => {
    expect(changeSpan(30, "Oct 30")).toBe("since Oct 30, 30 days ago");
    expect(changeSpan(56, "Oct 4")).toBe("since Oct 4, 8 weeks ago");
    expect(changeSpan(200, "May 13")).toBe("since May 13, 7 months ago");
  });
});

describe("folding a phone list to its latest few", () => {
  test("whole days, newest first, until enough rows show", () => {
    expect(foldedGroups([1, 2, 1, 1, 1], 4)).toBe(3);
    expect(foldedGroups([1, 2, 1, 1, 1], 3)).toBe(2);
    // A busy first day shows whole rather than being cut in half.
    expect(foldedGroups([7, 1], 4)).toBe(1);
    expect(foldedGroups([1, 1], 4)).toBe(2);
    expect(foldedGroups([], 4)).toBe(0);
  });

  test("rows past the first few fold, unless pinned; one extra row never folds alone", () => {
    expect([...foldedRows(["a", "b", "c", "d", "e", "f"], 3)]).toEqual([3, 4, 5]);
    expect([...foldedRows(["a", "b", "c", "d"], 3)]).toEqual([]);
    expect([...foldedRows(["a", "b", "c", "d", "e"], 3, (row) => row === "e")]).toEqual([3]);
  });
});

describe("the phone month sheet", () => {
  test("lists this year up to this month, then whole earlier years back to the first records, newest first", () => {
    const years = sheetYears("2026-11", ["2025-03", "2026-10"]);
    expect(years.map((y) => y.year)).toEqual([2026, 2025]);
    expect(years[0].months).toHaveLength(11);
    expect(years[0].months.at(-1)).toBe("2026-11");
    expect(years[1].months).toHaveLength(12);
  });

  test("never more than three years, however old the records", () => {
    expect(sheetYears("2026-02", ["2019-01"]).map((y) => y.year)).toEqual([2026, 2025, 2024]);
  });

  test("this year alone when nothing is recorded, or only months still to come", () => {
    expect(sheetYears("2026-02", []).map((y) => y.year)).toEqual([2026]);
    expect(sheetYears("2026-02", ["2027-01"]).map((y) => y.year)).toEqual([2026]);
  });
});

describe("account names on activity rows", () => {
  test("a statement's account reads as the bank is named everywhere else", () => {
    expect(accountName("GOTYME")).toBe("GoTyme");
    expect(accountName("WISE")).toBe("Wise");
    expect(accountName(" maribank ")).toBe("MariBank");
    expect(accountName("IBKR")).toBe("IBKR");
  });

  test("an account typed by hand is kept as typed, and a blank one is left out", () => {
    expect(accountName("Cash wallet")).toBe("Cash wallet");
    expect(accountName("")).toBeNull();
    expect(accountName("  ")).toBeNull();
    expect(accountName(null)).toBeNull();
  });
});

describe("category colours", () => {
  test("a stored palette hex is drawn in its slot's colour, whatever its case; other kinds keep their own", () => {
    const colors = distinctCategoryColors([
      { id: 3, kind: "expense", color: "#0099ff" },
      { id: 13, kind: "expense", color: "#A8A29E" },
      { id: 19, kind: "income", color: "#A8A29E" },
    ]);
    expect(colors.get(3)).toBe("var(--category-7)");
    expect(colors.get(13)).toBe("var(--category-10)");
    expect(colors.get(19)).toBe("var(--category-10)");
  });

  test("a second category of a kind with the same colour takes the spare that suits it, not a shade of the same hue", () => {
    const colors = distinctCategoryColors([
      { id: 10, kind: "expense", color: "#0099FF" },
      { id: 3, kind: "expense", color: "#0099ff" },
      { id: 8, kind: "expense", color: "#FF4D50" },
      { id: 27, kind: "expense", color: "#ff4d50" },
    ]);
    expect(colors.get(3)).toBe("var(--category-7)");
    expect(colors.get(10)).toBe("var(--category-14)");
    expect(colors.get(8)).toBe("var(--category-1)");
    expect(colors.get(27)).toBe("var(--category-13)");
  });

  test("an earlier category whose spare is taken leaves the other spares to their own categories", () => {
    // Teal and sky share a spare: the sky one (lower id) gets it, the teal one takes a spare nobody claims.
    const colors = distinctCategoryColors([
      { id: 1, kind: "expense", color: "#0099FF" },
      { id: 2, kind: "expense", color: "#00B3A4" },
      { id: 3, kind: "expense", color: "#0099FF" },
      { id: 4, kind: "expense", color: "#00B3A4" },
      { id: 5, kind: "expense", color: "#7A83FF" },
      { id: 6, kind: "expense", color: "#7A83FF" },
    ]);
    expect(colors.get(3)).toBe("var(--category-14)");
    expect(colors.get(6)).toBe("var(--category-11)");
    expect(colors.get(4)).toBe("var(--category-12)");
    expect(new Set(colors.values()).size).toBe(6);
  });

  test("once the four spares are taken, a shade; every category still gets its own colour", () => {
    const colors = distinctCategoryColors([1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, kind: "expense", color: "#FF4D50" })));
    expect(new Set(colors.values()).size).toBe(7);
    expect(colors.get(6)).toBe("color-mix(in oklab, var(--category-1) 60%, var(--foreground))");
  });

  test("archived categories come last, so a live category's colour doesn't depend on them", () => {
    const live = [{ id: 9, kind: "expense", color: "#E879F9" }];
    const withArchived = distinctCategoryColors([{ id: 2, kind: "expense", color: "#E879F9", archived: true }, ...live]);
    expect(withArchived.get(9)).toBe(distinctCategoryColors(live).get(9));
    expect(withArchived.get(2)).toBe("var(--category-12)");
  });

  test("colours already worked out pass through, so a form given the Overview's colours keeps them", () => {
    const first = distinctCategoryColors([
      { id: 1, kind: "expense", color: "#FF4D50" },
      { id: 2, kind: "expense", color: "#FF4D50" },
    ]);
    const again = distinctCategoryColors([...first].map(([id, color]) => ({ id, kind: "one", color })));
    expect([...again]).toEqual([...first]);
  });

  test("no category is ever drawn in the brand lime or a near-lime, even one stored outside the palette", () => {
    for (const color of ["#b6f23a", "#8AE500", "#9be22d", "#2ecc71"]) {
      const drawn = categoryColor(color);
      expect(drawn.startsWith("var(--category-")).toBe(true);
    }
    // A colour of the owner's own that means nothing else here is kept.
    expect(categoryColor("#A3785B")).toBe("#A3785B");
    // Tokens and worked-out colours pass through.
    expect(categoryColor("var(--chart-2)")).toBe("var(--chart-2)");
  });
});
