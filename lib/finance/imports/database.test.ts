import { expect, mock, test } from "bun:test";
import { and, eq, inArray, sql } from "drizzle-orm";
import { ensureTestD1, financeDbTestsEnabled } from "@/tests/test-d1";
mock.module("server-only", () => ({}));
if (financeDbTestsEnabled) await ensureTestD1();
const { getDb } = await import("@/lib/db");
const { ingestEntries, applyCategoryRules, twinCtes } = await import("./service");
import { cashFlows, categories, categoryRules, importedEntries } from "@/lib/db/schema";
import type { ImportEntry } from "./types";

// Explicitly opt in against the throwaway local D1 only (tests/test-d1.ts). All records have an
// isolated account key, and cleanup targets only IDs created by this test. No provider credentials
// or live APIs are used.
const dbTest = test.skipIf(!financeDbTestsEnabled);

const entry = (scope: string, externalId: string, occurredOn: string, amount: number): ImportEntry =>
  ({ provider: "wise", accountKey: scope, externalId, occurredOn, kind: "payment", amount, currency: "PHP", description: scope, realizedPnl: null });

async function cleanup(scope: string, categoryId: number | undefined, extra: string[] = []) {
  const db = getDb();
  const stored = await db.select({ id: importedEntries.id }).from(importedEntries).where(eq(importedEntries.accountKey, scope));
  const ids = [...stored.map((r) => r.id), ...extra];
  await db.delete(importedEntries).where(eq(importedEntries.accountKey, scope));
  if (ids.length) await db.delete(cashFlows).where(inArray(cashFlows.id, ids));
  if (categoryId != null) {
    await db.delete(cashFlows).where(eq(cashFlows.categoryId, categoryId));
    await db.delete(categoryRules).where(eq(categoryRules.categoryId, categoryId));
    await db.delete(categories).where(eq(categories.id, categoryId));
  }
}

dbTest("atomic imports and rule posting withstand concurrent retries", async () => {
  const db = getDb(), scope = `qa:${crypto.randomUUID()}`;
  const entries = [1, 2, 3].map((i) => entry(scope, `TEST-${i}`, `2001-01-0${i}`, -10 * i));
  let categoryId: number | undefined;
  try {
    const [category] = await db.insert(categories).values({ name: scope, color: "#112233", kind: "expense" }).returning();
    categoryId = category.id;
    const results = await Promise.all([ingestEntries(entries), ingestEntries(entries)]);
    expect(results.reduce((n, r) => n + r.inserted, 0)).toBe(3);
    expect(results.reduce((n, r) => n + r.duplicates, 0)).toBe(3);
    let stored = await db.select().from(importedEntries).where(eq(importedEntries.accountKey, scope));
    const ids = stored.map((r) => r.id);
    expect(stored).toHaveLength(3);

    // An identical re-import writes nothing: every stored column of every row stays as it was.
    // (D1/sqlite has no xmin, so the check is a full-row snapshot through raw SQL, plus the
    // typed updated_at (epoch-ms) comparison below.)
    // The D1 driver has no PG-style .execute().rows; db.all() is its raw-SQL row read.
    const snapshot = async () => db.all<Record<string, unknown>>(sql`select * from imported_entries where account_key = ${scope} order by external_id`);
    const before = new Map(stored.map((r) => [r.id, r.updatedAt.getTime()]));
    const beforeRows = await snapshot();
    expect(beforeRows).toHaveLength(3);
    const again = await ingestEntries(entries);
    expect(again).toEqual({ inserted: 0, duplicates: 3 });
    const after = await db.select().from(importedEntries).where(eq(importedEntries.accountKey, scope));
    expect(after.every((r) => before.get(r.id) === r.updatedAt.getTime())).toBe(true);
    expect(await snapshot()).toEqual(beforeRows);
    const again2 = await ingestEntries(entries);
    expect(again2.duplicates).toBe(3);
    expect(await snapshot()).toEqual(beforeRows);

    await expect(ingestEntries([{ ...entries[0], amount: -999 }, { ...entries[0], externalId: "NEW" }])).rejects.toThrow("different amounts");
    expect(await db.select().from(importedEntries).where(eq(importedEntries.accountKey, scope))).toHaveLength(3);

    await db.insert(categoryRules).values({ contains: scope, kind: "expense", categoryId, autoPost: true });
    const runs = await Promise.all([applyCategoryRules(ids), applyCategoryRules(ids)]);
    expect(runs.reduce((n, r) => n + r.posted, 0)).toBe(3);
    expect(await db.select().from(cashFlows).where(inArray(cashFlows.id, ids))).toHaveLength(3);

    const first = stored.find((r) => r.externalId === "TEST-1")!;
    await db.delete(cashFlows).where(eq(cashFlows.id, first.id));
    await ingestEntries(entries);
    expect((await applyCategoryRules(ids)).posted).toBe(0);
    stored = await db.select().from(importedEntries).where(eq(importedEntries.accountKey, scope));
    expect(stored.every((r) => r.status === "posted")).toBe(true);
    expect(await db.select().from(cashFlows).where(eq(cashFlows.id, first.id))).toHaveLength(0);
  } finally {
    await cleanup(scope, categoryId);
  }
}, 60_000);

dbTest("one logged entry stands in for one import only", async () => {
  const db = getDb(), scope = `qa:${crypto.randomUUID()}`;
  let categoryId: number | undefined;
  const loggedId = crypto.randomUUID();
  try {
    const [category] = await db.insert(categories).values({ name: scope, color: "#112233", kind: "expense" }).returning();
    categoryId = category.id;
    // Logged by hand: "Lunch ₱500" on the day the bank shows two ₱500 card payments.
    await db.insert(cashFlows).values({ id: loggedId, kind: "expense", occurredOn: "2001-02-03", amount: 500, currency: "PHP", amountPhp: 500,
      categoryId, description: scope });
    await ingestEntries([entry(scope, "CARD-A", "2001-02-03", -500), entry(scope, "CARD-B", "2001-02-03", -500), entry(scope, "OTHER", "2001-02-03", -75)]);
    const ids = (await db.select({ id: importedEntries.id }).from(importedEntries).where(eq(importedEntries.accountKey, scope))).map((r) => r.id);

    const pairs = await db.all<{ external_id: string; twin_id: string | null }>(sql`with source as (
      select *, printf('%.2f', abs(amount)) as post_amount from imported_entries where account_key = ${scope} and status = 'pending'
    ), ${twinCtes}
      select i.external_id, t.twin_id from twins t join imported_entries i on i.id = t.id order by i.external_id`);
    const twinOf = Object.fromEntries(pairs.map((r) => [r.external_id, r.twin_id]));
    expect(twinOf.OTHER).toBeNull();
    expect([twinOf["CARD-A"], twinOf["CARD-B"]].filter((id) => id === loggedId)).toHaveLength(1);
    expect([twinOf["CARD-A"], twinOf["CARD-B"]].filter((id) => id == null)).toHaveLength(1);

    // Rules post the second ₱500 payment and the other one; the twin waits for review.
    await db.insert(categoryRules).values({ contains: scope, kind: "expense", categoryId, autoPost: true });
    expect((await applyCategoryRules(ids)).posted).toBe(2);
    const waiting = await db.select().from(importedEntries).where(and(eq(importedEntries.accountKey, scope), eq(importedEntries.status, "pending")));
    expect(waiting).toHaveLength(1);

    // Once that import is matched to the logged entry, the logged entry can't hide another payment.
    await db.update(importedEntries).set({ status: "ignored", twinCashFlowId: loggedId }).where(eq(importedEntries.id, waiting[0].id));
    const claimAgain = async () => { await db.update(importedEntries).set({ twinCashFlowId: loggedId }).where(inArray(importedEntries.id, ids.filter((id) => id !== waiting[0].id))); };
    await expect(claimAgain()).rejects.toThrow();
    await ingestEntries([entry(scope, "CARD-C", "2001-02-03", -500)]);
    const [c] = await db.select().from(importedEntries).where(and(eq(importedEntries.accountKey, scope), eq(importedEntries.externalId, "CARD-C")));
    expect((await applyCategoryRules([c.id])).posted).toBe(1);

    // Deleting the logged entry frees the link instead of blocking the delete.
    await db.delete(cashFlows).where(eq(cashFlows.id, loggedId));
    const [unlinked] = await db.select().from(importedEntries).where(eq(importedEntries.id, waiting[0].id));
    expect(unlinked.twinCashFlowId).toBeNull();
  } finally {
    await cleanup(scope, categoryId, [loggedId]);
  }
}, 60_000);

dbTest("an unrelated cash-flow id collision leaves the import pending and the existing record intact", async () => {
  const db = getDb(), scope = `qa:${crypto.randomUUID()}`;
  const [category] = await db.insert(categories).values({ name: scope, color: "#112233", kind: "expense" }).returning();
  try {
    await ingestEntries([entry(scope, "CARD", "2001-02-03", -1.005)]);
    const [bank] = await db.select().from(importedEntries).where(eq(importedEntries.accountKey, scope));
    await db.insert(cashFlows).values({ id: bank.id, kind: "expense", occurredOn: "2001-02-01",
      categoryId: category.id, amount: 300, amountPhp: 300, description: scope, notes: "Previously logged" });
    await db.insert(categoryRules).values({ contains: scope, kind: "expense", categoryId: category.id, autoPost: true });
    expect(await applyCategoryRules([bank.id])).toEqual({ posted: 0, suggested: 1 });
    const [untouched] = await db.select().from(cashFlows).where(eq(cashFlows.id, bank.id));
    expect(untouched.notes).toBe("Previously logged");
    expect(untouched.amount).toBe(300);
    await db.delete(cashFlows).where(eq(cashFlows.id, bank.id));
    expect((await applyCategoryRules([bank.id])).posted).toBe(1);
    const [posted] = await db.select().from(cashFlows).where(eq(cashFlows.id, bank.id));
    expect(posted.amountPhp).toBe(1.01);
    expect(posted.notes).toStartWith("Automatically imported;");
  } finally {
    await cleanup(scope, category.id);
  }
}, 60_000);

dbTest("a late conflict rolls back earlier chunks and a report; a retry saves all entries once", async () => {
  const { prepareIngest } = await import("./service");
  const { investmentReports } = await import("@/lib/db/schema");
  const { d1Batch } = await import("@/lib/db");
  const db = getDb(), scope = `qa:${crypto.randomUUID()}`;
  const entries = Array.from({ length: 2600 }, (_, i) => ({
    ...entry(scope, `payment-${i}`, "2001-03-01", -1.005),
    description: "₱".repeat(200),
  }));
  const { queries, count } = prepareIngest(entries);
  expect(queries.length).toBeGreaterThan(1);
  const report = db.insert(investmentReports).values({
    provider: "ibkr", fileHash: scope, accounts: [scope], fromDate: "2001-03-01", toDate: "2001-03-01", entries: count,
  });
  const stored = () => db.select({ id: importedEntries.id }).from(importedEntries).where(eq(importedEntries.accountKey, scope));
  try {
    await ingestEntries([{ ...entries[count - 1], amount: -2 }]);
    await expect(d1Batch([report, ...queries])).rejects.toThrow();
    expect(await stored()).toHaveLength(1);
    expect(await db.select().from(investmentReports).where(eq(investmentReports.fileHash, scope))).toHaveLength(0);
    await db.delete(importedEntries).where(eq(importedEntries.accountKey, scope));
    const saved = await d1Batch([...queries, report]);
    expect(saved.slice(0, -1).flat()).toHaveLength(count);
    expect(await ingestEntries(entries)).toEqual({ inserted: 0, duplicates: count });
  } finally {
    await db.delete(importedEntries).where(eq(importedEntries.accountKey, scope));
    await db.delete(investmentReports).where(eq(investmentReports.fileHash, scope));
  }
}, 60_000);
