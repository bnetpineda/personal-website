import { createHash } from "node:crypto";

/*
 * Mobile score: how the finance admin looks and feels on a Pixel 10 (412x915 CSS px viewport, 2.625 DPR,
 * touch), out of 10. `bun run ux:mobile`.
 *
 * Two halves, and the lower one counts:
 *  - Measured: scripts/mobile-ux-probe.ts drives the real UI in an emulated Pixel 10 and records raw numbers
 *    (overflow, tap sizes, text sizes, contrast, heavy boxes per screen, taps per task, how sheets sit). This
 *    file turns them into a score; nothing is marked by hand.
 *  - Judged: a panel of independent reviewers (fresh agents with no project history, or people) rates the
 *    probe's screenshots with scripts/mobile-ux-judge.md. Numbers can't see "ugly"; a panel can. The panel's
 *    median is the judged score, and one judge far below the rest blocks acceptance.
 *
 * A measurement or a panel only counts for the exact source it was taken from, so any change to the admin
 * (or to these thresholds) makes the score STALE until it is measured and judged again.
 */

export const DEVICE = { name: "Pixel 10", width: 412, height: 915, screenHeight: 923, dpr: 2.625 } as const;

export const MOBILE_AREAS = {
  layout: { label: "Layout holds together", maximum: 2 },
  touch: { label: "Touch ergonomics", maximum: 2 },
  reading: { label: "Readability & type", maximum: 1.5 },
  calm: { label: "Visual calm & hierarchy", maximum: 2 },
  flows: { label: "Phone tasks & sheets", maximum: 2 },
  stability: { label: "Stability & speed", maximum: 0.5 },
} as const;
export type MobileArea = keyof typeof MOBILE_AREAS;

/** Every area must reach this share of its maximum, so a weak one can't hide in the total. */
export const MINIMUM_AREA_SHARE = 0.7;
export const TARGET = 9;
/** A judge this far under the target blocks acceptance even when the median clears it. */
export const LOWEST_JUDGE = 8;

export const MOBILE_PAGES = {
  overview: "/admin",
  portfolio: "/admin/holdings",
  earnings: "/admin/earnings",
  history: "/admin/history",
  goals: "/admin/goals",
  recurring: "/admin/recurring",
  accounts: "/admin/connections",
  "bank-activity": "/admin/connections/activity",
  categories: "/admin/categories",
  tax: "/admin/tax",
} as const;
export type MobilePage = keyof typeof MOBILE_PAGES;

/** Jobs done on a phone, and the most taps each should take (a tap, a typed field or a key; scrolling is free). */
export const MOBILE_TASKS = {
  "see-month": { label: "See the month's spending and income on opening, without scrolling", budget: 0 },
  "go-portfolio": { label: "Go to Portfolio", budget: 1 },
  "go-recurring": { label: "Go to Recurring", budget: 1 },
  "go-accounts": { label: "Go to Accounts", budget: 1 },
  "go-overview": { label: "Back to the Overview", budget: 1 },
  "portfolio-section": { label: "Switch Portfolio to Earnings", budget: 1 },
  "add-anywhere": { label: "Start adding an entry from another page", budget: 1 },
  "explain-alert": { label: "Open what needs you", budget: 1 },
  "search-entry": { label: "Find a past entry by word", budget: 3 },
  "jump-month": { label: "Jump six months back", budget: 2 },
  "filter-category": { label: "Filter activity to a category, then clear it", budget: 2 },
  "open-entry": { label: "Open an entry to change it", budget: 1 },
  "hide-amounts": { label: "Hide amounts", budget: 2 },
  "reach-categories": { label: "Open category management", budget: 2 },
  "reach-tax": { label: "Open the tax estimate", budget: 2 },
} as const;
export type MobileTask = keyof typeof MOBILE_TASKS;

export const MOBILE_CHECKS = {
  navEverywhere: "Every page has the bottom bar, labelled, in thumb reach",
  currentMarked: "The bottom bar marks where you are on every page",
  addEverywhere: "Add is on the first screen of every page",
  backClosesSheet: "Android back closes an open sheet and stays on the page",
  escReturnsFocus: "Closing a sheet puts focus back on what opened it",
  dirtyKept: "Tapping outside a half-filled sheet doesn't lose it",
  sheetsTitled: "Every sheet says what it is",
} as const;
export type MobileCheck = keyof typeof MOBILE_CHECKS;

export interface PhonePage {
  path: string;
  /** Loaded with its heading. */
  ok: boolean;
  /** Page height in screens. */
  screens: number;
  overflowX: boolean;
  /** Elements sticking out past the screen's edges (not inside a scroller). */
  offscreen: number;
  /** Text cut off without an ellipsis. */
  cutText: number;
  /** Text cut off with an ellipsis (reported, not scored). */
  truncated: number;
  /** Short button, tab or badge labels that wrap onto a second line. */
  wrappedControls: number;
  /** Rows of tabs, chips or buttons that wrap onto a second row. */
  wrappedGroups: number;
  /** Tap targets overlapping each other. */
  overlaps: number;
  /** The end of the page sits under the bottom bar. */
  hiddenByBar: boolean;
  /** Text squeezed into a column under 150px wide, running 4+ lines. */
  squeezedText: number;
  /** Grids whose last row leaves a hole. */
  orphanCells: number;
  /** Tables wider than the card they sit in, cut off at its edge. */
  clippedTables: number;
  targets: number;
  targets44: number;
  targets48: number;
  /** Under 24px: fails WCAG 2.5.8 outright. */
  targetsTiny: number;
  /** Targets under 44px with another target within 8px. */
  crowded: number;
  textChars: number;
  /** Characters set under 12px. */
  tinyChars: number;
  /** Monospace runs of more than 8 words (mono is for labels and numbers). */
  monoProse: number;
  /** Paragraphs of more than 40 words. */
  longProse: number;
  /** Distinct font sizes on the page. */
  fontSizes: number;
  contrastChars: number;
  lowContrastChars: number;
  darkContrastChars: number;
  darkLowContrastChars: number;
  /** Hard offset shadows per screen of scrolling, on average. */
  shadowsPerScreen: number;
  /** Bordered boxes per screen of scrolling, on average. */
  boxesPerScreen: number;
  /** Boxes inside boxes inside boxes. */
  deepNesting: number;
  /** Where the first piece of content (a card, a list, a table) starts, in px from the top. */
  firstContentY: number;
  /** Share of the screen taken by bars that stay put while scrolling. */
  chromeRatio: number;
  navVisible: boolean;
  currentMarked: boolean;
  addVisible: boolean;
  /** Cumulative layout shift while loading. */
  cls: number;
}

export interface SheetMetrics {
  name: string;
  fullWidth: boolean;
  bottomAnchored: boolean;
  fits: boolean;
  /** The sheet's main action is on screen without scrolling it; null when it has none. */
  primaryVisible: boolean | null;
  inputs: number;
  inputsOk: number;
  closeOk: boolean | null;
  titled: boolean;
}

export interface MobileMeasurement {
  measuredAt: string;
  sourceHash: string;
  production: boolean;
  buildId: string | null;
  device: typeof DEVICE;
  pages: Partial<Record<MobilePage, PhonePage>>;
  tasks: Partial<Record<MobileTask, { actions: number | null; error?: string }>>;
  sheets: SheetMetrics[];
  checks: Partial<Record<MobileCheck, boolean | null>>;
  navMs: number[];
  /** Where the screenshots went (not committed: they show real figures). */
  screenshots: string;
}

export interface JudgeVerdict {
  judge: string;
  lens: string;
  rating: number;
  criteria?: Record<string, number>;
  issues: { severity: "high" | "medium" | "low"; screen: string; issue: string; fix?: string }[];
}

/** One panel per source: rerunning it until it says 9 would make the number meaningless. */
export interface Panel {
  sourceHash: string;
  judgedAt: string;
  /** measuredAt of the measurement whose screenshots were judged. */
  measuredAt: string;
  verdicts: JudgeVerdict[];
}

/** 1 at `good` or better, 0 at `bad` or worse, straight line between. */
export function linear(value: number, good: number, bad: number) {
  const share = (value - bad) / (good - bad);
  return Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return NaN;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Within budget earns the task in full; each extra action costs a budget's worth, a failed task nothing. */
export function taskScore(actions: number | null | undefined, budget: number) {
  if (actions == null) return 0;
  return actions <= budget ? 1 : Math.max(0, 1 - (actions - budget) / Math.max(budget, 1));
}

/** What a page the measurement left out counts as: the worst result. */
const UNMEASURED_PAGE: PhonePage = {
  path: "", ok: false, screens: 20, overflowX: true, offscreen: 20, cutText: 20, truncated: 0, wrappedControls: 20, wrappedGroups: 10,
  overlaps: 20, hiddenByBar: true, squeezedText: 20, orphanCells: 10, clippedTables: 10, targets: 1, targets44: 0, targets48: 0, targetsTiny: 10, crowded: 20,
  textChars: 1, tinyChars: 1, monoProse: 20, longProse: 20, fontSizes: 30, contrastChars: 1, lowContrastChars: 1, darkContrastChars: 1,
  darkLowContrastChars: 1, shadowsPerScreen: 30, boxesPerScreen: 40, deepNesting: 30, firstContentY: 900, chromeRatio: 1, navVisible: false,
  currentMarked: false, addVisible: false, cls: 1,
};

export function sheetScore(sheet: SheetMetrics) {
  return (
    0.3 * (sheet.fullWidth && sheet.fits ? 1 : 0) +
    0.15 * (sheet.bottomAnchored ? 1 : 0) +
    0.2 * (sheet.primaryVisible === false ? 0 : 1) +
    0.15 * (sheet.inputs ? sheet.inputsOk / sheet.inputs : 1) +
    0.1 * (sheet.closeOk === false ? 0 : 1) +
    0.1 * (sheet.titled ? 1 : 0)
  );
}

export function scoreMobile(m: MobileMeasurement) {
  const unmeasured: string[] = [];
  const pageIds = Object.keys(MOBILE_PAGES) as MobilePage[];
  const pages = pageIds.map((id) => {
    const page = m.pages[id];
    if (page?.ok) return page;
    unmeasured.push(page ? `${id} (didn't load)` : id);
    return UNMEASURED_PAGE;
  });
  const total = (pick: (p: PhonePage) => number) => sum(pages.map(pick));
  const average = (pick: (p: PhonePage) => number) => mean(pages.map(pick));
  const share = (pick: (p: PhonePage) => boolean) => mean(pages.map((p) => (pick(p) ? 1 : 0)));

  const taskRows = (Object.keys(MOBILE_TASKS) as MobileTask[]).map((id) => {
    const measured = m.tasks[id];
    if (!measured) unmeasured.push(`task "${MOBILE_TASKS[id].label}"`);
    const actions = measured?.actions ?? null;
    return { id, label: MOBILE_TASKS[id].label, budget: MOBILE_TASKS[id].budget, actions, score: taskScore(actions, MOBILE_TASKS[id].budget), error: measured ? measured.error : "not measured" };
  });
  const checkIds = Object.keys(MOBILE_CHECKS) as MobileCheck[];
  for (const id of checkIds) if (!(id in m.checks)) unmeasured.push(`check "${MOBILE_CHECKS[id]}"`);
  if (!m.sheets.length) unmeasured.push("sheets");

  const targets = total((p) => p.targets);
  const contrast = (low: number, all: number) => linear(low / Math.max(1, all), 0.003, 0.05);

  const parts: Record<MobileArea, number> = {
    layout:
      0.2 * share((p) => !p.overflowX) +
      0.1 * linear(total((p) => p.offscreen), 0, 10) +
      0.1 * linear(total((p) => p.cutText), 0, 10) +
      0.1 * linear(total((p) => p.clippedTables ?? 10), 0, 4) +
      0.1 * linear(total((p) => p.wrappedControls), 0, 12) +
      0.15 * linear(total((p) => p.wrappedGroups), 0, 5) +
      0.1 * linear(total((p) => p.overlaps), 0, 8) +
      0.05 * share((p) => !p.hiddenByBar) +
      0.1 * linear(total((p) => p.squeezedText), 0, 10),
    touch:
      0.45 * linear(total((p) => p.targets44) / Math.max(1, targets), 0.95, 0.6) +
      0.15 * linear(total((p) => p.targets48) / Math.max(1, targets), 0.85, 0.4) +
      0.15 * linear(total((p) => p.targetsTiny), 0, 6) +
      0.1 * linear(total((p) => p.crowded), 0, 15) +
      0.15 * (m.sheets.length ? mean(m.sheets.map(sheetScore)) : 0),
    reading:
      0.3 * linear(total((p) => p.tinyChars) / Math.max(1, total((p) => p.textChars)), 0.01, 0.1) +
      0.2 * linear(total((p) => p.monoProse), 0, 12) +
      0.15 * linear(total((p) => p.longProse), 0, 8) +
      0.15 * linear(average((p) => p.fontSizes), 7, 12) +
      0.1 * contrast(total((p) => p.lowContrastChars), total((p) => p.contrastChars)) +
      0.1 * contrast(total((p) => p.darkLowContrastChars), total((p) => p.darkContrastChars)),
    calm:
      0.25 * linear(average((p) => p.shadowsPerScreen), 3, 12) +
      0.2 * linear(average((p) => p.boxesPerScreen), 8, 22) +
      0.1 * linear(total((p) => p.deepNesting), 0, 10) +
      0.2 * linear(average((p) => p.firstContentY), 170, 420) +
      0.15 * linear(average((p) => p.chromeRatio), 0.17, 0.3) +
      0.1 * linear(total((p) => p.orphanCells), 0, 4),
    flows:
      0.6 * mean(taskRows.map((t) => t.score)) +
      0.25 * (m.sheets.length ? mean(m.sheets.map(sheetScore)) : 0) +
      0.15 * mean(checkIds.map((id) => (m.checks[id] === true ? 1 : 0))),
    // A dev server's timings say nothing about the installed app, so only a production build earns the speed half.
    stability: 0.5 * linear(average((p) => p.cls), 0.02, 0.2) + 0.5 * (m.production ? linear(median(m.navMs.length ? m.navMs : [Infinity]), 700, 2500) : 0),
  };

  const areas = (Object.keys(MOBILE_AREAS) as MobileArea[]).map((id) => ({
    id,
    label: MOBILE_AREAS[id].label,
    maximum: MOBILE_AREAS[id].maximum,
    score: parts[id] * MOBILE_AREAS[id].maximum,
  }));
  const measured = Math.round(sum(areas.map((a) => a.score)) * 1000) / 1000;

  const overflowing = pageIds.filter((id) => m.pages[id]?.overflowX);
  const blockers = [
    overflowing.length > 0 && `Scrolls sideways: ${overflowing.join(", ")}`,
    !m.production && "Not measured on a production build",
    unmeasured.length > 0 && `Not measured (measure again): ${unmeasured.join(", ")}`,
    ...taskRows.filter((t) => t.actions == null).map((t) => `Task can't be completed: ${t.label}${t.error ? ` (${t.error})` : ""}`),
  ].filter((b): b is string => Boolean(b));

  return {
    total: measured,
    maximum: 10,
    areas,
    tasks: taskRows,
    blockers,
    accepted: measured >= TARGET && blockers.length === 0 && areas.every((a) => a.score >= a.maximum * MINIMUM_AREA_SHARE),
  };
}

export function scorePanel(panel: Panel | null, hash: string) {
  if (!panel || panel.sourceHash !== hash || !panel.verdicts.length) return null;
  const ratings = panel.verdicts.map((v) => v.rating);
  const judged = median(ratings);
  const lowest = Math.min(...ratings);
  return { judged, lowest, verdicts: panel.verdicts, accepted: judged >= TARGET && lowest >= LOWEST_JUDGE };
}

/** The lower of the two, so neither a saturated measurement nor a generous panel can carry it alone. */
export function overallMobile(measured: ReturnType<typeof scoreMobile>, panel: ReturnType<typeof scorePanel>) {
  return {
    total: panel ? Math.min(measured.total, panel.judged) : measured.total,
    accepted: measured.accepted && panel != null && panel.accepted,
  };
}

/** Everything the score depends on: the admin UI, its components, the theme and how it's measured. */
export async function mobileSourceHash(root: URL) {
  const hash = createHash("sha256");
  const patterns = [
    "app/admin/**/*.{ts,tsx}",
    "components/ui/**/*.tsx",
    "components/theme-provider.tsx",
    "app/globals.css",
    "app/layout.tsx",
    "lib/dal.ts",
    "scripts/mobile-ux.ts",
    "scripts/mobile-ux-probe.ts",
    "scripts/mobile-ux-judge.md",
  ];
  const files = new Set<string>();
  for (const pattern of patterns)
    for await (const file of new Bun.Glob(pattern).scan({ cwd: Bun.fileURLToPath(root) })) if (!file.includes(".test.")) files.add(file.replaceAll("\\", "/"));
  for (const file of [...files].sort()) {
    hash.update(file);
    hash.update((await Bun.file(new URL(file, root)).text()).replaceAll("\r\n", "\n"));
  }
  return hash.digest("hex").slice(0, 16);
}

function report(result: ReturnType<typeof scoreMobile>, panel: ReturnType<typeof scorePanel>, overall: ReturnType<typeof overallMobile>, stalePanel: boolean) {
  for (const area of result.areas) {
    const low = area.score < area.maximum * MINIMUM_AREA_SHARE ? "  ← under 70%" : "";
    console.log(`${area.score.toFixed(2).padStart(5)} / ${area.maximum.toFixed(1)}  ${area.label}${low}`);
  }
  console.log(`\nMeasured: ${result.total.toFixed(1)}/10`);
  if (panel) {
    console.log(`Judged:   ${panel.judged.toFixed(1)}/10 (median of ${panel.verdicts.length}; lowest ${panel.lowest.toFixed(1)})`);
    for (const v of panel.verdicts) console.log(`  ${v.rating.toFixed(1).padStart(4)}  ${v.judge} (${v.lens})`);
  } else console.log(`Judged:   ${stalePanel ? "panel is for another source, doesn't count" : "no panel yet"} (see scripts/mobile-ux-judge.md)`);
  console.log(`\nOverall: ${overall.total.toFixed(1)}/10 — ${overall.accepted ? "ACCEPTED" : "NEEDS IMPROVEMENT"}`);
  const over = result.tasks.filter((t) => t.score < 1);
  if (over.length) {
    console.log("\nTasks over budget:");
    for (const t of over) console.log(`  ${t.label}: ${t.actions == null ? "failed" : `${t.actions} taps`} (budget ${t.budget})${t.error ? ` — ${t.error}` : ""}`);
  }
  if (result.blockers.length) console.log(`\nBlockers:\n  ${result.blockers.join("\n  ")}`);
  if (panel) {
    const high = panel.verdicts.flatMap((v) => v.issues.filter((i) => i.severity === "high").map((i) => `${i.screen}: ${i.issue} (${v.judge})`));
    if (high.length) console.log(`\nJudges' high-severity issues:\n  ${high.join("\n  ")}`);
  }
}

if (import.meta.main) {
  const root = new URL("../", import.meta.url);
  const hash = await mobileSourceHash(root);
  if (process.argv.includes("--hash")) {
    console.log(hash);
    process.exit(0);
  }
  const file = Bun.file(new URL("mobile-ux.json", root));
  const record = process.argv.find((a) => a.startsWith("--record-panel="))?.split("=")[1];
  if (record) {
    // Gathers judges' verdicts (one JSON file each) into mobile-ux.panel.json, for the measurement they judged.
    const measurement: MobileMeasurement = await file.json();
    if (measurement.sourceHash !== hash) throw new Error(`mobile-ux.json is for source ${measurement.sourceHash}, the admin is now ${hash}: measure and judge again.`);
    const verdicts: JudgeVerdict[] = [];
    for await (const name of new Bun.Glob("*.json").scan({ cwd: record })) {
      const verdict: JudgeVerdict = await Bun.file(`${record}/${name}`).json();
      if (typeof verdict.rating !== "number" || verdict.rating < 0 || verdict.rating > 10 || !Array.isArray(verdict.issues)) throw new Error(`${name} isn't a verdict`);
      verdicts.push(verdict);
    }
    if (verdicts.length < 3) throw new Error(`A panel needs at least 3 judges; ${record} has ${verdicts.length}.`);
    const panelPath = new URL("mobile-ux.panel.json", root);
    const previous: (Panel & { history?: { sourceHash: string; judgedAt: string; median: number; ratings: number[] }[] }) | null = (await Bun.file(panelPath).exists()) ? await Bun.file(panelPath).json() : null;
    if (previous?.sourceHash === hash) throw new Error("This source already has a panel. One panel per source: change the app, measure, then judge again.");
    const history = [...(previous?.history ?? []), ...(previous ? [{ sourceHash: previous.sourceHash, judgedAt: previous.judgedAt, median: median(previous.verdicts.map((v) => v.rating)), ratings: previous.verdicts.map((v) => v.rating) }] : [])];
    const panel = { sourceHash: hash, judgedAt: new Date().toISOString(), measuredAt: measurement.measuredAt, verdicts: verdicts.sort((a, b) => a.judge.localeCompare(b.judge)), history };
    await Bun.write(panelPath, JSON.stringify(panel, null, 2) + "\n");
    console.log(`Recorded ${verdicts.length} verdicts: median ${median(verdicts.map((v) => v.rating)).toFixed(1)}.`);
    process.exit(0);
  }
  if (!(await file.exists())) {
    console.error("No measurement yet. Run `bun run ux:mobile:probe` against the admin (a production build to count).");
    process.exit(1);
  }
  const measurement: MobileMeasurement = await file.json();
  const result = scoreMobile(measurement);
  const panelFile = Bun.file(new URL("mobile-ux.panel.json", root));
  const rawPanel: Panel | null = (await panelFile.exists()) ? await panelFile.json() : null;
  const panel = scorePanel(rawPanel, hash);
  const overall = overallMobile(result, panel);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ hash, stale: measurement.sourceHash !== hash, measured: result, panel, overall }, null, 2));
    process.exit(0);
  }
  console.log(`${DEVICE.name}, ${DEVICE.width}x${DEVICE.height}. Measured ${measurement.measuredAt} on ${measurement.production ? `production build ${measurement.buildId}` : "a dev server"}\n`);
  report(result, panel, overall, Boolean(rawPanel) && !panel);
  if (measurement.sourceHash !== hash) {
    console.log(`\nSTALE: measured against source ${measurement.sourceHash}, the admin is now ${hash}. Measure again; this score doesn't count.`);
    process.exitCode = 1;
  } else if (!overall.accepted) process.exitCode = 1;
}
