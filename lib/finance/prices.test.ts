import { expect, mock, spyOn, test } from "bun:test";
mock.module("server-only", () => ({}));
const { fetchCoinGeckoPrices, fetchFxRate, fetchFxRates } = await import("./prices");
const { USER_AGENT } = await import("./connections/http");

/** Node names itself on every fetch. A Cloudflare Worker sends no name at all, and CoinGecko answers that with a 403. */
test("every price and exchange-rate request names the app", async () => {
  const sent: { path: string; agent: string | null }[] = [];
  const answer = (path: string) => path.endsWith("/simple/price") ? { tether: { usd: 1, last_updated_at: 1_797_615_177 } }
    : path.endsWith("/rates") ? [{ date: "2026-12-18", rate: 64, quote: "PHP" }] : { rate: 64, date: "2026-12-18" };
  const fetching = spyOn(globalThis, "fetch").mockImplementation((async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    sent.push({ path, agent: new Headers(init?.headers).get("user-agent") });
    return Response.json(answer(path));
  }) as typeof fetch);
  try {
    expect((await fetchCoinGeckoPrices(["tether"], ["usd"])).get("tether")?.prices.usd).toBe(1);
    expect((await fetchFxRate("USD")).rate).toBe(64);
    expect(await fetchFxRates("USD", "2026-12-17", "2026-12-18")).toHaveLength(1);
  } finally {
    fetching.mockRestore();
  }
  expect(sent).toEqual([
    { path: "/api/v3/simple/price", agent: USER_AGENT },
    { path: "/v2/rate/USD/PHP", agent: USER_AGENT },
    { path: "/v2/rates", agent: USER_AGENT },
  ]);
});
