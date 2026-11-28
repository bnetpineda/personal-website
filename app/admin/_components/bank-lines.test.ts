import { describe, expect, test } from "bun:test";
import { byDay, CHECK_BELOW, filedBy, filingReason, needsCheck } from "./bank-lines";

describe("filingReason", () => {
  test("drops the model's name and reads its confidence", () => {
    expect(filingReason("Jev: Transfer (54% likely)")).toEqual({ reason: "Transfer", confidence: 54 });
    expect(filingReason("Jev: Other, closest Business (62% likely)")).toEqual({ reason: "Other, closest Business", confidence: 62 });
  });

  test("keeps reasons without a confidence as they are", () => {
    expect(filingReason("Payment to the account holder")).toEqual({ reason: "Payment to the account holder", confidence: null });
    expect(filingReason("Same as your earlier choice for Grab")).toEqual({ reason: "Same as your earlier choice for Grab", confidence: null });
  });

  test("a twin of a logged entry keeps only what it matched", () => {
    expect(filingReason("Already in Transactions: Rent", true)).toEqual({ reason: "Rent", confidence: null });
    // Not a twin: the words stay.
    expect(filingReason("Already in Transactions: Rent").reason).toBe("Already in Transactions: Rent");
  });

  test("nothing filed yet", () => {
    expect(filingReason(null)).toEqual({ reason: null, confidence: null });
    expect(filingReason("Jev: (40% likely)")).toEqual({ reason: null, confidence: 40 });
  });
});

describe("needsCheck", () => {
  test("only AI picks under the bar", () => {
    expect(needsCheck("ai", CHECK_BELOW - 1)).toBe(true);
    expect(needsCheck("ai", CHECK_BELOW)).toBe(false);
    expect(needsCheck("ai", null)).toBe(false);
    expect(needsCheck("rule", 10)).toBe(false);
    expect(needsCheck("manual", 10)).toBe(false);
  });
});

test("filedBy names who decided", () => {
  expect(filedBy("manual")).toBe("you");
  expect(filedBy("rule")).toBe("a rule");
  expect(filedBy("ai")).toBe("AI");
  expect(filedBy(null)).toBe(null);
});

test("byDay groups in order", () => {
  const days = byDay([
    { id: "a", occurredOn: "2026-11-24" },
    { id: "b", occurredOn: "2026-11-24" },
    { id: "c", occurredOn: "2026-11-23" },
  ]);
  expect(days.map(([day, list]) => [day, list.map((l) => l.id)])).toEqual([
    ["2026-11-24", ["a", "b"]],
    ["2026-11-23", ["c"]],
  ]);
});
