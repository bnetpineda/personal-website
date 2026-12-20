"use server";

import { eq, getTableColumns, sql } from "drizzle-orm";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { d1Batch, getDb } from "@/lib/db";
import { importedEntries } from "@/lib/db/schema";
import { refileChoices } from "@/lib/finance/imports/review";
import { postingAmounts } from "@/lib/finance/imports/posting";
import { failure, idSchema, type FormState } from "@/lib/finance/schemas";
import { phpRatesOn } from "@/lib/finance/service";
import { refreshAdmin } from "@/lib/finance/refresh";

/*
 * Bank activity: re-filing a bank import the rules or AI got wrong. Every move is the person's own
 * decision (categorized_by = 'manual'), so the model learns from it and nothing re-files it later.
 * A move away from Transactions deletes the entry posted for it (same id); leaving a transfer pair
 * unlinks its partner too.
 */

const BANKS = sql`('wise', 'maribank', 'gotyme')`;

const FILED_BY_YOU = "Imported transaction, filed by you from Bank activity; PHP conversion uses the rate on its date.";

/*
 * SQLite CTEs cannot contain data-modifying statements, so each move below is one atomic D1
 * batch of ordered statements instead of one Postgres CTE statement; EXISTS guards on the
 * source row (re-checked per statement) keep the same all-or-nothing, same-snapshot effect.
 * Amounts are decimal TEXT: CAST for sign only, round before binding money.
 * Timestamps are epoch-ms integers, bound as numbers.
 */

async function entryFor(id: string) {
  const [entry] = await getDb().select({ ...getTableColumns(importedEntries), rawAmount: sql<string>`${importedEntries.amount}`.as("raw_amount") })
    .from(importedEntries).where(eq(importedEntries.id, id)).limit(1);
  return entry;
}

function done(message: string): FormState {
  refreshAdmin();
  return { ok: true, message };
}

/** Posts a bank import to Transactions in a category of its kind (money in → income, out → spending). */
export async function postBankEntry(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = z.object({ id: idSchema, categoryId: z.coerce.number({ error: "Pick a category" }).int().positive("Pick a category") })
    .safeParse({ id: formData.get("id"), categoryId: formData.get("categoryId") || undefined });
  if (!parsed.success) return failure("Pick a category.", formData, { categoryId: ["Pick a category"] });
  const { id, categoryId } = parsed.data;
  const entry = await entryFor(id);
  if (!entry || !refileChoices(entry).post) return failure("This entry can't be posted. Refresh the page.", formData);
  let rate: number | null = null;
  try { rate = (await phpRatesOn([{ currency: entry.currency, on: entry.occurredOn }]))(entry.currency, entry.occurredOn); } catch { rate = null; }
  if (!rate) return failure(`Couldn't get a ${entry.currency}→PHP rate. Try again.`, formData);
  const { postAmount, converted } = postingAmounts(entry.rawAmount, rate);
  if (!converted) return failure("That amount is outside the transaction range.", formData);
  const now = Date.now();
  // A conflicting row might already have the standard notes. Only match this batch's
  // insert, and replace the marker before the transaction becomes visible.
  const marker = crypto.randomUUID();
  const [, , postedRows] = await d1Batch([
    // Post to Transactions, only from a matching active category on a not-yet-posted bank entry.
    sql`
      insert into cash_flows (id, kind, occurred_on, amount, currency, amount_php, category_id, description, account, notes)
      select s.id, c.kind, s.occurred_on,
        ${postAmount}, s.currency, ${converted}, c.id,
        s.description, upper(s.provider), ${marker}
      from imported_entries s
      join categories c on c.id = ${categoryId} and c.archived = 0
        and c.kind = case when cast(s.amount as real) > 0 then 'income' else 'expense' end
      where s.id = ${id} and s.provider in ${BANKS} and s.status <> 'posted'
        and s.amount = ${entry.rawAmount} and s.currency = ${entry.currency} and s.occurred_on = ${entry.occurredOn}
      on conflict (id) do nothing`,
    // Only once that row landed: leave a linked transfer partner unlinked too.
    sql`
      update imported_entries set transfer_id = null, updated_at = ${now}
      where id <> ${id} and transfer_id is not null
        and transfer_id = (select transfer_id from imported_entries where id = ${id})
        and exists (select 1 from cash_flows where id = ${id} and notes = ${marker})`,
    sql`
      update imported_entries set status = 'posted', category_id = ${categoryId}, categorized_by = 'manual', ai_reason = null, ai_suggestion = null,
        transfer_id = null, twin_cash_flow_id = null, updated_at = ${now}
      where id = ${id} and provider in ${BANKS} and status <> 'posted'
        and exists (select 1 from cash_flows where id = ${id} and notes = ${marker})
      returning id`,
    sql`update cash_flows set notes = ${FILED_BY_YOU} where id = ${id} and notes = ${marker}`,
  ]);
  if (!postedRows.length) return failure("Choose an active category that matches money in or out.", formData, { categoryId: ["Pick another category"] });
  return done(`Added ${entry.description} to your activity.`);
}

/** Files a bank import as a transfer between your own accounts, or ignores it. Either way it leaves Transactions. */
export async function fileBankEntry(id: string, as: "transfer" | "ignore"): Promise<FormState> {
  await requireAdmin();
  if (!idSchema.safeParse(id).success || (as !== "transfer" && as !== "ignore")) return failure("Unknown entry.");
  const entry = await entryFor(id);
  if (!entry || !refileChoices(entry)[as]) return failure("This entry can't be filed that way. Refresh the page.");
  const status = as === "transfer" ? "transfer" : "ignored";
  const now = Date.now();
  const source = sql`id = ${id} and provider in ${BANKS} and status <> ${status}
    and (${status} <> 'transfer' or kind in ('payment', 'transfer', 'other'))`;
  const [removedRows, , filedRows] = await d1Batch([
    sql`
      delete from cash_flows where id = ${id}
        and exists (select 1 from imported_entries where ${source} and status = 'posted')
      returning id`,
    sql`
      update imported_entries set transfer_id = null, updated_at = ${now}
      where id <> ${id} and transfer_id is not null
        and transfer_id = (select transfer_id from imported_entries where ${source})`,
    sql`
      update imported_entries set status = ${status}, category_id = null, categorized_by = 'manual', ai_reason = null, ai_suggestion = null,
        transfer_id = null, twin_cash_flow_id = null, updated_at = ${now}
      where ${source}
      returning id`,
  ]);
  if (!filedRows.length) return failure("Already filed that way. Refresh the page.");
  const removed = removedRows.length > 0;
  return done(`${entry.description}: ${as === "transfer" ? "filed as a transfer" : "ignored"}${removed ? ", and removed from Transactions" : ""}.`);
}

/** Separates a wrongly matched transfer pair. Both stay transfers; re-file either one if it wasn't. */
export async function unlinkBankTransfer(id: string): Promise<FormState> {
  await requireAdmin();
  if (!idSchema.safeParse(id).success) return failure("Unknown entry.");
  const result = await getDb().all<{ id: string }>(sql`
    with source as (select transfer_id from imported_entries where id = ${id} and provider in ${BANKS} and status = 'transfer' and transfer_id is not null)
    update imported_entries set transfer_id = null, categorized_by = 'manual', ai_suggestion = null, updated_at = ${Date.now()}
    where transfer_id = (select transfer_id from source) returning id`);
  if (!result.length) return failure("That pair is already unlinked. Refresh the page.");
  return done("Unlinked. Both stay transfers; re-file either one if it wasn't.");
}
