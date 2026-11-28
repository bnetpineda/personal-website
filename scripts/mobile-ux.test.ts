import { describe, expect, test } from "bun:test";
import { MOBILE_AREAS, MOBILE_CHECKS, MOBILE_PAGES, MOBILE_TASKS, linear, median, overallMobile, scoreMobile, scorePanel, sheetScore, taskScore, type MobileMeasurement, type Panel, type PhonePage, type SheetMetrics } from "./mobile-ux";

const goodPage: PhonePage = {
  path: "/admin", ok: true, screens: 3, overflowX: false, offscreen: 0, cutText: 0, truncated: 2, wrappedControls: 0, wrappedGroups: 0, overlaps: 0,
  hiddenByBar: false, squeezedText: 0, orphanCells: 0, clippedTables: 0, targets: 40, targets44: 40, targets48: 36, targetsTiny: 0, crowded: 0, textChars: 1000,
  tinyChars: 0, monoProse: 0, longProse: 0, fontSizes: 6, contrastChars: 1000, lowContrastChars: 0, darkContrastChars: 1000, darkLowContrastChars: 0,
  shadowsPerScreen: 2, boxesPerScreen: 6, deepNesting: 0, firstContentY: 140, chromeRatio: 0.15, navVisible: true, currentMarked: true, addVisible: true, cls: 0,
};
const goodSheet: SheetMetrics = { name: "Add", fullWidth: true, bottomAnchored: true, fits: true, primaryVisible: true, inputs: 4, inputsOk: 4, closeOk: true, titled: true };

function measurement(overrides: Partial<MobileMeasurement> = {}): MobileMeasurement {
  return {
    measuredAt: "2026-11-28T00:00:00.000Z",
    sourceHash: "abc",
    production: true,
    buildId: "build",
    device: { name: "Pixel 10", width: 412, height: 915, screenHeight: 923, dpr: 2.625 },
    pages: Object.fromEntries(Object.entries(MOBILE_PAGES).map(([id, path]) => [id, { ...goodPage, path }])),
    tasks: Object.fromEntries(Object.entries(MOBILE_TASKS).map(([id, task]) => [id, { actions: task.budget }])),
    sheets: [goodSheet, { ...goodSheet, name: "Needs you", primaryVisible: null, inputs: 0, inputsOk: 0 }],
    checks: Object.fromEntries(Object.keys(MOBILE_CHECKS).map((id) => [id, true])),
    navMs: [500, 600, 700],
    screenshots: ".mobile-ux/shots",
    ...overrides,
  };
}

const panel = (ratings: number[], sourceHash = "abc"): Panel => ({
  sourceHash,
  judgedAt: "2026-11-28T00:00:00.000Z",
  measuredAt: "2026-11-28T00:00:00.000Z",
  verdicts: ratings.map((rating, i) => ({ judge: `judge-${i}`, lens: "test", rating, issues: [] })),
});

describe("mobile score", () => {
  test("the areas add up to 10", () => {
    expect(Object.values(MOBILE_AREAS).reduce((sum, area) => sum + area.maximum, 0)).toBe(10);
  });

  test("a phone-native measurement scores full marks and is accepted with a panel that agrees", () => {
    const result = scoreMobile(measurement());
    expect(result.total).toBe(10);
    expect(result.blockers).toEqual([]);
    expect(result.accepted).toBe(true);
    const judged = scorePanel(panel([9, 9.2, 9.5]), "abc");
    expect(overallMobile(result, judged)).toEqual({ total: 9.2, accepted: true });
  });

  test("the panel caps the measured score, and no panel means not accepted", () => {
    const result = scoreMobile(measurement());
    expect(overallMobile(result, scorePanel(panel([7, 7.5, 8]), "abc")).total).toBe(7.5);
    expect(overallMobile(result, null).accepted).toBe(false);
  });

  test("a panel for another source doesn't count, and one low judge blocks acceptance", () => {
    expect(scorePanel(panel([9.5, 9.5, 9.5], "old"), "abc")).toBeNull();
    expect(scorePanel(panel([9.5, 9.5, 7.5]), "abc")?.accepted).toBe(false);
    expect(scorePanel(panel([9, 9, 9, 9]), "abc")?.accepted).toBe(true);
  });

  test("scrolling sideways blocks acceptance", () => {
    const pages = measurement().pages;
    pages.portfolio = { ...pages.portfolio!, overflowX: true };
    const result = scoreMobile(measurement({ pages }));
    expect(result.blockers.join()).toContain("Scrolls sideways: portfolio");
    expect(result.accepted).toBe(false);
  });

  test("a page or task the measurement left out counts as the worst result, not a crash", () => {
    const pages = measurement().pages;
    delete pages.tax;
    const tasks = measurement().tasks;
    delete tasks["open-entry"];
    const result = scoreMobile(measurement({ pages, tasks }));
    expect(result.total).toBeLessThan(9.5);
    expect(result.blockers.join()).toContain("tax");
    expect(result.blockers.join()).toContain("Open an entry");
  });

  test("a dev server can't earn the speed half", () => {
    const stability = scoreMobile(measurement({ production: false })).areas.find((a) => a.id === "stability")!;
    expect(stability.score).toBe(0.25);
  });

  test("heavy, boxy screens lose visual calm", () => {
    const pages = Object.fromEntries(Object.entries(measurement().pages).map(([id, page]) => [id, { ...page!, shadowsPerScreen: 12, boxesPerScreen: 22, firstContentY: 420 }]));
    const calm = scoreMobile(measurement({ pages })).areas.find((a) => a.id === "calm")!;
    expect(calm.score).toBeCloseTo(0.7, 5);
  });
});

describe("helpers", () => {
  test("linear runs from bad to good and clamps", () => {
    expect(linear(0, 0, 10)).toBe(1);
    expect(linear(5, 0, 10)).toBe(0.5);
    expect(linear(20, 0, 10)).toBe(0);
    expect(linear(0.95, 0.95, 0.6)).toBe(1);
  });

  test("task score: within budget is full, each extra action costs a budget's worth", () => {
    expect(taskScore(1, 1)).toBe(1);
    expect(taskScore(2, 1)).toBe(0);
    expect(taskScore(3, 2)).toBe(0.5);
    expect(taskScore(0, 0)).toBe(1);
    expect(taskScore(1, 0)).toBe(0);
    expect(taskScore(null, 3)).toBe(0);
  });

  test("a sheet that hides its main action below the fold loses points", () => {
    expect(sheetScore(goodSheet)).toBeCloseTo(1, 10);
    expect(sheetScore({ ...goodSheet, primaryVisible: false })).toBeCloseTo(0.8, 5);
    expect(sheetScore({ ...goodSheet, primaryVisible: null })).toBeCloseTo(1, 10);
  });

  test("median of even and odd lists", () => {
    expect(median([7, 9, 8])).toBe(8);
    expect(median([7, 9, 8, 10])).toBe(8.5);
  });
});
