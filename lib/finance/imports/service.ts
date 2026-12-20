import "server-only";
import { and, asc, eq, getTableColumns, inArray, sql, type SQL } from "drizzle-orm";
import { d1Batch, getDb } from "@/lib/db";
import { categoryRules, importedEntries, statementBalances } from "@/lib/db/schema";
import { sqliteConstraint } from "@/lib/db/errors";
import { CURRENCIES } from "../constants";
import { BANK_PROVIDERS } from "../connections/types";
import { phpRatesOn } from "../service";
import { matchingRule } from "./review";
import { postingAmounts } from "./posting";
import type { StatementBalance } from "../statement-balances";
import { ImportError, uniqueEntries, type ImportEntry } from "./types";

/** Kept below D1's 2 MB maximum string size, with headroom for the JSON brackets and commas. */
const MAX_PAYLOAD_BYTES = 1_900_000;
const TRADE_FIELDS = ["symbol", "baseAsset", "quoteAsset", "side", "quantity", "quoteQuantity", "price", "commission", "commissionAsset", "executedAt"] as const;

const plainDecimal = (value: number) => importedEntries.amount.mapToDriverValue(value);

type IngestRow = ReturnType<typeof ingestPayload>;
function ingestPayload(e: ImportEntry) {
  // Amounts travel as their exact decimal text (JS's shortest round-trip form, expanded plain),
  // never through a REAL, so no digits are lost between the statement and the decimal TEXT column.
  return { provider: e.provider, account_key: e.accountKey, external_id: e.externalId,
    occurred_on: e.occurredOn, kind: e.kind, amount: plainDecimal(e.amount), currency: e.currency, description: e.description,
    realized_pnl: e.realizedPnl == null ? null : plainDecimal(e.realizedPnl), trade: e.trade ?? null };
}

/** Split the payload so every statement's single bound JSON string stays under D1's size limit. */
function payloadChunks(payload: IngestRow[]): string[] {
  const encoder = new TextEncoder(), chunks: string[] = [];
  let parts: string[] = [], bytes = 2; // the brackets; commas are added per extra part
  for (const row of payload) {
    const text = JSON.stringify(row), size = encoder.encode(text).length;
    if (size + 2 > MAX_PAYLOAD_BYTES) throw new ImportError("An entry exceeds the import size limit.");
    if (parts.length && bytes + size + 1 > MAX_PAYLOAD_BYTES) { chunks.push(`[${parts.join(",")}]`); parts = []; bytes = 2; }
    bytes += size + (parts.length ? 1 : 0);
    parts.push(text);
  }
  if (parts.length || !chunks.length) chunks.push(`[${parts.join(",")}]`);
  return chunks;
}

// Preserve all digits, accepting old values like "1.2000" as equal to "1.2".
function normalizedDecimal(column: SQL) {
  return sql`case when instr(${column}, '.') > 0 then rtrim(rtrim(${column}, '0'), '.') else ${column} end`;
}

function ingestStatement(payloadJson: string, guard: SQL) {
  const tradeChanged = TRADE_FIELDS.map((f) => `json_extract(imported_entries.trade, '$.${f}') is not json_extract(excluded.trade, '$.${f}')`).join("\n          or ");
  return sql`
      with guard as materialized (${guard}), incoming as (
        select json_extract(item.value, '$.provider') as provider, json_extract(item.value, '$.account_key') as account_key,
          json_extract(item.value, '$.external_id') as external_id, json_extract(item.value, '$.occurred_on') as occurred_on,
          json_extract(item.value, '$.kind') as kind, json_extract(item.value, '$.amount') as amount,
          json_extract(item.value, '$.currency') as currency, json_extract(item.value, '$.description') as description,
          json_extract(item.value, '$.realized_pnl') as realized_pnl, json_extract(item.value, '$.trade') as trade
        from json_each(${payloadJson}) as item
      )
      insert into imported_entries (provider, account_key, external_id, occurred_on, kind, amount, currency, description, realized_pnl, trade, status)
      select provider, account_key, external_id, occurred_on, kind, amount, currency, description, realized_pnl, trade,
        case when kind = 'trade' then 'reviewed' else 'pending' end from incoming where exists (select 1 from guard)
      -- An identical re-import writes nothing (no dead row). A changed one hits NOT NULL and fails the whole import.
      on conflict (provider, account_key, external_id) do update set amount = null
        where ${normalizedDecimal(sql`imported_entries.amount`)} is not excluded.amount
          or imported_entries.currency is not excluded.currency
          or imported_entries.occurred_on is not excluded.occurred_on
          or imported_entries.kind is not excluded.kind
          or ${normalizedDecimal(sql`imported_entries.realized_pnl`)} is not excluded.realized_pnl
          or (imported_entries.trade is null) != (excluded.trade is null)
          or ${sql.raw(tradeChanged)}
      returning 1 as inserted`;
}

/**
 * One statement per payload chunk (each `returning 1` per inserted row). Run them in one d1Batch to
 * make a multi-chunk import atomic, including concurrent duplicate imports.
 */
export function prepareIngest(input: ImportEntry[], guard: SQL = sql`select 'import' as provider`) {
  const entries = uniqueEntries(input);
  if (entries.length > 25_000) throw new ImportError("This import is too large. Use a shorter statement period.");
  const queries = payloadChunks(entries.map(ingestPayload)).map((json) => ingestStatement(json, guard));
  return { queries, count: entries.length };
}

/**
 * CTEs that pair each row of a `source` CTE (id, occurred_on, currency, signed amount, post_amount) with an entry the
 * person logged (by hand or from a schedule) on the same day, currency, amount and direction. One logged
 * entry stands in for one import only: two ₱500 card payments against one logged "Lunch ₱500" leave
 * the second without a twin. A logged entry already matched to an earlier import is taken.
 * `twins.twin_id` is null when the row has no twin.
 */
export const twinCtes = sql`
  twin_keys as (
    select s.id, s.occurred_on, s.currency, s.post_amount as amount,
      (case when cast(s.amount as numeric) > 0 then 'income' else 'expense' end) as kind,
      row_number() over (partition by s.occurred_on, s.currency, s.post_amount, cast(s.amount as numeric) > 0 order by s.id) as n
    from source s
  ), free_twins as (
    select f.id, f.occurred_on, f.currency, f.amount, f.kind,
      row_number() over (partition by f.occurred_on, f.currency, f.amount, f.kind order by f.created_at, f.id) as n
    from cash_flows f
    where exists (select 1 from twin_keys k where k.occurred_on = f.occurred_on and k.currency = f.currency and k.amount = f.amount and k.kind = f.kind)
      and not exists (select 1 from imported_entries i where i.id = f.id)
      and not exists (select 1 from imported_entries i where i.twin_cash_flow_id = f.id)
  ), twins as (
    select k.id, t.id as twin_id from twin_keys k
    left join free_twins t on t.occurred_on = k.occurred_on and t.currency = k.currency and t.amount = k.amount and t.kind = k.kind and t.n = k.n
  )`;

/** A per-batch marker distinguishes a successful insert from an unrelated row with the same id.
 * The real notes replace it before the batch commits. Only manual and recurring rows can be twins. */
export async function postMatchedEntries(source: SQL, ids: string[], decision: "rule" | "ai") {
  const marker = crypto.randomUUID();
  const posted = sql`exists (select 1 from cash_flows f where f.id = s.id and f.notes = ${marker})`;
  const duplicate = sql`s.converted is not null and t.twin_id is not null`;
  const notes = decision === "rule"
    ? sql`'Automatically imported; PHP conversion uses the rate on the transaction date.'`
    : sql`'Categorized by AI: ' || (select ai_reason from imported_entries where id = cash_flows.id)`;
  const update = decision === "rule"
    ? sql`with ${source}
        update imported_entries set category_id = s.target_category, categorized_by = 'rule', ai_reason = null, ai_suggestion = null,
          status = case when ${posted} then 'posted' else 'pending' end, updated_at = ${Date.now()}
        from source s where imported_entries.id = s.id returning imported_entries.status`
    : sql`with ${source}, ${twinCtes}
        update imported_entries set category_id = case when ${duplicate} then null else s.target_category end, categorized_by = 'ai',
          ai_reason = case when ${duplicate} then 'Already in Transactions: ' || s.reason else s.reason end,
          twin_cash_flow_id = case when ${duplicate} then t.twin_id else null end, ai_suggestion = null,
          status = case when ${posted} then 'posted' when ${duplicate} then 'ignored' else 'pending' end, updated_at = ${Date.now()}
        from source s left join twins t on t.id = s.id
        where imported_entries.id = s.id returning imported_entries.status`;
  const [, updated] = await d1Batch([
    sql`with ${source}, ${twinCtes}
      insert into cash_flows (id, kind, occurred_on, amount, currency, amount_php, category_id, description, account, notes)
      select s.id, case when cast(s.amount as numeric) > 0 then 'income' else 'expense' end,
        s.occurred_on, s.post_amount, s.currency, s.converted, s.target_category, s.description, upper(s.provider), ${marker}
      from source s where s.converted is not null
        and not exists (select 1 from twins t where t.id = s.id and t.twin_id is not null)
      on conflict (id) do nothing`,
    update,
    sql`update cash_flows set notes = ${notes}
        where id in (select value from json_each(${JSON.stringify(ids)})) and notes = ${marker}`,
  ]);
  return updated;
}

/** Each entry's PHP rate on its own date, for posting. */
export async function postingRates(entries: readonly { currency: string; occurredOn: string }[]) {
  try {
    const rateOf = await phpRatesOn(entries.map((e) => ({ currency: e.currency, on: e.occurredOn })));
    return (e: { currency: string; occurredOn: string }) => rateOf(e.currency, e.occurredOn);
  } catch {
    // Entries without a rate stay waiting and are retried later.
    return () => null;
  }
}

/** Saves statement closing balances; a balance dated before the saved one is kept out. Returns the currencies updated. */
export async function saveStatementBalances(balances: StatementBalance[]): Promise<string[]> {
  // Several statements for one account: only the latest reaches the upsert (it cannot touch a row twice).
  const latest = new Map<string, StatementBalance>();
  for (const balance of balances) {
    const key = `${balance.provider}:${balance.account}:${balance.currency}`;
    if ((latest.get(key)?.asOf ?? "") <= balance.asOf) latest.set(key, balance);
  }
  if (!latest.size) return [];
  const payload = JSON.stringify([...latest.values()].map((b) => ({ provider: b.provider, account: b.account,
    currency: b.currency, amount: statementBalances.amount.mapToDriverValue(b.amount), as_of: b.asOf })));
  // `where true` ends the SELECT: without it SQLite reads ON CONFLICT as a join's ON.
  const saved = await getDb().all<{ currency: string }>(sql`
    insert into statement_balances (provider, account, currency, amount, as_of)
    select json_extract(item.value, '$.provider'), json_extract(item.value, '$.account'), json_extract(item.value, '$.currency'),
      json_extract(item.value, '$.amount'), json_extract(item.value, '$.as_of')
    from json_each(${payload}) as item
    where true
    on conflict (provider, account, currency) do update set amount = excluded.amount, as_of = excluded.as_of, updated_at = ${Date.now()}
      where excluded.as_of >= statement_balances.as_of
    returning currency`);
  return [...new Set(saved.map((row) => row.currency))].sort();
}

export async function ingestEntries(input: ImportEntry[], lease?: { provider: string; id: string }) {
  const guard = lease ? sql`select provider from account_connections where provider = ${lease.provider} and sync_lease = ${lease.id}` : undefined;
  const { queries, count } = prepareIngest(input, guard);
  // The guard is re-read inside the same batch transaction, so the active check matches the insert's guard.
  try {
    const results = await d1Batch([...queries, guard ?? sql`select 1`]);
    if (!results.at(-1)?.length) throw new ImportError("The connection changed during import. Sync again.");
    const inserted = results.slice(0, -1).reduce((n, rows) => n + rows.length, 0);
    return { inserted, duplicates: count - inserted };
  } catch (error) {
    if (error instanceof ImportError) throw error;
    const constraint = sqliteConstraint(error);
    if (constraint?.kind === "not_null" && constraint.table === "imported_entries" && constraint.column === "amount") {
      throw new ImportError("A transaction ID already exists with different amounts or dates. No records were changed. Check the statement and fee format.");
    }
    throw error;
  }
}

export async function applyCategoryRules(entryIds?: string[]) {
  const db = getDb();
  const [rules, pending] = await Promise.all([
    db.select().from(categoryRules).where(eq(categoryRules.enabled, true)),
    db.select({ ...getTableColumns(importedEntries), rawAmount: sql<string>`${importedEntries.amount}`.as("raw_amount") })
      .from(importedEntries).where(and(eq(importedEntries.status, "pending"),
      inArray(importedEntries.provider, [...BANK_PROVIDERS, "ibkr"]), inArray(importedEntries.currency, [...CURRENCIES]),
      inArray(importedEntries.kind, ["payment", "transfer", "reward", "dividend", "interest", "fee", "tax"]),
      sql`abs(cast(${importedEntries.amount} as numeric)) >= 0.005`,
      // Apply rules only to candidates that can match an active rule. Old unrelated entries cannot starve the queue.
      sql`exists (select 1 from category_rules r where r.enabled = 1 and (r.provider is null or r.provider = ${importedEntries.provider})
        and r.kind = case when cast(${importedEntries.amount} as numeric) > 0 then 'income' else 'expense' end
        and instr(lower(${importedEntries.description}), lower(r.contains)) > 0)`,
      entryIds ? sql`${importedEntries.id} in (select value from json_each(${JSON.stringify(entryIds)}))` : undefined))
      .orderBy(asc(importedEntries.updatedAt), asc(importedEntries.id)).limit(500),
  ]);
  const rotateQueue = async () => {
    if (pending.length) await db.run(sql`update imported_entries set updated_at = ${Date.now()}
      where status = 'pending' and id in (select value from json_each(${JSON.stringify(pending.map((e) => e.id))}))`);
  };
  const matches = pending.flatMap((entry) => { const rule = matchingRule(entry, rules); return rule ? [{ entry, rule }] : []; });
  if (!matches.length) { await rotateQueue(); return { posted: 0, suggested: 0 }; }
  // Each entry converts at its own date's rate; entries without one wait for valid FX.
  const rateOf = await postingRates(matches.filter((m) => m.rule.autoPost).map((m) => m.entry));
  const payload = matches.map(({ entry, rule }) => {
    const rate = rule.autoPost ? rateOf(entry) : null;
    return { id: entry.id, rule_id: rule.id, contains: rule.contains, category_id: rule.categoryId,
      auto_post: rule.autoPost ? 1 : 0, ...postingAmounts(entry.rawAmount, rate) };
  });
  const instructions = sql`instructions as (select json_extract(item.value, '$.id') as id, json_extract(item.value, '$.rule_id') as rule_id,
      json_extract(item.value, '$.contains') as contains, cast(json_extract(item.value, '$.category_id') as integer) as category_id,
      cast(json_extract(item.value, '$.auto_post') as integer) as auto_post,
      json_extract(item.value, '$.postAmount') as post_amount, json_extract(item.value, '$.converted') as converted
    from json_each(${JSON.stringify(payload)}) as item)`;
  const source = sql`source as materialized (
      select e.*, i.post_amount, i.converted, i.category_id as target_category from imported_entries e
      join instructions i on e.id = i.id join category_rules r on r.id = i.rule_id and r.enabled = 1
        and r.contains = i.contains and r.category_id = i.category_id and r.auto_post = i.auto_post
        and (r.provider is null or r.provider = e.provider) and r.kind = case when cast(e.amount as numeric) > 0 then 'income' else 'expense' end
      join categories c on c.id = r.category_id and c.archived = 0 and c.kind = r.kind
      where e.status = 'pending' order by e.id)`;
  const updated = await postMatchedEntries(sql`${instructions}, ${source}`, payload.map((r) => r.id), "rule");
  // Ambiguous/archived-category candidates must not permanently block a backlog larger than the batch.
  await rotateQueue();
  return { posted: updated.filter((r) => r.status === "posted").length, suggested: updated.filter((r) => r.status === "pending").length };
}
