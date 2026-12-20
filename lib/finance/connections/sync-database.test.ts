import { expect, mock, test } from "bun:test";
import { eq } from "drizzle-orm";
import { ensureTestD1, financeDbTestsEnabled } from "@/tests/test-d1";
import type { ProviderIO } from "./providers";

mock.module("server-only", () => ({}));
// The context must be installed before lib/db is imported: getDb() reads it synchronously.
if (financeDbTestsEnabled) await ensureTestD1();
const { getDb } = await import("@/lib/db");
const { accountConnections } = await import("@/lib/db/schema");
const { env } = await import("@/lib/env");
const { sealCredentials } = await import("./crypto");
const { syncAccount } = await import("./service");

const unused = async (): Promise<never> => { throw new Error("Unexpected request"); };
const emptyWallet = (body: Record<string, unknown>): unknown => {
  switch (body.type) {
    case "userRole": return { role: "user" };
    case "perpDexs": return [null];
    case "userAbstraction": return "default";
    case "spotMetaAndAssetCtxs": return [{ tokens: [{ name: "USDC", index: 0 }], universe: [] }, []];
    case "spotClearinghouseState": return { balances: [] };
    case "borrowLendUserState": return { tokenToState: [] };
    case "delegatorSummary": return { delegated: "0.0", undelegated: "0.0", totalPendingWithdrawal: "0.0" };
    case "clearinghouseState": return { marginSummary: { accountValue: "0.0" }, assetPositions: [] };
    default: return [];
  }
};
const io = (fail?: string): ProviderIO => ({ text: unused, quotes: unused, pause: async () => {}, json: async (_url, _headers, _signal, body) => {
  const query = body as Record<string, unknown>;
  if (query.type === fail) throw new Error(`Synthetic ${fail} outage`);
  return emptyWallet(query);
} });

test.skipIf(!financeDbTestsEnabled)("sync leases: one run at a time, a cooldown, older reports refused, history failures keep balances, and the lease is always released", async () => {
  const db = getDb(), c = accountConnections;
  const address = "0x" + "ab".repeat(20);
  // The throwaway test D1 starts empty, so this Hyperliquid row is always this test's own;
  // the dummy session secret comes from tests/test-d1.ts, never a real one.
  const created = await db.insert(c).values({ provider: "hyperliquid", encryptedCredentials: sealCredentials({ provider: "hyperliquid", address }, env.sessionSecret()) })
    .returning({ provider: c.provider });
  expect(created).toHaveLength(1);
  const rewind = () => db.update(c).set({ lastAttemptAt: new Date(Date.now() - 120_000) }).where(eq(c.provider, "hyperliquid"));
  const row = async () => (await db.select().from(c).where(eq(c.provider, "hyperliquid")))[0];
  try {
    const results = await Promise.all([syncAccount("hyperliquid", { io: io() }), syncAccount("hyperliquid", { io: io() })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)?.message).toContain("Sync unavailable");
    expect((await row()).syncLease).toBeNull();

    // A minute's cooldown after an attempt.
    expect((await syncAccount("hyperliquid", { io: io() })).message).toContain("wait a minute");

    // A history failure still saves the new balances.
    await rewind();
    const history = await syncAccount("hyperliquid", { io: io("userFunding") });
    expect(history).toMatchObject({ ok: false });
    expect(history.message).toStartWith("Balances updated.");
    expect((await row()).historyError).toBeTruthy();
    expect((await row()).snapshot).not.toBeNull();

    // A report older than the saved one is refused and the saved balances stay.
    await db.update(c).set({ snapshot: { asOf: "2999-01-01T00:00:00.000Z", positions: [], warnings: [] } }).where(eq(c.provider, "hyperliquid"));
    await rewind();
    expect((await syncAccount("hyperliquid", { io: io() })).message).toContain("older report");
    expect((await row()).snapshot?.asOf).toBe("2999-01-01T00:00:00.000Z");

    // A failed snapshot records the error and releases the lease.
    await rewind();
    expect((await syncAccount("hyperliquid", { io: io("userRole") })).ok).toBe(false);
    const failed = await row();
    expect(failed.error).toBeTruthy();
    expect(failed.syncLease).toBeNull();
    expect(failed.leaseExpiresAt).toBeNull();
  } finally {
    await db.delete(c).where(eq(c.provider, "hyperliquid"));
  }
});
