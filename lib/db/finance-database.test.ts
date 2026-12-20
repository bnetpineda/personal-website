import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { ensureTestD1, financeDbTestsEnabled } from "@/tests/test-d1";
import { getDb } from "./index";
import { adjustedDebtBalance, totalAmountPhp } from "./money";
import { cashFlows, categories, liabilities, loginAttempts } from "./schema";

const dbTest = test.skipIf(!financeDbTestsEnabled);

dbTest("debt payments, undo and grouped totals keep exact centavos in D1", async () => {
  await ensureTestD1();
  const db = getDb(), name = `qa:${crypto.randomUUID()}`;
  const [category] = await db.insert(categories).values({ name, color: "#123456", kind: "expense" }).returning();
  try {
    const [debt] = await db.insert(liabilities).values({ name, kind: "loan", balance: 999_999_999_999.99 }).returning();
    const change = async (delta: number) => {
      const [row] = await db.update(liabilities).set({ balance: adjustedDebtBalance(delta) })
        .where(eq(liabilities.id, debt.id)).returning({ balance: liabilities.balance });
      return row.balance;
    };
    expect(await change(-1.005)).toBe(999_999_999_998.98);
    expect(await change(1.01)).toBe(debt.balance);
    expect(await change(-debt.balance)).toBe(0);
    expect(await change(-5)).toBe(0);
    const total = async () => (await db.select({ value: totalAmountPhp }).from(cashFlows)
      .where(eq(cashFlows.categoryId, category.id)))[0].value;
    expect(await total()).toBe(0);
    await db.insert(cashFlows).values([10.01, 2.675, 0.1, 1.005].map((amount) => ({
      kind: "expense" as const, categoryId: category.id, amount, amountPhp: amount, description: name, occurredOn: "2001-01-28",
    })));
    expect(await total()).toBe(13.80);
  } finally {
    await db.delete(cashFlows).where(eq(cashFlows.categoryId, category.id));
    await db.delete(categories).where(eq(categories.id, category.id));
    await db.delete(liabilities).where(eq(liabilities.name, name));
  }
}, 60_000);

dbTest("login claims above JS integer precision settle the right attempt", async () => {
  await ensureTestD1();
  const { claimLoginAttempt, settleLoginAttempt } = await import("@/lib/auth/rate-limit");
  const db = getDb(), ipHash = `qa:${crypto.randomUUID()}`;
  try {
    await db.run(sql`insert into login_attempts (id, ip_hash, success) values (9007199254740992, ${ipHash}, 0)`);
    const claim = await claimLoginAttempt(ipHash, false);
    if (!claim.allowed) throw new Error("Unexpected lockout");
    expect(claim.attemptId).toBe("9007199254740993");
    await settleLoginAttempt(ipHash, claim.attemptId, true);
    const rows = await db.all(sql`select cast(id as text) as id, success from login_attempts where ip_hash = ${ipHash}`);
    expect(rows).toEqual([{ id: claim.attemptId, success: 1 }]);
  } finally {
    await db.delete(loginAttempts).where(eq(loginAttempts.ipHash, ipHash));
  }
}, 60_000);
