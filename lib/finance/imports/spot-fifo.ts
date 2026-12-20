import "server-only";
import { and, asc, eq, isNotNull, notInArray, sql } from "drizzle-orm";
import { d1Batch, getDb } from "@/lib/db";
import { importedEntries, spotFifo as spotFifoCache, spotFifoMeta } from "@/lib/db/schema";
import { summarizeSpotTrades } from "./spot";
import type { PreparedSpotCosts } from "./holding-costs";
import type { SpotTrade } from "./types";
import { logError } from "@/lib/log";

const tradeRows = {
  accountKey: importedEntries.accountKey,
  externalId: importedEntries.externalId,
  status: importedEntries.status,
  trade: importedEntries.trade,
};

/**
 * Fingerprint of everything FIFO reads: which fills exist and their status. A saved fill's data never
 * changes (re-importing a different record for the same ID is rejected), so the row id stands for it and
 * the trade JSON isn't serialized on every read. Timestamps are not enough: drizzle stamps `updated_at`
 * with the app's clock and inserts use the database's, so a status change could go unnoticed.
 * SQLite has no md5/string_agg, so the id+status rows (already filtered, ordered by id) are hashed here
 * in chunks: each chunk's SHA-256 is chained into the next, keeping memory bounded by the chunk size.
 */
async function sourceHash(rows: readonly { id: string; status: string }[]): Promise<string> {
  const encoder = new TextEncoder();
  let digest = "", chunk = "";
  const flush = async () => {
    if (!chunk) return;
    const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(digest + chunk));
    digest = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
    chunk = "";
  };
  for (const row of rows) {
    chunk += `${row.id}:${row.status},`;
    if (chunk.length >= 60_000) await flush();
  }
  await flush();
  return digest;
}

/** Full history when `asOf` is null. A snapshot time limits fills to those already in that balance. */
export async function readSpotFifo(accountKey: string, asOf: string | null): Promise<PreparedSpotCosts> {
  const db = getDb();
  const asOfKey = asOf ?? "";
  const [saved, signatureRows] = await Promise.all([
    db.select().from(spotFifoMeta).where(and(eq(spotFifoMeta.accountKey, accountKey), eq(spotFifoMeta.asOf, asOfKey))).limit(1),
    db.select({ id: importedEntries.id, status: importedEntries.status }).from(importedEntries).where(and(
      eq(importedEntries.provider, "binance"), eq(importedEntries.accountKey, accountKey), isNotNull(importedEntries.trade)))
      .orderBy(asc(importedEntries.id)),
  ]);
  const sourceCount = signatureRows.length;
  const hash = await sourceHash(signatureRows);
  const meta = saved[0];
  if (meta && meta.sourceCount === sourceCount && meta.sourceHash === hash) {
    const rows = await db.select().from(spotFifoCache).where(and(eq(spotFifoCache.accountKey, accountKey), eq(spotFifoCache.asOf, asOfKey)));
    return {
      fifo: rows.map((row) => ({ accountKey: row.accountKey, symbol: row.symbol, baseAsset: row.baseAsset, quoteAsset: row.quoteAsset,
        bought: row.bought, sold: row.sold, remaining: row.remaining, cost: row.cost, realized: row.realized, unmatched: row.unmatched, externalFees: row.externalFees })),
      ignoredBases: new Set(meta.ignoredBases),
      paymentAssets: new Set(meta.paymentAssets),
    };
  }

  const stored = await db.select(tradeRows).from(importedEntries).where(and(
    eq(importedEntries.provider, "binance"), eq(importedEntries.accountKey, accountKey), isNotNull(importedEntries.trade)));
  const summary = summarizeSpotTrades(stored.map((row) => ({ accountKey: row.accountKey, externalId: row.externalId, status: row.status, trade: row.trade as SpotTrade | null })), asOf);
  // Saved with the fingerprint read before these rows. If fills changed in between, the next read sees a
  // different fingerprint and rebuilds, so the cache can be rebuilt more often than needed but is never stale.
  // Only the full history and the latest snapshot are read; older snapshot keys would pile up after every sync.
  const prune = [spotFifoCache, spotFifoMeta].map((table) => db.delete(table).where(and(eq(table.accountKey, accountKey), notInArray(table.asOf, ["", asOfKey]))));
  const replace = db.delete(spotFifoCache).where(and(eq(spotFifoCache.accountKey, accountKey), eq(spotFifoCache.asOf, asOfKey)));
  // A concurrent rebuild of the same key can insert first; overwrite instead of failing on the primary key.
  // Groups travel as one JSON parameter per chunk: a values() insert would pass D1's 100-parameter limit
  // after a handful of rows (13 columns each). `where true` ends each SELECT before its ON CONFLICT.
  const insertGroups = [];
  for (let i = 0; i < summary.fifo.length; i += 1000) {
    const chunk = JSON.stringify(summary.fifo.slice(i, i + 1000));
    insertGroups.push(sql`insert into spot_fifo (account_key, as_of, symbol, base_asset, quote_asset, bought, sold, remaining, cost, realized, unmatched, external_fees)
      select json_extract(item.value, '$.accountKey'), ${asOfKey}, json_extract(item.value, '$.symbol'),
        json_extract(item.value, '$.baseAsset'), json_extract(item.value, '$.quoteAsset'), json_extract(item.value, '$.bought'),
        json_extract(item.value, '$.sold'), json_extract(item.value, '$.remaining'), json_extract(item.value, '$.cost'),
        json_extract(item.value, '$.realized'), json_extract(item.value, '$.unmatched'), json_extract(item.value, '$.externalFees')
      from json_each(${chunk}) as item
      where true
      on conflict (account_key, as_of, symbol) do update set base_asset = excluded.base_asset, quote_asset = excluded.quote_asset,
        bought = excluded.bought, sold = excluded.sold, remaining = excluded.remaining, cost = excluded.cost,
        realized = excluded.realized, unmatched = excluded.unmatched, external_fees = excluded.external_fees`);
  }
  const saveMeta = db.insert(spotFifoMeta).values({
    accountKey, asOf: asOfKey, sourceCount, sourceHash: hash, ignoredBases: summary.ignoredBases, paymentAssets: summary.paymentAssets,
  }).onConflictDoUpdate({
    target: [spotFifoMeta.accountKey, spotFifoMeta.asOf],
    set: { sourceCount, sourceHash: hash, ignoredBases: summary.ignoredBases, paymentAssets: summary.paymentAssets },
  });
  try {
    await d1Batch([replace, ...prune, ...insertGroups, saveMeta]);
  } catch (error) {
    // The cache is an optimization. A failed save must never break the page that asked for the numbers.
    logError("spot fifo cache save failed", error);
  }
  return { fifo: summary.fifo, ignoredBases: new Set(summary.ignoredBases), paymentAssets: new Set(summary.paymentAssets) };
}

/** Every cached Binance account, rebuilt when its fills have changed. */
export async function readAllSpotFifo() {
  const accounts = await getDb().selectDistinct({ accountKey: importedEntries.accountKey }).from(importedEntries).where(and(
    eq(importedEntries.provider, "binance"), isNotNull(importedEntries.trade)));
  const prepared = await Promise.all(accounts.map((account) => readSpotFifo(account.accountKey, null)));
  return prepared.flatMap((account) => account.fifo);
}
