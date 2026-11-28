import { describe, expect, test } from "bun:test";
import { bigSteps, dateGaps, niceCeil, rangesFor, shortDay, spanCaption, spanWords, steadyWindow, timeTicks, windowAnchor } from "./chart-span";

const RANGES = [
  { value: "1M", days: 30 },
  { value: "3M", days: 92 },
  { value: "1Y", days: 366 },
  { value: "All", days: 0 },
];
const t = (day: string) => Date.parse(day);
const labels = (from: string, to: string, max?: number) => {
  const { ticks, label } = timeTicks(t(from), t(to), max);
  return ticks.map(label);
};

describe("range buttons", () => {
  test("a range is offered only when it shows clearly less than everything", () => {
    // Ten weeks saved: "1Y" and "3M" would draw the same line as "All".
    expect(rangesFor(RANGES, 70).map((r) => r.value)).toEqual(["1M", "All"]);
    expect(rangesFor(RANGES, 95).map((r) => r.value)).toEqual(["1M", "All"]);
    expect(rangesFor(RANGES, 120).map((r) => r.value)).toEqual(["1M", "3M", "All"]);
    expect(rangesFor(RANGES, 800).map((r) => r.value)).toEqual(["1M", "3M", "1Y", "All"]);
  });

  test("with a few weeks saved, only All is left", () => {
    expect(rangesFor(RANGES, 30).map((r) => r.value)).toEqual(["All"]);
    expect(rangesFor(RANGES, 0).map((r) => r.value)).toEqual(["All"]);
  });
});

describe("naming a window", () => {
  const today = "2026-11-29";
  const thirty = { days: 30, words: "30 days" };

  test("the range's own words only when the window is about that long and ends today", () => {
    expect(spanWords("2026-10-30", "2026-11-29", today, thirty)).toBe("30 days");
    expect(spanWords("2026-10-28", "2026-11-28", today, thirty)).toBe("30 days");
  });

  test("a window that starts elsewhere says when it starts", () => {
    expect(spanWords("2026-09-20", "2026-11-29", today, thirty)).toBe("since Sep 20");
    expect(spanWords("2026-09-20", "2026-11-29", today)).toBe("since Sep 20");
    expect(spanWords("2025-12-20", "2026-11-29", today)).toBe("since Dec 20, 2025");
    expect(spanCaption("2026-09-20", "2026-11-29", today)).toBe("Since Sep 20");
  });

  test("a window that stopped before today gives its dates, the year only when it isn't this one", () => {
    expect(spanWords("2026-10-30", "2026-11-04", today, thirty)).toBe("Oct 30 – Nov 4");
    expect(spanWords("2026-11-02", "2026-11-25", today)).toBe("Nov 2 – 25");
    expect(spanWords("2025-12-30", "2026-01-02", today)).toBe("Dec 30, 2025 – Jan 2, 2026");
  });

  test("short days are written out by hand", () => {
    expect(shortDay("2026-09-20")).toBe("Sep 20");
    expect(shortDay("2026-09-20", "2026-11-29")).toBe("Sep 20");
    expect(shortDay("2025-09-20", "2026-11-29")).toBe("Sep 20, 2025");
  });
});

describe("axis ticks", () => {
  test("month starts on a span of a few months", () => {
    expect(labels("2026-09-20", "2026-11-29")).toEqual(["Oct", "Nov"]);
    expect(labels("2026-06-15", "2026-11-29")).toEqual(["Jul", "Aug", "Sep", "Oct", "Nov"]);
  });

  test("longer spans step by whole months, January with its year", () => {
    expect(labels("2026-01-10", "2026-11-29")).toEqual(["Mar", "May", "Jul", "Sep", "Nov"]);
    expect(labels("2025-09-01", "2026-11-29")).toEqual(["Oct", "2026", "Apr", "Jul", "Oct"]);
    expect(labels("2022-03-01", "2026-11-29")).toEqual(["2023", "2024", "2025", "2026"]);
  });

  test("Mondays on a span with fewer than two month starts", () => {
    // Oct 30 (a Friday) to Nov 29: Mondays Nov 2, 9, 16, 23.
    expect(labels("2026-10-30", "2026-11-29")).toEqual(["Nov 2", "Nov 9", "Nov 16", "Nov 23"]);
    expect(labels("2026-10-05", "2026-11-14")).toEqual(["Oct 5", "Oct 19", "Nov 2"]);
  });

  test("days on a span under a week and a half", () => {
    expect(labels("2026-11-25", "2026-11-29")).toEqual(["Nov 25", "Nov 26", "Nov 27", "Nov 28", "Nov 29"]);
    expect(labels("2026-11-21", "2026-11-29")).toEqual(["Nov 21", "Nov 23", "Nov 25", "Nov 27", "Nov 29"]);
  });

  test("never more than asked for", () => {
    for (const [from, to] of [["2020-01-01", "2026-11-29"], ["2026-01-01", "2026-12-31"], ["2026-10-01", "2026-11-29"], ["2026-11-01", "2026-11-29"]]) {
      expect(timeTicks(t(from), t(to), 4).ticks.length).toBeLessThanOrEqual(4);
    }
  });
});

describe("projections only from a steady window", () => {
  const today = "2026-11-29";
  const daily = (days: number, value: (i: number) => number) =>
    Array.from({ length: days + 1 }, (_, i) => ({ date: new Date(t(today) - (days - i) * 86_400_000).toISOString().slice(0, 10), value: value(i) }));

  test("a slow, even drift carries forward", () => {
    expect(steadyWindow(daily(90, (i) => 1000 + i * 2), today)).toBe(true);
  });

  test("one jump in the window keeps it from being a trend", () => {
    expect(steadyWindow(daily(90, (i) => (i < 40 ? 4000 : 1000)), today)).toBe(false);
  });

  test("too short a history, or a long unsaved stretch, says too little", () => {
    expect(steadyWindow(daily(40, (i) => 1000 + i), today)).toBe(false);
    const gappy = daily(90, (i) => 1000 + i).filter((_, i) => i < 30 || i > 60);
    expect(steadyWindow(gappy, today)).toBe(false);
  });
});

describe("where a window starts", () => {
  const saved = ["2026-09-20", "2026-10-02", "2026-10-04", "2026-11-02", "2026-11-05", "2026-11-25", "2026-11-29"].map((date) => ({ date }));

  test("the last saved day on or before its start, while that's within a week of it", () => {
    expect(windowAnchor(saved, "2026-10-08")?.date).toBe("2026-10-04");
    expect(windowAnchor(saved, "2026-11-04")?.date).toBe("2026-11-02");
  });

  test("after a longer stretch with nothing saved, the first day saved inside the window, so 30 days never draws eight weeks", () => {
    expect(windowAnchor(saved, "2026-10-30")?.date).toBe("2026-11-02");
  });

  test("only days before the window's own end count, and everything starts at the first day", () => {
    expect(windowAnchor(saved, "2026-11-26", "2026-11-29")?.date).toBe("2026-11-25");
    expect(windowAnchor(saved, "2026-11-27", "2026-11-29")?.date).toBe("2026-11-25");
    expect(windowAnchor(saved, "")?.date).toBe("2026-09-20");
    expect(windowAnchor([], "2026-11-01")).toBeNull();
  });
});

describe("gaps in a saved series", () => {
  test("a week or more with nothing saved breaks the line; a few quiet days don't", () => {
    expect(dateGaps(["2026-10-02", "2026-10-04", "2026-11-02", "2026-11-05", "2026-11-12", "2026-11-25"])).toEqual([
      { from: "2026-10-04", to: "2026-11-02" },
      { from: "2026-11-12", to: "2026-11-25" },
    ]);
    expect(dateGaps(["2026-11-01", "2026-11-08"])).toEqual([]);
    expect(dateGaps(["2026-11-01", "2026-11-09"])).toEqual([{ from: "2026-11-01", to: "2026-11-09" }]);
  });
});

describe("big steps", () => {
  const point = (date: string, cash: number, stock: number, debts: number) => ({ date, value: cash + stock - debts, parts: { cash, stock, debts: -debts } });

  test("a step of a tenth of the usual level or more, with the part that moved most", () => {
    const steps = bigSteps([point("2026-11-02", 100, 100, 0), point("2026-11-03", 101, 99, 0), point("2026-11-05", 101, 160, 0), point("2026-11-25", 105, 162, 60)]);
    expect(steps).toEqual([
      { date: "2026-11-05", from: "2026-11-03", change: 61, part: "stock", partChange: 61 },
      { date: "2026-11-25", from: "2026-11-05", change: -54, part: "debts", partChange: -60 },
    ]);
  });

  test("a steady series has none", () => {
    expect(bigSteps([point("2026-11-01", 100, 100, 0), point("2026-11-02", 102, 101, 0), point("2026-11-03", 101, 104, 0)])).toEqual([]);
    expect(bigSteps([point("2026-11-01", 100, 100, 0)])).toEqual([]);
  });
});

describe("round axis tops", () => {
  test("the smallest round figure at or above the largest bar", () => {
    expect(niceCeil(177_855)).toBe(200_000);
    expect(niceCeil(36_120)).toBe(40_000);
    expect(niceCeil(1_339)).toBe(1_500);
    expect(niceCeil(250)).toBe(250);
    expect(niceCeil(7)).toBe(8);
    expect(niceCeil(0)).toBe(1);
  });
});
