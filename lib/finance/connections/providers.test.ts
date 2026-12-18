import { createHmac } from "node:crypto";
import { describe, expect, mock, test } from "bun:test";
// Next enforces this boundary at build time; Bun exercises the server provider code here.
mock.module("server-only", () => ({}));
const { fetchAccountSnapshot } = await import("./providers");
const { BINANCE_ORIGIN } = await import("./http");
import type { ProviderIO } from "./providers";
import { flexFixture } from "./fixtures";

const unused = async (): Promise<never> => { throw new Error("Unexpected request"); };
const baseIO: ProviderIO = { json: unused, text: unused, quotes: unused, pause: async () => {} };

describe("account API workflows", () => {
  test("Binance signs read requests, follows Earn pages, and values Spot and Earn separately", async () => {
    const calls: string[] = [];
    const snapshot = await fetchAccountSnapshot({ provider: "binance", apiKey: "test-read-key", apiSecret: "test-hmac-secret" }, {
      ...baseIO,
      quotes: async () => new Map([["tether", { prices: { usd: 0.99 }, asOf: new Date() }]]),
      json: async (url, headers) => {
        expect(url.origin).toBe(BINANCE_ORIGIN);
        calls.push(url.pathname);
        if (url.searchParams.has("signature")) {
          const query = new URLSearchParams(url.searchParams);
          const signature = query.get("signature"); query.delete("signature");
          expect(signature).toBe(createHmac("sha256", "test-hmac-secret").update(query.toString()).digest("hex"));
          expect(headers?.["X-MBX-APIKEY"]).toBe("test-read-key");
        }
        switch (url.pathname) {
          case "/api/v3/time": return { serverTime: Date.now() };
          case "/sapi/v1/account/apiRestrictions": return { enableReading: true, enableWithdrawals: false, enableSpotAndMarginTrading: false };
          case "/api/v3/account": return { uid: 123, balances: [{ asset: "USDT", free: "10", locked: "5" }, { asset: "LDUSDT", free: "39", locked: "0" }] };
          case "/api/v3/ticker/price": return [{ symbol: "BTCUSDT", price: "50000" }];
          case "/sapi/v1/simple-earn/flexible/position": return { total: 2, rows: [{ asset: "USDT", totalAmount: "20", productId: `product-${url.searchParams.get("current")}` }] };
          case "/sapi/v1/simple-earn/locked/position": return { total: 1, rows: [{ asset: "BTC", amount: "0.1", positionId: 1 }] };
          default: throw new Error("Unexpected endpoint");
        }
      },
    });
    expect(snapshot.positions).toHaveLength(4);
    expect(snapshot.accountKey).toBe("uid:123");
    expect(snapshot.usdtUsd).toBe(0.99);
    expect(snapshot.positions.some((p) => p.symbol === "LDUSDT")).toBe(false);
    expect(snapshot.warnings.some((warning) => warning.includes("no supported price pair"))).toBe(false);
    expect(snapshot.positions[0].marketValue).toBe(14.85);
    expect(snapshot.positions[3].marketValue).toBe(4950);
    expect(calls.filter((path) => path.includes("flexible/position"))).toHaveLength(2);
    expect(snapshot.positions.every((p) => p.costBasis === null)).toBe(true);
  });

  test("a failed Earn request rejects the snapshot instead of returning a Spot-only balance", async () => {
    await expect(fetchAccountSnapshot({ provider: "binance", apiKey: "test-read-key", apiSecret: "test-secret" }, {
      ...baseIO, quotes: async () => new Map(), json: async (url) => {
        if (url.pathname.endsWith("/time")) return { serverTime: Date.now() };
        if (url.pathname.endsWith("/apiRestrictions")) return { enableReading: true, enableWithdrawals: false, enableSpotAndMarginTrading: false };
        if (url.pathname.includes("locked/position")) throw new Error("Earn unavailable");
        if (url.pathname.endsWith("/account")) return { balances: [] };
        if (url.pathname.includes("flexible/position")) return { total: 0, rows: [] };
        return [];
      },
    })).rejects.toThrow("Earn unavailable");
  });

  test("IBKR retries a pending report at the fixed host and ignores response URLs", async () => {
    let retrievals = 0;
    const snapshot = await fetchAccountSnapshot({ provider: "ibkr", token: "test-token", queryId: "123" }, {
      ...baseIO, text: async (url, headers) => {
        expect(url.hostname).toBe("ndcdyn.interactivebrokers.com");
        expect(headers).toEqual({});
        if (url.pathname.endsWith("SendRequest")) {
          // Balances keep the query's own Last Business Day period.
          expect(url.searchParams.has("p")).toBe(false);
          return '<FlexStatementResponse><Status>Success</Status><ReferenceCode>999</ReferenceCode><Url>https://untrusted.example/</Url></FlexStatementResponse>';
        }
        expect(url.searchParams.get("q")).toBe("999");
        return ++retrievals === 1 ? '<FlexStatementResponse><Status>Fail</Status><ErrorCode>1019</ErrorCode></FlexStatementResponse>' : flexFixture();
      },
    });
    expect(retrievals).toBe(2);
    expect(snapshot.positions).toHaveLength(3);
  });
  test("IBKR pending reports have a bounded retry limit", async () => {
    let retrievals = 0;
    await expect(fetchAccountSnapshot({ provider: "ibkr", token: "test-token", queryId: "123" }, {
      ...baseIO, text: async (url) => {
        if (url.pathname.endsWith("SendRequest")) return '<FlexStatementResponse><Status>Success</Status><ReferenceCode>999</ReferenceCode></FlexStatementResponse>';
        retrievals++;
        return '<FlexStatementResponse><Status>Fail</Status><ErrorCode>1019</ErrorCode></FlexStatementResponse>';
      },
    })).rejects.toThrow("still preparing");
    expect(retrievals).toBe(4);
  });
  test("an expired IBKR Flex token says so instead of a bare error code", async () => {
    await expect(fetchAccountSnapshot({ provider: "ibkr", token: "test-token", queryId: "123" }, {
      ...baseIO, text: async () => '<FlexStatementResponse><Status>Fail</Status><ErrorCode>1012</ErrorCode></FlexStatementResponse>',
    })).rejects.toThrow("Flex token has expired");
  });

  const wallet = { provider: "hyperliquid" as const, address: "0x00000000000000000000000000000000000000aa" };
  const emptyAccount = (body: Record<string, unknown>): unknown => {
    switch (body.type) {
      case "userRole": return { role: "user" };
      case "perpDexs": return [null, { name: "xyz" }];
      case "userAbstraction": return "default";
      case "spotMetaAndAssetCtxs": return [{ tokens: [{ name: "USDC", index: 0 }], universe: [] }, []];
      case "spotClearinghouseState": return { balances: [] };
      case "borrowLendUserState": return { tokenToState: [] };
      case "delegatorSummary": return { delegated: "0.0", undelegated: "0.0", totalPendingWithdrawal: "0.0" };
      case "clearinghouseState": return { marginSummary: { accountValue: "0.0" }, assetPositions: [] };
      case "portfolio": return [];
      default: return [];
    }
  };
  test("Hyperliquid reads every perp DEX and posts only public queries to the info endpoint", async () => {
    const dexes: unknown[] = [];
    const snapshot = await fetchAccountSnapshot(wallet, { ...baseIO, json: async (url, headers, _signal, body) => {
      expect(url.href).toBe("https://api.hyperliquid.xyz/info");
      expect(headers).toEqual({});
      const query = body as Record<string, unknown>;
      if (query.type === "clearinghouseState") dexes.push(query.dex);
      return emptyAccount(query);
    } });
    expect(dexes).toEqual([undefined, "xyz"]);
    expect(snapshot.accountKey).toBe(`address:${wallet.address}`);
    expect(snapshot.positions).toEqual([]);
  });
  test("a Hyperliquid API wallet or unknown address is refused instead of reading as an empty account", async () => {
    const asRole = (role: string) => ({ ...baseIO, json: async (_url: URL, _headers?: Record<string, string>, _signal?: AbortSignal, body?: unknown) =>
      (body as Record<string, unknown>).type === "userRole" ? { role } : emptyAccount(body as Record<string, unknown>) });
    await expect(fetchAccountSnapshot(wallet, asRole("agent"))).rejects.toThrow("API wallet");
    await expect(fetchAccountSnapshot(wallet, asRole("missing"))).rejects.toThrow("no account");
  });
  test("a failed Hyperliquid query rejects the snapshot so staked coins never silently disappear", async () => {
    await expect(fetchAccountSnapshot(wallet, { ...baseIO, json: async (_url, _headers, _signal, body) => {
      if ((body as Record<string, unknown>).type === "delegatorSummary") throw new Error("Staking unavailable");
      return emptyAccount(body as Record<string, unknown>);
    } })).rejects.toThrow("Staking unavailable");
  });
});
