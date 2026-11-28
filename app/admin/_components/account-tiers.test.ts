import { describe, expect, test } from "bun:test";
import { asOfLabel, connectionTier, statusTier } from "./account-tiers";

describe("connectionTier", () => {
  test("failures outrank everything", () => {
    expect(connectionTier({ label: "Sync failed", attention: true })).toBe("failure");
    expect(connectionTier({ label: "History failed", attention: true })).toBe("failure");
  });

  test("out of date is amber, up to date is fine, the rest is quiet", () => {
    expect(connectionTier({ label: "Out of date", attention: true })).toBe("stale");
    expect(connectionTier({ label: "Up to date", attention: false })).toBe("ok");
    expect(connectionTier({ label: "Paused", attention: false })).toBe("idle");
    expect(connectionTier({ label: "Syncing", attention: false })).toBe("idle");
    expect(connectionTier({ label: "Not connected", attention: false })).toBe("idle");
  });
});

describe("statusTier", () => {
  test("one tier per status word, the same as connectionTier's", () => {
    for (const [label, attention] of [["Sync failed", true], ["History failed", true], ["Out of date", true], ["Up to date", false], ["Paused", false], ["Syncing", false], ["Not connected", false]] as const) {
      expect(statusTier(label)).toBe(connectionTier({ label, attention }));
    }
  });

  test("whatever is due is amber", () => {
    for (const label of ["Statement due", "Nothing imported", "No balance yet", "Value due", "Balance due"]) expect(statusTier(label)).toBe("stale");
  });

  test("plain descriptions aren't statuses", () => {
    expect(statusTier("Statement")).toBeNull();
    expect(statusTier("Entered by hand")).toBeNull();
    expect(statusTier("Debt")).toBeNull();
  });
});

test("asOfLabel says today in words", () => {
  expect(asOfLabel("2026-11-28", "2026-11-28")).toBe("as of today");
  expect(asOfLabel("2026-02-28", "2026-11-28")).toBe("as of Feb 28");
});
