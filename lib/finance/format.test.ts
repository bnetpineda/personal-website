import { describe, expect, test } from "bun:test";
import { formatMoney, formatPct, MINUS, typesetSign } from "./format";

describe("how a sign is set", () => {
  test("a loss or money out has a true minus, a thin space off the currency sign", () => {
    expect(formatMoney(-1250.5)).toBe(`${MINUS} ₱1,250.50`);
    expect(formatMoney(-530.73, "USD")).toBe(`${MINUS} $530.73`);
    expect(formatMoney(-1234, "PHP", { compact: true })).toBe(`${MINUS} ₱1.2K`);
    expect(formatMoney(-1250.5)).not.toContain("-");
  });

  test("a plus gets the same thin space, so signed amounts line up; unsigned ones are untouched", () => {
    expect(formatMoney(80, "PHP", { signed: true })).toBe("+ ₱80.00");
    expect(formatMoney(80)).toBe("₱80.00");
    expect(formatMoney(0, "PHP", { signed: true })).toBe("₱0.00");
  });

  test("a sign before a digit stays tight", () => {
    expect(formatPct(-0.045)).toBe(`${MINUS}4.5%`);
    expect(formatPct(0.058, { signed: true })).toBe("+5.8%");
    expect(typesetSign("-0.5 USDT")).toBe(`${MINUS}0.5 USDT`);
    expect(typesetSign("Down 4")).toBe("Down 4");
  });
});
