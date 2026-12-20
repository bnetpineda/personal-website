import "server-only";
import { createGateway, experimental_evaluate, generateText, Output, type Experimental_EvaluationModel, type LanguageModel } from "ai";
import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { cashFlows, categories, categoryRules, importedEntries, type ImportedEntry } from "@/lib/db/schema";
import { SITE } from "@/lib/constants";
import { env } from "@/lib/env";
import { postingRates, postMatchedEntries } from "./service";
import { postingAmounts } from "./posting";
import { logError } from "@/lib/log";
import { deadlineFor, timeLeft } from "../deadline";
import { AI_BATCH_SIZE, aiOutputSchema, buildCategorizePrompt, buildEvaluationQuestion, ledgerDecision, rememberedDecision, routineDecision, settleEvaluation, unconvertibleDecision, validateDecisions,
  type AiDecision, type AiExample } from "./ai-review";
import { isGenericDescription, payeeKey } from "../payee";
import { conversionPairs, reversalSets, transferSuggestions } from "./review";
import { ImportError } from "./types";

export interface AiRunResult { skipped: boolean; claimed: number; linked: number; posted: number; duplicates: number; held: number; transfers: number; investment: number; ignored: number; unsure: number;
  /** The time budget ran out with entries still waiting; they are filed on the next sync or the daily job. */
  stopped?: boolean }

const STATUS_FOR = { transfer: "transfer", investment: "reviewed", ignore: "ignored" } as const;
const RUN_LIMIT = 300;
const COUNTS = ["claimed", "linked", "posted", "duplicates", "held", "transfers", "investment", "ignored", "unsure"] as const;

/** A language model answers a whole batch in one prompt; an evaluation model (Jev) answers one choice per entry. */
export type Classifier = { kind: "language"; model: LanguageModel } | { kind: "evaluation"; model: Experimental_EvaluationModel };

/** A claimed row as D1 returns it: decimals cast to real, timestamps as epoch-ms, trade as JSON text. */
interface ClaimRow {
  id: string; provider: string; accountKey: string; externalId: string; occurredOn: string; kind: string;
  amount: number; currency: string; description: string; realizedPnl: number | null; trade: string | null;
  status: string; categoryId: number | null; transferId: string | null; categorizedBy: string | null;
  aiReason: string | null; aiSuggestion: string | null; aiAttemptedAt: number | null; twinCashFlowId: string | null;
  createdAt: number; updatedAt: number;
}

function claimRowToEntry(row: ClaimRow): ImportedEntry {
  return {
    ...row,
    provider: row.provider as ImportedEntry["provider"], kind: row.kind as ImportedEntry["kind"],
    status: row.status as ImportedEntry["status"], categorizedBy: row.categorizedBy as ImportedEntry["categorizedBy"],
    aiSuggestion: row.aiSuggestion as ImportedEntry["aiSuggestion"],
    trade: typeof row.trade === "string" ? JSON.parse(row.trade) : row.trade,
    aiAttemptedAt: row.aiAttemptedAt == null ? null : new Date(row.aiAttemptedAt),
    createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt),
  };
}

function configuredClassifier(apiKey: string): Classifier {
  const gateway = createGateway({ apiKey }), id = env.aiCategorizeModel();
  return id.startsWith("typesafe-ai/") ? { kind: "evaluation", model: gateway.evaluationModel(id) } : { kind: "language", model: gateway(id) };
}

/**
 * Files every pending entry that rules did not post. Exact transfer pairs are linked first without
 * the model; everything else takes the model's answer as final. Each entry is claimed before the
 * model call, so overlapping runs (sync + import + cron) never pay twice. An entry still pending an
 * hour after its claim (no exchange rate yet, or an answer that failed validation) is asked again;
 * `retry` asks again right away. Posting keeps the rule path's guards: pending rows only and
 * category kind matches the amount's sign; a same-day twin the person logged (by hand or from a schedule) is ignored instead.
 */
export async function categorizeWithAi({ retry = false, limit = RUN_LIMIT, model, classifier: given, entryIds, ledgerShortcut = true, signal }: {
  retry?: boolean; limit?: number; model?: LanguageModel; classifier?: Classifier; entryIds?: string[];
  /** Aborts model calls when the caller's time is up; their entries are released for the next run. */
  signal?: AbortSignal;
  /** false sends crypto rewards and fees to the model too, instead of deciding them locally. */
  ledgerShortcut?: boolean;
} = {}): Promise<AiRunResult> {
  const result: AiRunResult = { skipped: false, claimed: 0, linked: 0, posted: 0, duplicates: 0, held: 0, transfers: 0, investment: 0, ignored: 0, unsure: 0 };
  const apiKey = env.aiGatewayApiKey();
  if (!model && !given && !apiKey) return { ...result, skipped: true };
  const classifier: Classifier = given ?? (model ? { kind: "language", model } : configuredClassifier(apiKey!));
  const db = getDb();
  result.ignored += await ignoreReversals(entryIds);
  result.linked = await linkExactTransfers(entryIds);
  await pairFiledTransfers();
  const nowMs = Date.now();
  // One UPDATE claims the batch: the MATERIALIZED claim CTE is evaluated once (so stamping rows cannot
  // shrink it mid-update), and the single statement is atomic against overlapping runs.
  const claimSql = sql`
    with claim as materialized (
      select id from imported_entries where status = 'pending'
        ${retry ? sql`` : sql`and (ai_attempted_at is null or ai_attempted_at < ${nowMs - 3_600_000})`}
        ${entryIds ? sql`and id in (select value from json_each(${JSON.stringify(entryIds)}))` : sql``}
      order by occurred_on asc, id asc limit ${limit})
    update imported_entries set ai_attempted_at = ${nowMs}
    where id in (select id from claim) and status = 'pending'
    returning id, provider, account_key as "accountKey", external_id as "externalId", occurred_on as "occurredOn", kind,
      cast(amount as real) as amount, currency, description, cast(realized_pnl as real) as realizedPnl, trade, status,
      category_id as "categoryId", transfer_id as "transferId", categorized_by as "categorizedBy", ai_reason as "aiReason",
      ai_suggestion as "aiSuggestion", ai_attempted_at as "aiAttemptedAt", twin_cash_flow_id as "twinCashFlowId",
      created_at as "createdAt", updated_at as "updatedAt"`;
  const [claimedRows, options, examples] = await Promise.all([
    db.all<ClaimRow>(claimSql),
    db.select().from(categories).where(eq(categories.archived, false)).orderBy(categories.kind, categories.sortOrder, categories.name),
    loadExamples(),
  ]);
  const claimed = claimedRows.map(claimRowToEntry);
  result.claimed = claimed.length;
  const local = (entry: ImportedEntry) => unconvertibleDecision(entry) ?? (ledgerShortcut ? ledgerDecision(entry) : null) ?? routineDecision(entry, options, SITE.name)
    ?? rememberedDecision(entry, examples, options);
  const decided = claimed.flatMap((entry) => local(entry) ?? []);
  const pending = claimed.filter((entry) => !local(entry))
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.id.localeCompare(b.id));
  if (decided.length) addApplied(result, await applyDecisions(decided));
  const batches = Array.from({ length: Math.ceil(pending.length / AI_BATCH_SIZE) }, (_, i) => pending.slice(i * AI_BATCH_SIZE, (i + 1) * AI_BATCH_SIZE));
  const settled = await Promise.allSettled(batches.map(async (batch) => {
    try {
      const { decisions, rejected } = await decide(classifier, batch, options, examples, signal);
      return { applied: await applyDecisions(decisions), rejected: rejected.length };
    } catch (error) {
      // Release the claim so the next sync or cron retries this batch (and a persistent failure surfaces as a notification).
      await db.run(sql`update imported_entries set ai_attempted_at = null where status = 'pending'
        and id in (select value from json_each(${JSON.stringify(batch.map((entry) => entry.id))}))`);
      throw error;
    }
  }));
  for (const outcome of settled) {
    if (outcome.status !== "fulfilled") continue;
    addApplied(result, outcome.value.applied);
    result.unsure += outcome.value.rejected;
  }
  const failed = settled.find((outcome) => outcome.status === "rejected");
  if (failed) throw failed.reason;
  return result;
}

function addApplied(result: AiRunResult, applied: Awaited<ReturnType<typeof applyDecisions>>) {
  result.posted += applied.posted; result.duplicates += applied.duplicates; result.held += applied.held;
  result.transfers += applied.transfers; result.investment += applied.investment; result.ignored += applied.ignored;
  result.unsure += applied.stale;
}

/**
 * The person's own decisions teach the model their habits: their rules, manual and rule posts, and
 * AI posts they re-categorized. Unedited AI answers are never fed back. One example per payee and
 * decision, so a hundred Shopee orders do not crowd out the payees the model has not seen.
 */
async function loadExamples(): Promise<AiExample[]> {
  const db = getDb(), e = importedEntries;
  const [rules, posted, moved] = await Promise.all([
    db.select({ contains: categoryRules.contains, provider: categoryRules.provider, kind: categories.kind, category: categories.name })
      .from(categoryRules).innerJoin(categories, eq(categories.id, categoryRules.categoryId))
      .where(and(eq(categoryRules.enabled, true), eq(categories.archived, false), ne(categories.name, "Other"))),
    db.select({ description: e.description, provider: e.provider, kind: categories.kind, category: categories.name })
      .from(e).innerJoin(cashFlows, eq(cashFlows.id, e.id)).innerJoin(categories, eq(categories.id, cashFlows.categoryId))
      .where(and(eq(e.status, "posted"), or(isNull(e.categorizedBy), ne(e.categorizedBy, "ai"), ne(cashFlows.categoryId, e.categoryId))))
      .orderBy(desc(cashFlows.updatedAt)).limit(400),
    db.select({ description: e.description, provider: e.provider, status: e.status }).from(e)
      .where(and(eq(e.categorizedBy, "manual"), inArray(e.status, ["transfer", "reviewed", "ignored"])))
      .orderBy(desc(e.updatedAt)).limit(100),
  ]);
  const decisionFor = { transfer: "transfer", reviewed: "investment", ignored: "ignore" } as const;
  const all: AiExample[] = [
    ...rules.map((r) => ({ description: r.contains, provider: r.provider ?? "any", decision: `post: ${r.kind} / ${r.category}` })),
    ...posted.map((p) => ({ description: p.description, provider: p.provider, decision: `post: ${p.kind} / ${p.category}` })),
    ...moved.map((m) => ({ description: m.description, provider: m.provider, decision: decisionFor[m.status as keyof typeof decisionFor] })),
  ];
  const seen = new Set<string>();
  return all.filter((example) => {
    if (isGenericDescription(example.description)) return false;
    const key = `${payeeKey(example.description)}|${example.decision}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 150);
}

/** Ignores unambiguous zero-net reversals and card refunds before they can reach Transactions. */
async function ignoreReversals(entryIds?: string[]) {
  const db = getDb();
  const candidates = await db.select().from(importedEntries).where(and(eq(importedEntries.status, "pending"),
    entryIds ? sql`${importedEntries.id} in (select value from json_each(${JSON.stringify(entryIds)}))` : undefined))
    .orderBy(desc(importedEntries.occurredOn)).limit(500);
  const sets = reversalSets(candidates);
  if (!sets.length) return 0;
  const payload = sets.flatMap((set) => {
    const groupId = crypto.randomUUID();
    return set.ids.map((id) => ({ id, group_id: groupId, expected: set.ids.length, reason: set.reason }));
  });
  // The completeness count runs inside the one UPDATE, so a group changed since it was picked is left alone.
  const result = await db.all<{ id: string }>(sql`
    with instructions as (select json_extract(item.value, '$.id') as id, json_extract(item.value, '$.group_id') as group_id,
      cast(json_extract(item.value, '$.expected') as integer) as expected, json_extract(item.value, '$.reason') as reason
      from json_each(${JSON.stringify(payload)}) as item)
    update imported_entries set status = 'ignored', category_id = null, categorized_by = 'ai',
      ai_reason = i.reason, ai_suggestion = null, updated_at = ${Date.now()}
    from instructions i
    where imported_entries.id = i.id and imported_entries.status = 'pending'
      and (select count(*) from imported_entries as e2 join instructions as i2 on i2.id = e2.id
        where i2.group_id = i.group_id and e2.status = 'pending') = i.expected
    returning imported_entries.id`);
  return result.length;
}

/** Links unambiguous transfer pairs (same currency, opposite amounts, 7 days) and Wise cross-currency conversions. */
async function linkExactTransfers(entryIds?: string[]) {
  const db = getDb();
  const candidates = await db.select().from(importedEntries).where(and(eq(importedEntries.status, "pending"),
    entryIds ? sql`${importedEntries.id} in (select value from json_each(${JSON.stringify(entryIds)}))` : undefined))
    .orderBy(desc(importedEntries.occurredOn)).limit(500);
  const sameCurrency = transferSuggestions(candidates);
  const pairedIds = new Set(sameCurrency.flatMap(([a, b]) => [a.id, b.id]));
  const conversions = conversionPairs(candidates).filter(([a, b]) => !pairedIds.has(a.id) && !pairedIds.has(b.id));
  const pairs = [
    ...sameCurrency.map(([a, b]) => ({ a, b, reason: "Matched transfer between your accounts" })),
    ...conversions.map(([a, b]) => ({ a, b, reason: "Currency conversion between Wise balances" })),
  ];
  if (!pairs.length) return 0;
  const payload = pairs.flatMap(({ a, b, reason }) => {
    const transferId = crypto.randomUUID();
    return [{ id: a.id, transfer_id: transferId, reason }, { id: b.id, transfer_id: transferId, reason }];
  });
  const result = await db.all<{ id: string }>(sql`
    with instructions as (select json_extract(item.value, '$.id') as id, json_extract(item.value, '$.transfer_id') as transfer_id,
      json_extract(item.value, '$.reason') as reason from json_each(${JSON.stringify(payload)}) as item)
    update imported_entries set status = 'transfer', transfer_id = i.transfer_id, category_id = null, categorized_by = 'ai',
      ai_reason = i.reason, ai_suggestion = null, updated_at = ${Date.now()}
    from instructions i
    where imported_entries.id = i.id and imported_entries.status = 'pending'
      and (select count(*) from imported_entries as e2 join instructions as i2 on i2.id = e2.id
        where i2.transfer_id = i.transfer_id and e2.status = 'pending') = 2
    returning imported_entries.id`);
  return result.length / 2;
}

/**
 * Pairs transfers that were each filed on their own, typically because the two sides came from
 * different uploads (Wise sends, MariBank receives, or two currency files of a Wise conversion).
 * Totals do not change; the pair becomes one movement.
 */
async function pairFiledTransfers() {
  const db = getDb(), e = importedEntries;
  // A bank transfer you filed or unlinked yourself (Bank activity) is left alone: re-pairing it would undo your decision.
  const filed = await db.select().from(e).where(and(eq(e.status, "transfer"), isNull(e.transferId), sql`not (${e.categorizedBy} is 'manual' and ${e.provider} in ('wise', 'maribank', 'gotyme'))`)).orderBy(desc(e.occurredOn)).limit(500);
  const asPending = filed.map((row) => ({ ...row, status: "pending" as const }));
  // Same narrow matching as pending suggestions: exact opposite amounts, same currency, within 7 days, plus Wise conversions.
  const sameCurrency = transferSuggestions(asPending);
  const pairedIds = new Set(sameCurrency.flatMap(([a, b]) => [a.id, b.id]));
  const pairs = [...sameCurrency, ...conversionPairs(asPending).filter(([a, b]) => !pairedIds.has(a.id) && !pairedIds.has(b.id))];
  if (!pairs.length) return 0;
  const payload = pairs.flatMap(([a, b]) => { const transferId = crypto.randomUUID(); return [{ id: a.id, transfer_id: transferId }, { id: b.id, transfer_id: transferId }]; });
  const result = await db.all<{ id: string }>(sql`
    with instructions as (select json_extract(item.value, '$.id') as id, json_extract(item.value, '$.transfer_id') as transfer_id
      from json_each(${JSON.stringify(payload)}) as item)
    update imported_entries set transfer_id = i.transfer_id, updated_at = ${Date.now()}
    from instructions i
    where imported_entries.id = i.id and imported_entries.status = 'transfer' and imported_entries.transfer_id is null
      and (select count(*) from imported_entries as e2 join instructions as i2 on i2.id = e2.id
        where i2.transfer_id = i.transfer_id and e2.status = 'transfer' and e2.transfer_id is null) = 2
    returning imported_entries.id`);
  return result.length / 2;
}

/**
 * For sync, import and cron paths: AI trouble must never fail the work that already succeeded.
 * A first sync can bring hundreds of entries, so keep going (bounded by rounds and time) while
 * runs come back full. Whatever is left waits for the next sync or the daily cron.
 */
export async function categorizeQuietly({ deadline = deadlineFor(160) }: { deadline?: number } = {}): Promise<AiRunResult | { error: string }> {
  if (timeLeft(deadline) < MIN_ROUND_MS) return { error: OUT_OF_TIME };
  // Model calls stop at the deadline, so a long run can't push the function past its time limit.
  const signal = AbortSignal.timeout(timeLeft(deadline));
  let total: AiRunResult | null = null;
  try {
    let last = await categorizeWithAi({ signal });
    total = { ...last };
    for (let round = 1; round < 4 && last.claimed === RUN_LIMIT; round++) {
      if (timeLeft(deadline) < MIN_ROUND_MS) return { ...total, stopped: true };
      last = await categorizeWithAi({ signal });
      for (const key of COUNTS) total[key] += last[key];
    }
    return total;
  } catch (error) {
    if (signal.aborted) return total ? { ...total, stopped: true } : { error: OUT_OF_TIME };
    return { error: error instanceof ImportError ? error.message : "AI categorization failed." };
  }
}

/** A round is worth starting only with time for a model answer and saving it. */
const MIN_ROUND_MS = 20_000;
const OUT_OF_TIME = "New activity is categorized on the next sync.";

/** The tail of an import or sync message: what the model filed just now. */
export function describeAiRun(run: AiRunResult | { error: string }): string {
  if ("error" in run) return ` ${run.error}`;
  if (run.skipped) return " Add AI_GATEWAY_API_KEY to categorize new activity automatically.";
  const parts = ([["posted", run.posted], ["transfers", run.transfers + run.linked * 2], ["investment", run.investment],
    ["ignored", run.ignored], ["already in Transactions", run.duplicates]] as const).filter(([, n]) => n > 0).map(([label, n]) => `${n} ${label}`);
  const waiting = run.held + run.unsure;
  const rest = run.stopped ? " The rest is categorized on the next sync." : "";
  if (!parts.length && !waiting) return rest;
  return ` Categorized: ${parts.join(", ") || "nothing yet"}.${waiting ? ` ${waiting} will be retried on the next sync.` : ""}${rest}`;
}

async function decide(classifier: Classifier, batch: ImportedEntry[], options: typeof categories.$inferSelect[], examples: AiExample[], signal?: AbortSignal) {
  try {
    if (classifier.kind === "evaluation") return validateDecisions(batch, options, { decisions: await evaluateEach(classifier.model, batch, options, examples, signal) });
    const { instructions, prompt } = buildCategorizePrompt(batch, options, examples);
    const { output } = await generateText({ model: classifier.model, instructions, prompt, temperature: 0, timeout: 60_000, maxRetries: 1, abortSignal: signal,
      output: Output.object({ schema: aiOutputSchema }) });
    return validateDecisions(batch, options, output);
  } catch (error) {
    logError("AI categorization failed", error);
    throw new ImportError("AI categorization is unavailable right now. New activity stays uncategorized and is retried on the next sync.");
  }
}

async function applyDecisions(decisions: AiDecision[]) {
  const db = getDb();
  const posts = decisions.filter((d) => d.decision === "post");
  const moves = decisions.flatMap((d) => d.decision === "post" ? [] : [{ id: d.id, status: STATUS_FOR[d.decision], reason: d.reason }]);
  const counts = { posted: 0, duplicates: 0, held: 0, transfers: 0, investment: 0, ignored: 0, stale: 0 };
  if (posts.length) {
    const entries = await db.select({ id: importedEntries.id, currency: importedEntries.currency, occurredOn: importedEntries.occurredOn,
      rawAmount: sql<string>`${importedEntries.amount}` })
      .from(importedEntries).where(sql`${importedEntries.id} in (select value from json_each(${JSON.stringify(posts.map((d) => d.id))}))`);
    // Each entry converts at its own date's rate; entries without one stay pending and are asked again later.
    const rateOf = await postingRates(entries);
    const amounts = new Map(entries.map((e) => [e.id, postingAmounts(e.rawAmount, rateOf(e))]));
    const payload = posts.map((d) => ({ id: d.id, category_id: d.categoryId, reason: d.reason, ...amounts.get(d.id) }));
    const instructions = sql`instructions as (select json_extract(item.value, '$.id') as id,
        cast(json_extract(item.value, '$.category_id') as integer) as category_id, json_extract(item.value, '$.reason') as reason,
        json_extract(item.value, '$.postAmount') as post_amount, json_extract(item.value, '$.converted') as converted
      from json_each(${JSON.stringify(payload)}) as item)`;
    const source = sql`source as materialized (
        select e.*, i.category_id as target_category, i.reason, i.post_amount, i.converted from imported_entries e
        join instructions i on e.id = i.id
        join categories c on c.id = i.category_id and c.archived = 0 and c.kind = case when cast(e.amount as numeric) > 0 then 'income' else 'expense' end
        where e.status = 'pending' order by e.id)`;
    const updated = await postMatchedEntries(sql`${instructions}, ${source}`, payload.map((r) => r.id), "ai");
    for (const row of updated) {
      if (row.status === "posted") counts.posted++;
      else if (row.status === "ignored") counts.duplicates++;
      else if (row.status === "pending") counts.held++;
    }
    counts.stale += posts.length - updated.length;
  }
  if (moves.length) {
    const result = await db.all<{ status: string }>(sql`
      with instructions as (select json_extract(item.value, '$.id') as id, json_extract(item.value, '$.status') as status,
        json_extract(item.value, '$.reason') as reason from json_each(${JSON.stringify(moves)}) as item)
      update imported_entries set status = i.status, category_id = null, categorized_by = 'ai', ai_reason = i.reason, ai_suggestion = null, updated_at = ${Date.now()}
      from instructions i where imported_entries.id = i.id and imported_entries.status = 'pending'
        and (i.status <> 'transfer' or imported_entries.kind in ('payment', 'transfer', 'other'))
      returning imported_entries.status`);
    for (const row of result) {
      if (row.status === "transfer") counts.transfers++;
      else if (row.status === "reviewed") counts.investment++;
      else counts.ignored++;
    }
    counts.stale += moves.length - result.length;
  }
  return counts;
}

/** Evaluation models take one state per call: ask every entry its own question, a few at a time. */
async function evaluateEach(model: Experimental_EvaluationModel, batch: ImportedEntry[], options: typeof categories.$inferSelect[], examples: AiExample[], signal?: AbortSignal) {
  const decisions: ReturnType<typeof settleEvaluation>[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(8, batch.length) }, async () => {
    while (next < batch.length) {
      const index = next++;
      const { state, instructions, criteria } = buildEvaluationQuestion(batch[index], options, examples);
      const timeout = AbortSignal.timeout(30_000);
      const { answers } = await experimental_evaluate({ model, state, maxRetries: 1, abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        questions: { decision: { type: "choice", instructions, criteria } } });
      const choice = String(answers.decision.choice);
      decisions.push(settleEvaluation(`e${index + 1}`, choice, options, batch[index].amount, answers.decision.probabilities));
    }
  }));
  return decisions;
}
