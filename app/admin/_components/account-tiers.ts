import { shortDayLabel } from "@/lib/finance/dates";

/*
 * How much an account's state matters, on the same scale as Needs you: broken (red, OctagonAlert), out of date or
 * due (amber, Clock), fine (muted, CircleCheck), or nothing going on (muted, CirclePause: paused, not connected).
 * Pure, so the scale is tested and shared; StatusLabel (status-label.tsx) draws it the same way on every page.
 */
export type Tier = "failure" | "stale" | "ok" | "idle";

/** A synced account's tier from its `connectionStatus` ("Sync failed", "Out of date", "Up to date", "Paused"…). */
export function connectionTier(status: { label: string; attention: boolean }): Tier {
  if (status.label === "Sync failed" || status.label === "History failed") return "failure";
  if (status.attention) return "stale";
  return status.label === "Up to date" ? "ok" : "idle";
}

/**
 * The words an account's state is said in, on every page, and the tier each one is drawn in. Synced accounts use
 * `connectionStatus`'s words; statement banks, hand-entered accounts and debts say when something is due.
 */
const STATUS_TIERS: Record<string, Tier> = {
  "Sync failed": "failure",
  "History failed": "failure",
  "Out of date": "stale",
  "Statement due": "stale",
  "Nothing imported": "stale",
  "No balance yet": "stale",
  "Value due": "stale",
  "Balance due": "stale",
  "Up to date": "ok",
  Paused: "idle",
  Syncing: "idle",
  "Not connected": "idle",
};

/** The tier of one of the shared status words, or null for text that isn't a status ("Statement", "Debt"). */
export function statusTier(label: string): Tier | null {
  return STATUS_TIERS[label.trim()] ?? null;
}

/** "as of Nov 24", or "as of today": how current a balance is, said under it. */
export function asOfLabel(day: string, today: string): string {
  return day === today ? "as of today" : `as of ${shortDayLabel(day)}`;
}
