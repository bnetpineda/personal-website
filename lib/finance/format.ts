import { BASE_CURRENCY } from "./constants";

const cache = new Map<string, Intl.NumberFormat>();

function formatter(key: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-PH", options);
    cache.set(key, f);
  }
  return f;
}

/** The true minus sign (U+2212): as wide as the plus and on its axis, where a hyphen is short and sits low. */
export const MINUS = "−";

/**
 * How a figure's sign is set on screen (decision 3 of .mobile-ux/R5-SPEC.md): a true minus instead of the hyphen, and
 * a thin space between a sign and the currency symbol after it ("− ₱1,250.00", "+ ₱80.00"), so the sign can't run into
 * the peso's bars in the heavy display face. A sign before a digit ("−2.3%", "−0.5 USDT") stays tight. Keep the
 * figure on one line (`whitespace-nowrap`): the thin space is a breaking space.
 */
export function typesetSign(text: string): string {
  return text.replace(/^([+-])(\D)?/, (_match, sign: string, next: string | undefined) => `${sign === "-" ? MINUS : "+"}${next ? ` ${next}` : ""}`);
}

/** Money amounts: 2 decimals (0 for JPY/KRW), optional +/− sign (set by `typesetSign`) and compact form. */
export function formatMoney(
  value: number,
  currency: string = BASE_CURRENCY,
  { signed = false, compact = false }: { signed?: boolean; compact?: boolean } = {}
): string {
  const options: Intl.NumberFormatOptions = {
    style: "currency",
    currency,
    signDisplay: signed ? "exceptZero" : "auto",
    ...(compact ? { notation: "compact", maximumFractionDigits: 1 } : {}),
  };
  return typesetSign(formatter(`m|${currency}|${signed}|${compact}`, options).format(value));
}

export function formatQty(value: number): string {
  return typesetSign(formatter("q", { maximumFractionDigits: 8 }).format(value));
}

/** Ratio → percent (0.1234 → "12.3%"; a loss with a true minus, "−4.5%"). */
export function formatPct(ratio: number, { signed = false }: { signed?: boolean } = {}): string {
  return typesetSign(formatter(`pct|${signed}`, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(ratio));
}
