import { describe, expect, test } from "bun:test";
import { dayHeading, foldFees, formatCoin, formatUnits, historyMeta, historyTitle, holdingName, isSmallAmount, plainCase, recentWindow, smallLabel, smallLimit, splitSmall } from "./portfolio-format";

describe("coin quantities", () => {
  test("at most six significant digits, four below one", () => {
    expect(formatUnits(4.58493515)).toBe("4.58494");
    expect(formatUnits(0.00012341)).toBe("0.0001234");
    expect(formatUnits(0.00960994)).toBe("0.00961");
    expect(formatUnits(0.00000033)).toBe("0.00000033");
    expect(formatUnits(12345.678)).toBe("12,345.7");
    expect(formatUnits(1308.3)).toBe("1,308.3");
  });

  test("whole units are never rounded away", () => {
    expect(formatUnits(1234567.89)).toBe("1,234,568");
    expect(formatUnits(999999)).toBe("999,999");
  });

  test("signs only when asked, and nothing odd for zero", () => {
    expect(formatUnits(-0.0067)).toBe("-0.0067");
    expect(formatUnits(2.5, { signed: true })).toBe("+2.5");
    expect(formatUnits(0, { signed: true })).toBe("0");
    expect(formatUnits(Number.NaN)).toBe("0");
  });
});

describe("coin amounts", () => {
  test("dollar coins to the cent, other coins to six significant digits", () => {
    expect(formatCoin(-250.12345, "USDC", { signed: true })).toBe("\u2212250.12 USDC");
    expect(formatCoin(-0.0067, "SOL")).toBe("\u22120.0067 SOL");
    expect(formatCoin(808.3, "USDT")).toBe("808.30 USDT");
    expect(formatCoin(0.00000008, "USDT")).toBe("0.00000008 USDT");
    expect(formatCoin(0.00012341, "HYPE", { signed: true })).toBe("+0.0001234 HYPE");
  });
});

describe("day headings", () => {
  test("today and yesterday by name, other years with the year", () => {
    expect(dayHeading("2026-11-28", "2026-11-28")).toBe("Today");
    expect(dayHeading("2026-11-27", "2026-11-28")).toBe("Yesterday");
    expect(dayHeading("2026-11-02", "2026-11-28")).toBe("Mon, Nov 2");
    expect(dayHeading("2025-12-31", "2026-01-02")).toBe("Wed, Dec 31, 2025");
  });
});

describe("history titles", () => {
  test("a Spot fill reads like the other exchanges' fills, its price in the coin it is quoted in", () => {
    const trade = { symbol: "SOLUSDT", baseAsset: "SOL", quoteAsset: "USDT", side: "BUY" as const, quantity: 1.23456789, quoteQuantity: 193.67, price: 156.8712, commission: 0, commissionAsset: "SOL", executedAt: "2026-09-23T00:00:00.000Z" };
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "BUY SOLUSDT", trade })).toBe("Buy 1.23457 SOL @ 156.871 USDT");
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "SELL SOLUSDT", trade: { ...trade, side: "SELL" } })).toMatch(/^Sell /);
  });

  test("a Hyperliquid fill gets its quote coin, and its numbers the same rounding", () => {
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "Buy 2.5 HYPE @ 40.125", currency: "USDC" })).toBe("Buy 2.5 HYPE @ 40.125 USDC");
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "Buy 12000 DOGE @ 0.0025", currency: "USDC" })).toBe("Buy 12,000 DOGE @ 0.0025 USDC");
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "Open Long 0.5 BTC @ 65000", currency: "USDC" })).toBe("Open Long 0.5 BTC @ 65,000 USDC");
    // Not a fill: left alone.
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "BUY VOO", currency: "USD" })).toBe("Buy VOO");
    expect(historyTitle({ kind: "fee", status: "reviewed", description: "Trade fee · HYPE", currency: "HYPE" })).toBe("Trade fee · HYPE");
  });

  test("brokers' capitals in sentence case, tickers kept, ISINs left out", () => {
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "BUY VOO" })).toBe("Buy VOO");
    expect(historyTitle({ kind: "transfer", status: "transfer", description: "CASH RECEIPTS / ELECTRONIC FUND TRANSFERS" })).toBe("Cash receipts / electronic fund transfers");
    expect(historyTitle({ kind: "dividend", status: "posted", description: "XYZ(US0000000001) CASH DIVIDEND USD 0.6125 PER SHARE (Ordinary Dividend)" })).toBe("XYZ dividend · USD 0.6125 a share");
    expect(historyTitle({ kind: "tax", status: "posted", description: "XYZ(US0000000001) CASH DIVIDEND USD 0.6125 PER SHARE - US TAX" })).toBe("Tax on XYZ dividend");
    expect(plainCase("ADR FEE ABC(US0000000001)")).toBe("ADR fee ABC(US0000000001)");
  });

  test("exchange boilerplate in plain words", () => {
    expect(historyTitle({ kind: "fee", status: "reviewed", description: "Spot commission · BTCUSDT" })).toBe("Trade fee · BTC/USDT");
    expect(historyTitle({ kind: "reward", status: "reviewed", description: "Earn flexible · REALTIME" })).toBe("Flexible Earn reward");
    expect(historyTitle({ kind: "reward", status: "reviewed", description: "Earn flexible · BONUS" })).toBe("Flexible Earn bonus");
    expect(historyTitle({ kind: "reward", status: "reviewed", description: "Earn locked · LOCKED_REWARD" })).toBe("Locked Earn reward");
    expect(historyTitle({ kind: "transfer", status: "transfer", description: "Binance withdraw · USDT" })).toBe("Binance withdrawal · USDT");
  });

  test("mixed-case descriptions are left as written", () => {
    expect(historyTitle({ kind: "trade", status: "reviewed", description: "Buy 2.5 HYPE @ 40.125" })).toBe("Buy 2.5 HYPE @ 40.125");
    expect(historyTitle({ kind: "fee", status: "reviewed", description: "Trade fee · HYPE" })).toBe("Trade fee · HYPE");
  });
});

describe("history meta line", () => {
  test("the status only when it adds something", () => {
    expect(historyMeta({ kind: "trade", status: "reviewed" }, "Binance")).toBe("Trade · Binance");
    expect(historyMeta({ kind: "transfer", status: "transfer" }, "IBKR")).toBe("Transfer · IBKR");
    expect(historyMeta({ kind: "dividend", status: "posted" }, "IBKR")).toBe("Dividend · Posted · IBKR");
    expect(historyMeta({ kind: "reward", status: "pending" }, "Binance")).toBe("Reward · Pending · Binance");
    // A title that already names the account doesn't repeat it.
    expect(historyMeta({ kind: "reward", status: "reviewed" }, "")).toBe("Reward");
  });
});

describe("fees folded into their fills", () => {
  const entry = (id: string, kind: string, externalId: string, provider = "hyperliquid", accountKey = "address:0x1") => ({ id, kind, externalId, provider, accountKey });

  test("each importer's fee goes with exactly its own fill", () => {
    const list = [
      entry("a", "trade", "fill:1:B"),
      entry("b", "fee", "fill:1:B:fee"),
      entry("c", "trade", "trade:77", "ibkr", "U1"),
      entry("d", "fee", "trade:77:commission", "ibkr", "U1"),
      entry("e", "fee", "spot:SOLUSDT:9:fee", "binance", "uid:1"),
      entry("f", "trade", "spot:SOLUSDT:9", "binance", "uid:1"),
      entry("g", "reward", "staking:x:1"),
    ];
    const { rows, fees } = foldFees(list);
    expect(rows.map((r) => r.id)).toEqual(["a", "c", "f", "g"]);
    expect(fees.get("a")?.map((f) => f.id)).toEqual(["b"]);
    expect(fees.get("c")?.map((f) => f.id)).toEqual(["d"]);
    expect(fees.get("f")?.map((f) => f.id)).toEqual(["e"]);
  });

  test("a fee keeps its own row when its fill isn't in the list, or belongs to another account", () => {
    const { rows, fees } = foldFees([
      entry("a", "fee", "fill:1:B:fee"),
      entry("b", "trade", "fill:2:B"),
      entry("c", "fee", "fill:2:B:fee", "hyperliquid", "address:0x2"),
      entry("d", "fee", "cash:55"),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    expect(fees.size).toBe(0);
  });
});

describe("holding names", () => {
  test("the ticker first, as History names it, then a short name in title case", () => {
    expect(holdingName({ symbol: "ABC", name: "EXAMPLE S&P 500 ETF" })).toBe("ABC · Example S&P 500 ETF");
    expect(holdingName({ symbol: "XYZ", name: "SAMPLE HOLDINGS INC-CL C" })).toBe("XYZ · Sample Holdings Class C");
    expect(holdingName({ symbol: "QQQ", name: "WIDGET MAKERS CORP" })).toBe("QQQ · Widget Makers");
    expect(holdingName({ symbol: "MSC", name: "GLOBAL MSCI WORLD UCITS ETF" })).toBe("MSC · Global MSCI World UCITS ETF");
  });

  test("names that already lead with the ticker, or are only the ticker, stay as they are", () => {
    expect(holdingName({ symbol: "HYPE", name: "HYPE · Staked" })).toBe("HYPE · Staked");
    expect(holdingName({ symbol: "USD", name: "USD cash" })).toBe("USD cash");
    expect(holdingName({ symbol: "BTC", name: "BTC" })).toBe("BTC");
  });

  test("a mixed-case name is the broker's own spelling", () => {
    expect(holdingName({ symbol: "ABC", name: "Example Fund, Class A" })).toBe("ABC · Example Fund, Class A");
  });
});

describe("one small-amount rule for Holdings, Earnings and History", () => {
  test("under ₱50 at today's prices, by size, said in the page's currency", () => {
    expect(smallLimit("PHP")).toBe(50);
    expect(isSmallAmount(49.99, "PHP")).toBe(true);
    expect(isSmallAmount(-12, "PHP")).toBe(true);
    expect(isSmallAmount(0, "PHP")).toBe(true);
    expect(isSmallAmount(50, "PHP")).toBe(false);
    expect(isSmallAmount(-75, "PHP")).toBe(false);
    expect(smallLabel("PHP")).toBe("under ₱50 each");
  });

  test("a page in dollars uses a dollar; an amount without a price never folds", () => {
    expect(isSmallAmount(0.6, "USD")).toBe(true);
    expect(isSmallAmount(1, "USD")).toBe(false);
    expect(isSmallAmount(null, "PHP")).toBe(false);
    expect(isSmallAmount(Number.NaN, "PHP")).toBe(false);
  });

  test("small rows fold only when there are two or more, in their order", () => {
    const rows = [{ id: "a", v: 1200 }, { id: "b", v: 0.4 }, { id: "c", v: null }, { id: "d", v: -3 }];
    const { shown, small } = splitSmall(rows, (r) => r.v, "PHP");
    expect(shown.map((r) => r.id)).toEqual(["a", "c"]);
    expect(small.map((r) => r.id)).toEqual(["b", "d"]);
    expect(splitSmall(rows.slice(0, 3), (r) => r.v, "PHP")).toEqual({ shown: rows.slice(0, 3), small: [] });
  });
});

describe("a return's window", () => {
  const today = "2026-11-29";

  test("the accounts' windows together, from the earliest start to the latest end", () => {
    expect(recentWindow([{ from: "2026-10-30", to: "2026-11-29" }, { from: "2026-11-02", to: "2026-11-28" }], today)).toEqual({ from: "2026-10-30", to: "2026-11-29", partial: false });
  });

  test("a window that ended weeks ago isn't a recent figure", () => {
    expect(recentWindow([{ from: "2026-10-30", to: "2026-11-04" }, { from: "2026-10-30", to: "2026-11-02" }], today)).toBeNull();
    expect(recentWindow([], today)).toBeNull();
  });

  test("partial when an account stopped syncing or has no window", () => {
    expect(recentWindow([{ from: "2026-10-30", to: "2026-11-29" }, { from: "2026-10-30", to: "2026-11-04" }], today)?.partial).toBe(true);
    expect(recentWindow([{ from: "2026-10-30", to: "2026-11-29" }], today, { accounts: 3 })?.partial).toBe(true);
    expect(recentWindow([{ from: "2026-10-30", to: "2026-11-23" }], today)?.partial).toBe(false);
  });
});
