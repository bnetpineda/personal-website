/*
 * Single source of truth for finance enums, labels and colors.
 * Imported by the DB schema (pgEnum values), server code and client components alike,
 * so it must stay free of server-only imports.
 */

export const BASE_CURRENCY = "PHP";
export const TIMEZONE = "Asia/Manila";

export const ASSET_CLASSES = ["stock", "etf", "crypto", "fund", "bond", "cash", "real_estate", "other"] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

/**
 * Asset classes are drawn in the `--chart-*` tokens: muted tones of their own (no lime, green, amber or red, and none of
 * the category colours), stepped for each theme in app/globals.css.
 */
export const ASSET_CLASS_META: Record<AssetClass, { label: string; plural: string; color: string }> = {
  stock: { label: "Stock", plural: "Stocks", color: "var(--chart-2)" },
  etf: { label: "ETF", plural: "ETFs", color: "var(--chart-5)" },
  crypto: { label: "Crypto", plural: "Crypto", color: "var(--chart-4)" },
  fund: { label: "Fund", plural: "Funds / UITF", color: "var(--chart-6)" },
  bond: { label: "Bond", plural: "Bonds", color: "var(--chart-7)" },
  cash: { label: "Cash", plural: "Cash", color: "var(--chart-1)" },
  real_estate: { label: "Real estate", plural: "Real estate", color: "var(--chart-8)" },
  other: { label: "Other", plural: "Other", color: "var(--chart-9)" },
};

/** Manual accounts are valued by hand ("manual"); the quote sources stay for the database enum. */
export const PRICE_SOURCES = ["manual", "coingecko", "finnhub"] as const;

export const CASH_FLOW_KINDS = ["income", "expense"] as const;
export type CashFlowKind = (typeof CASH_FLOW_KINDS)[number];

export const RECURRENCE_FREQUENCIES = [
  "weekly",
  "biweekly",
  "semimonthly",
  "monthly",
  "quarterly",
  "semiannual",
  "yearly",
] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const RECURRENCE_FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  weekly: "Weekly",
  biweekly: "Every 2 weeks",
  semimonthly: "Twice a month",
  monthly: "Monthly",
  quarterly: "Every 3 months",
  semiannual: "Every 6 months",
  yearly: "Yearly",
};

export const LIABILITY_KINDS = ["credit_card", "loan", "bnpl", "other"] as const;
export type LiabilityKind = (typeof LIABILITY_KINDS)[number];

export const LIABILITY_KIND_LABELS: Record<LiabilityKind, string> = {
  credit_card: "Credit card",
  loan: "Loan",
  bnpl: "Buy now, pay later",
  other: "Other debt",
};

/**
 * What a goal measures. Every measure but "manual" reads a live figure: net worth, cash (bank balances
 * and cash held in accounts), investments (everything but cash), or the emergency fund, whose target is
 * a number of months of average spending covered by cash.
 */
export const GOAL_MEASURES = ["emergency_fund", "net_worth", "cash", "investments", "manual"] as const;
export type GoalMeasure = (typeof GOAL_MEASURES)[number];

export const GOAL_MEASURE_LABELS: Record<GoalMeasure, string> = {
  emergency_fund: "Emergency fund",
  net_worth: "Net worth",
  cash: "Cash",
  investments: "Investments",
  manual: "Amount I enter",
};

/** Fiat currencies supported by both CoinGecko (vs_currencies) and Frankfurter (FX). */
export const CURRENCIES = ["PHP", "USD", "EUR", "JPY", "SGD", "HKD", "GBP", "AUD", "CAD", "CNY", "KRW"] as const;

/**
 * The colours offered for a category. A category stores one of these hexes (the database checks for a hex, and what is
 * stored is data, so the values stay as they were); it is drawn in the palette colour the hex stands for
 * (`categoryColor`): a theme token (`--category-1` … `--category-14` in app/globals.css) tuned for the cream and the
 * dark surfaces. The palette keeps clear of the colours that already mean something: the brand lime (selected,
 * primary), green (money in, gains), red (losses, errors) and amber (out of date); the asset classes and the cash-flow
 * series have colours of their own.
 */
export const CATEGORY_COLORS = [
  "#FF4D50",
  "#FF8A3D",
  "#FACC00",
  "#b6f23a",
  "#8AE500",
  "#00B3A4",
  "#0099FF",
  "#7A83FF",
  "#E879F9",
  "#A8A29E",
] as const;

/** A category's display colour: a palette slot (`var(--category-n)`). */
const categoryToken = (slot: number) => `var(--category-${slot})`;

/**
 * What each stored hex is drawn as: its slot, the colour's name (what a colour picker reads out), and its spare: one of
 * the four spare colours (slots 11-14), a different hue well away from it (not a shade of it), for a second category of
 * a kind with the same colour. The spares are spread so the seeded categories that share a colour each get their own.
 */
const CATEGORY_SLOTS: Record<string, { slot: number; name: string; spare: number }> = {
  "#ff4d50": { slot: 1, name: "Rose", spare: 13 },
  "#ff8a3d": { slot: 2, name: "Tangerine", spare: 11 },
  "#facc00": { slot: 3, name: "Peach", spare: 11 },
  "#b6f23a": { slot: 4, name: "Violet", spare: 13 },
  "#8ae500": { slot: 5, name: "Pine", spare: 12 },
  "#00b3a4": { slot: 6, name: "Teal", spare: 14 },
  "#0099ff": { slot: 7, name: "Sky", spare: 14 },
  "#7a83ff": { slot: 8, name: "Indigo", spare: 11 },
  "#e879f9": { slot: 9, name: "Orchid", spare: 12 },
  "#a8a29e": { slot: 10, name: "Grey", spare: 11 },
};

/** The spare colours (navy, lavender, ice, mauve), in the order they're handed out once a category's own spare is taken. */
export const CATEGORY_SPARES = [11, 12, 13, 14].map(categoryToken);

/**
 * The hue (0-360) and saturation (0-1) of a hex, to keep a colour stored outside the palette off the reserved ones.
 */
function hueSaturation(hex: string): [number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return [0, 0];
  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s];
}

/**
 * How a category's stored colour is drawn. A palette hex becomes its slot's token (so dark mode gets its own step); a
 * colour from outside the palette is kept, unless it is lime, green or amber, which mean something else here: those
 * become the palette's pine (greens) or peach (ambers). Anything that isn't a stored hex (a token, a colour already
 * worked out by `distinctCategoryColors`) passes through unchanged, so drawing twice is harmless.
 */
export function categoryColor(stored: string): string {
  const key = stored.trim().toLowerCase();
  const known = CATEGORY_SLOTS[key];
  if (known) return categoryToken(known.slot);
  if (!/^#[0-9a-f]{6}$/.test(key)) return stored;
  const [hue, saturation] = hueSaturation(key);
  if (saturation >= 0.35 && hue >= 40 && hue < 70) return categoryToken(3);
  if (saturation >= 0.35 && hue >= 70 && hue <= 170) return categoryToken(5);
  return stored;
}

/** The spare colour for a second category of a kind stored with this colour (null: not a palette colour). */
export function categorySpare(stored: string): string | null {
  const known = CATEGORY_SLOTS[stored.trim().toLowerCase()];
  return known ? categoryToken(known.spare) : null;
}

/** A palette colour's name ("Rose"), for a colour picker's labels; the hex for anything else. */
export function categoryColorName(stored: string): string {
  return CATEGORY_SLOTS[stored.trim().toLowerCase()]?.name ?? stored;
}
