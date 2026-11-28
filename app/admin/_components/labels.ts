import type { BankFiling } from "@/lib/finance/imports/review";

/*
 * The admin's words for things that show on more than one page, so the same state never has two
 * names (a stale manual value was "Value due" on the Overview and "worth checking" on Accounts).
 */

export const TERMS = {
  income: "Income",
  /** Money out, actual or scheduled. Never "Expenses" on one page and "Spending" on another. */
  spending: "Spending",
  net: "Net",
  /** An amount nobody knows yet. Compact spots (tiles, cells) show "—" with this as its accessible name. */
  noData: "No data",
  /** A value entered by hand more than STALE_MANUAL_DAYS ago. */
  valueDue: "Value due",
  /** A debt balance entered by hand more than STALE_MANUAL_DAYS ago. */
  balanceDue: "Balance due",
} as const;

/** The marker beside a hand-entered account that hasn't been updated in a while. */
export function staleLabel(kind: "holding" | "debt"): string {
  return kind === "debt" ? TERMS.balanceDue : TERMS.valueDue;
}

const ENTRY_KIND_LABELS: Record<string, string> = {
  // Imported entries (lib/finance/imports/types.ts ENTRY_KINDS)
  payment: "Payment",
  transfer: "Transfer",
  reward: "Reward",
  dividend: "Dividend",
  interest: "Interest",
  fee: "Fee",
  tax: "Tax",
  trade: "Trade",
  other: "Other",
  // Cash flows and category rules
  income: TERMS.income,
  expense: TERMS.spending,
};

/** A stored kind (`expense`, `dividend`, …) in plain words. Unknown kinds are capitalised, never shown raw. */
export function entryKindLabel(kind: string): string {
  return ENTRY_KIND_LABELS[kind] ?? humanize(kind);
}

// ENTRY_STATUSES; the History page's Statuses note uses these same words.
const ENTRY_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  posted: "Posted",
  reviewed: "Reviewed",
  ignored: "Ignored",
  transfer: "Transfer",
};

/** A stored import status in plain words, matching the History page's explanation. */
export function entryStatusLabel(status: string): string {
  return ENTRY_STATUS_LABELS[status] ?? humanize(status);
}

function humanize(value: string): string {
  const words = value.replace(/[_-]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/**
 * How a bank statement line was filed, in Bank activity's words (decision 12 of .mobile-ux/R5-SPEC.md: plain words, and
 * no page that isn't in the navigation, such as "Transactions"). Counted lines are in the Overview's income or spending;
 * the rest are left out of it.
 */
export const BANK_FILING_WORDS: Record<BankFiling, string> = {
  posted: "Counted",
  transfer: "Transfer",
  ignored: "Ignored",
  duplicate: "Already logged",
  pending: "Not filed yet",
  investment: "Investment",
};

/** The statements a figure waits on, in plain words: "Needs the A statement", "Needs the A and B statements". */
export function needsStatements(banks: readonly string[]): string {
  if (!banks.length) return "Needs every statement";
  const names = banks.length > 1 ? `${banks.slice(0, -1).join(", ")} and ${banks.at(-1)}` : banks[0];
  return `Needs the ${names} ${banks.length === 1 ? "statement" : "statements"}`;
}
