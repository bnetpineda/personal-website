import { expect, test } from "bun:test";
import { postingAmounts } from "./posting";

test("import amounts round half away from zero, converting before rounding", () => {
  expect(postingAmounts("-1.005", 10)).toEqual({ postAmount: "1.01", converted: "10.05" });
  expect(postingAmounts("2.6750", 1)).toEqual({ postAmount: "2.68", converted: "2.68" });
  expect(postingAmounts("0.1", 50.05)).toEqual({ postAmount: "0.10", converted: "5.01" });
  expect(postingAmounts("999999999999.9949999", 1).postAmount).toBe("999999999999.99");
});

test("an unpriced, sub-cent or oversized payment cannot silently become a posted expense", () => {
  expect(postingAmounts("12", null).converted).toBeNull();
  expect(postingAmounts("0.00499", 100).converted).toBeNull();
  expect(postingAmounts("10000000000", 100).converted).toBeNull();
});
