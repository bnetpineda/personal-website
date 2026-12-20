import { describe, expect, test } from "bun:test";
import { getTableColumns } from "drizzle-orm";
import { categories, holdings, liabilities, netWorthSnapshots } from "./schema";

/*
 * Fixed-scale rounding follows Postgres numeric: round from the number's decimal representation,
 * half away from zero. Number.prototype.toFixed rounds the underlying binary float instead, so
 * (1.005).toFixed(2) === "1.00" and (2.675).toFixed(2) === "2.67" — both wrong for money here.
 * The columns' mapToDriverValue is the exact conversion typed inserts go through.
 */
const money = getTableColumns(categories).monthlyBudget;
const decimal18_2 = getTableColumns(netWorthSnapshots).assetsPhp;
const rate7_3 = getTableColumns(liabilities).interestRate;
const unbounded = getTableColumns(holdings).quantity;

describe("fixed-scale decimal rounding (half away from zero, from the decimal representation)", () => {
  test("ties round away from zero at scale 2", () => {
    expect(money.mapToDriverValue(1.005)).toBe("1.01");
    expect(money.mapToDriverValue(2.675)).toBe("2.68");
    expect(money.mapToDriverValue(0.125)).toBe("0.13");
    expect(money.mapToDriverValue(-1.005)).toBe("-1.01");
    expect(money.mapToDriverValue(-2.675)).toBe("-2.68");
    expect(money.mapToDriverValue(-0.005)).toBe("-0.01");
  });

  test("just below a tie rounds down, just above rounds up", () => {
    expect(money.mapToDriverValue(1.004)).toBe("1.00");
    expect(money.mapToDriverValue(1.0049999)).toBe("1.00");
    expect(money.mapToDriverValue(1.0050001)).toBe("1.01");
    expect(money.mapToDriverValue(-1.004)).toBe("-1.00");
  });

  test("ties at tiny magnitudes and carries across digits", () => {
    expect(money.mapToDriverValue(0.005)).toBe("0.01");
    expect(money.mapToDriverValue(0.015)).toBe("0.02");
    expect(money.mapToDriverValue(0.995)).toBe("1.00");
    expect(money.mapToDriverValue(999.995)).toBe("1000.00");
    expect(money.mapToDriverValue(-0.004)).toBe("0.00");
    expect(money.mapToDriverValue(-0)).toBe("0.00");
  });

  test("exact values are padded to the scale", () => {
    expect(money.mapToDriverValue(100.5)).toBe("100.50");
    expect(money.mapToDriverValue(7)).toBe("7.00");
    expect(decimal18_2.mapToDriverValue(2.675)).toBe("2.68");
  });

  test("scale 3 rounds at the third digit", () => {
    expect(rate7_3.mapToDriverValue(0.0125)).toBe("0.013");
    expect(rate7_3.mapToDriverValue(1.2345)).toBe("1.235");
    expect(rate7_3.mapToDriverValue(2.0005)).toBe("2.001");
    expect(rate7_3.mapToDriverValue(1.2344)).toBe("1.234");
    expect(rate7_3.mapToDriverValue(-1.2345)).toBe("-1.235");
  });

  test("unbounded decimals are not rounded", () => {
    expect(unbounded.mapToDriverValue(1.005)).toBe("1.005");
    expect(unbounded.mapToDriverValue(0.0000001)).toBe("0.0000001");
    expect(unbounded.mapToDriverValue(1.5)).toBe("1.5");
  });

  test("precision is still enforced after rounding", () => {
    expect(money.mapToDriverValue(999999999999.99)).toBe("999999999999.99");
    expect(() => money.mapToDriverValue(9999999999999.99)).toThrow(RangeError);
    // Rounds up across the precision boundary: 999999999999.995 -> 1000000000000.00 (13 integer digits).
    expect(() => money.mapToDriverValue(999999999999.995)).toThrow(RangeError);
  });

  test("non-finite and non-number values are rejected", () => {
    expect(() => money.mapToDriverValue(NaN)).toThrow(TypeError);
    expect(() => money.mapToDriverValue(Infinity)).toThrow(TypeError);
    expect(() => unbounded.mapToDriverValue(NaN)).toThrow(TypeError);
  });
});
