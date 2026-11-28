import { describe, expect, test } from "bun:test";
import type { AlertGroup } from "@/lib/finance/notifications";
import { firstSentence, inboxAlerts, inboxCount, inboxSummary } from "./dashboard";

const alert = (key: string, extra: Partial<AlertGroup> = {}): AlertGroup => ({
  key,
  provider: null,
  title: key,
  severity: "warning",
  lines: [{ key, label: null, detail: "" }],
  keys: [key],
  reconnect: false,
  href: "/admin/connections",
  types: ["sync"],
  ...extra,
});

describe("Needs you counts", () => {
  test("the bell counts what is wrong or waiting on you, not the payees left to sort", () => {
    const groups = [alert("binance", { provider: "binance", severity: "destructive" }), alert("statement:wise", { provider: "wise", types: ["statement"] })];
    const due = [{}, {}] as unknown as Parameters<typeof inboxCount>[0]["due"];
    const teach = Array.from({ length: 9 }, () => ({})) as unknown as NonNullable<Parameters<typeof inboxCount>[0]["teach"]>;
    expect(inboxCount({ groups, due, teach })).toBe(4);
    expect(inboxCount({ groups: [], due: [], teach })).toBe(0);
  });

  test("an account out of date only because the daily sync stopped is counted once, inside the sync's alert", () => {
    const groups = [
      alert("daily-sync:binance"),
      alert("ibkr", { provider: "ibkr", lines: [{ key: "ibkr", label: "Out of date", detail: "" }] }),
    ];
    expect(inboxCount({ groups, due: [] })).toBe(1);
  });

  test("a bank's statement alerts are one alert: what isn't uploaded in a sentence, one upload, one Dismiss", () => {
    const groups = [
      alert("provider:wise", {
        provider: "wise",
        title: "Wise",
        types: ["statement"],
        lines: [
          { key: "statement:wise:2026-10", label: "October 2026 statement not uploaded", detail: "Imports run through September 2026. Upload the newer statement CSVs to keep spending and balances current." },
          { key: "statement-gap:wise:2026-06,2026-07", label: "Months are missing", detail: "No activity for Jun 2026, Jul 2026. Upload those statements if you have them." },
          { key: "statement-start:wise:2026-02", label: "Older statements not uploaded", detail: "Wise starts in April 2026, but another bank goes back to February 2026. Upload the earlier Wise statements so income and spending add up." },
        ],
        keys: ["statement:wise:2026-10", "statement-gap:wise:2026-06,2026-07", "statement-start:wise:2026-02"],
      }),
    ];
    expect(inboxCount({ groups, due: [] })).toBe(1);
    const [only, ...rest] = inboxAlerts(groups);
    expect(rest).toEqual([]);
    expect(only.title).toBe("Wise: statements not uploaded");
    expect(only.context).toBe("Not uploaded yet: October 2026; Jun and Jul 2026; the months back to February 2026.");
    expect(only.details).toBe("Imports run through September 2026. No activity for Jun 2026, Jul 2026. Wise starts in April 2026, but another bank goes back to February 2026.");
    expect(only.tier).toBe("stale");
    expect(only.fix).toEqual({ kind: "upload", provider: "wise" });
    expect(only.keys).toEqual(["statement:wise:2026-10", "statement-gap:wise:2026-06,2026-07", "statement-start:wise:2026-02"]);
  });

  test("two statement alerts read as one list", () => {
    const groups = [
      alert("provider:wise", {
        provider: "wise",
        title: "Wise",
        types: ["statement"],
        lines: [
          { key: "statement:wise:2026-10", label: "October 2026 statement not uploaded", detail: "Imports run through September 2026. Upload the newer statement CSVs." },
          { key: "statement-start:wise:2026-02", label: "Older statements not uploaded", detail: "Wise starts in April 2026, but another bank goes back to February 2026. Upload the earlier Wise statements." },
        ],
        keys: ["statement:wise:2026-10", "statement-start:wise:2026-02"],
      }),
    ];
    expect(inboxAlerts(groups).map((a) => a.context)).toEqual(["Not uploaded yet: October 2026 and the months back to February 2026."]);
  });

  test("a single statement alert keeps its own title and sentence; the advice its button gives isn't repeated", () => {
    const groups = [
      alert("provider:gotyme", {
        provider: "gotyme",
        title: "GoTyme",
        types: ["statement"],
        lines: [{ key: "statement:gotyme:2026-10", label: "October 2026 statement not uploaded", detail: "Imports run through September 2026. Upload the newer statement PDF to keep spending and balances current." }],
        keys: ["statement:gotyme:2026-10"],
      }),
    ];
    const [only] = inboxAlerts(groups);
    expect(only.title).toBe("GoTyme: October 2026 statement not uploaded");
    expect(only.context).toBe("Imports run through September 2026.");
    expect(only.details).toBeNull();
    expect(only.fix).toEqual({ kind: "upload", provider: "gotyme" });
  });

  test("an account with two other problems is still two alerts, in the bell's count and in the sheet", () => {
    const groups = [
      alert("provider:ibkr", {
        provider: "ibkr",
        title: "IBKR",
        types: ["sync", "history"],
        lines: [
          { key: "sync:ibkr:x", label: "Out of date", detail: "Balances last updated 3 d ago. Sync now to refresh them." },
          { key: "history:ibkr:x", label: "History failed", detail: "Flex query timed out" },
        ],
        keys: ["sync:ibkr:x", "history:ibkr:x"],
      }),
    ];
    expect(inboxCount({ groups, due: [] })).toBe(2);
    expect(inboxAlerts(groups).map((a) => a.title)).toEqual(["IBKR: history failed", "IBKR: out of date"]);
  });

  test("the sheet says what each count is, with the bell's number first", () => {
    expect(inboxSummary(5, 0, 9)).toBe("5 alerts · 9 payees to sort");
    expect(inboxSummary(1, 2, 1)).toBe("1 alert · 2 to confirm · 1 payee to sort");
    expect(inboxSummary(0, 0, 0)).toBe("Nothing needs you right now.");
  });
});

describe("one pattern for every alert", () => {
  test("broken first, with its fix: a failed sync that needs new keys offers Reconnect", () => {
    const groups = [
      alert("statement:gotyme", { provider: "gotyme", title: "GoTyme", types: ["statement"], lines: [{ key: "statement:gotyme:x", label: "October 2026 statement not uploaded", detail: "Imports run through September 2026." }] }),
      alert("provider:binance", {
        provider: "binance",
        title: "Binance",
        reconnect: true,
        types: ["sync", "history"],
        lines: [
          { key: "sync:binance:x", label: "Sync failed", detail: "Binance rejected the last sync, usually because its key expired or changed. Reconnect with a new key to fix it." },
          { key: "history:binance:x", label: "History failed", detail: "HTTP 418 from the exchange" },
        ],
        keys: ["sync:binance:x", "history:binance:x"],
      }),
    ];
    const alerts = inboxAlerts(groups);
    expect(alerts.map((a) => a.title)).toEqual(["Binance: sync failed", "Binance: history failed", "GoTyme: October 2026 statement not uploaded"]);
    expect(alerts[0].tier).toBe("failure");
    expect(alerts[0].fix).toEqual({ kind: "reconnect", provider: "binance" });
    expect(alerts[0].context).toBe("Binance rejected the last sync, usually because its key expired or changed.");
    // A provider's own error is technical: behind Details, with a plain sentence in front.
    expect(alerts[1].context).toBe("Older activity couldn't be loaded.");
    expect(alerts[1].details).toBe("HTTP 418 from the exchange");
    expect(alerts[2].tier).toBe("stale");
  });

  test("the daily sync names the accounts it left out of date, and keeps the hosting's details behind Details", () => {
    const groups = [
      alert("daily-sync:1", { title: "Daily sync doesn't seem to be running", lines: [{ key: "daily-sync:1", label: "Daily sync doesn't seem to be running", detail: "Nothing has tried to update them in over 2 days. Check the job." }] }),
      alert("provider:ibkr", { provider: "ibkr", title: "IBKR", lines: [{ key: "sync:ibkr:x", label: "Out of date", detail: "" }], keys: ["sync:ibkr:x"] }),
      alert("provider:hyperliquid", { provider: "hyperliquid", title: "Hyperliquid", lines: [{ key: "sync:hl:x", label: "Out of date", detail: "" }], keys: ["sync:hl:x"] }),
    ];
    const [only, ...rest] = inboxAlerts(groups);
    expect(rest).toEqual([]);
    expect(only.context).toBe("Accounts aren't updating on their own, so IBKR and Hyperliquid are out of date.");
    expect(only.details).toBe("Nothing has tried to update them in over 2 days. Check the job.");
    expect(only.fix).toEqual({ kind: "sync-all" });
    expect(only.keys).toContain("sync:hl:x");
  });

  test("an app-wide alert keeps its title, its first sentence as context and the rest as details", () => {
    const [budget] = inboxAlerts([alert("budget:2026-11:4", { title: "Groceries budget reached", types: ["budget"], lines: [{ key: "budget:2026-11:4", label: null, detail: "Posted expenses have reached 100% of this month's budget. Pending imports are excluded." }] })]);
    expect(budget.title).toBe("Groceries budget reached");
    expect(budget.context).toBe("Posted expenses have reached 100% of this month's budget.");
    expect(budget.details).toBe("Pending imports are excluded.");
    expect(budget.fix).toBeNull();
    expect(budget.tier).toBe("todo");
  });

  test("a sentence doesn't end at an initial or an abbreviation", () => {
    expect(firstSentence("First payment to J. D. Cruz on Nov 2. Make sure you recognize it.")).toEqual(["First payment to J. D. Cruz on Nov 2.", "Make sure you recognize it."]);
    expect(firstSentence("Paid to Acme Co. Ltd. today")).toEqual(["Paid to Acme Co. Ltd. today", ""]);
    expect(firstSentence("One sentence only.")).toEqual(["One sentence only.", ""]);
  });
});
