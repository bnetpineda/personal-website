import { importedEntries } from "@/lib/db/schema";

/** Decimal magnitude and scale. Both inputs use plain decimal TEXT, not exponents. */
function magnitude(value: string) {
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  return { units: BigInt(whole + fraction), scale: fraction.length };
}

/** Round once, after multiplication. Both the source and PHP columns are numeric(14,2). */
function money(units: bigint, scale: number): string | null {
  const divisor = BigInt(10) ** BigInt(scale);
  const cents = ((units * BigInt(100) + divisor / BigInt(2)) / divisor).toString().padStart(3, "0");
  if (cents.length > 14) return null;
  return `${cents.slice(0, -2)}.${cents.slice(-2)}`;
}

export function postingAmounts(source: string, rate: number | null) {
  const amount = magnitude(source);
  const postAmount = money(amount.units, amount.scale);
  if (!postAmount || postAmount === "0.00" || !rate || rate < 0) return { postAmount, converted: null };
  const fx = magnitude(String(importedEntries.amount.mapToDriverValue(rate)));
  return { postAmount, converted: money(amount.units * fx.units, amount.scale + fx.scale) };
}
