/*
 * Adds up AI coding usage on this computer (Claude Code, Codex, OpenCode, Antigravity) from each tool's own
 * logs and sends daily totals to the personal website. Works with any mix of the tools; none is required.
 *
 *   bun run usage:sync --dry-run   # Read the logs and print the totals without sending them
 *   bun run usage:sync             # Also POST them to $USAGE_SYNC_URL with $USAGE_SYNC_SECRET
 *
 * Zero prompts, file paths, or session text ever leave the machine.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { loadEnvConfig } from "@next/env";
import { bucketUsage, combineUsage, lookupModelRate, type ModelRateMap } from "../lib/usage/collect";
import { machineUsageSchema } from "../lib/usage/schema";
import { formatTokens, formatUsd } from "../lib/usage/types";
import { Ledger, mergeOpenCode } from "./usage/ledger";
import { importT3History, readAntigravity, readClaude, readCodex, readOpenCode } from "./usage/sources";

loadEnvConfig(process.cwd());

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
if (args.some((arg) => arg !== "--dry-run")) {
  throw new Error("Only --dry-run is supported. Set USAGE_SYNC_URL to target a local Worker.");
}

const dataDir = process.env.USAGE_DATA_DIR || join(homedir(), ".local", "share", "personal-website-usage");
const machineId = process.env.USAGE_MACHINE_ID || hostname().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
const machineLabel = process.env.USAGE_MACHINE_LABEL || hostname();
const timezone = process.env.USAGE_TIMEZONE || "Asia/Manila";

const RATES_URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";

/** Public API prices, fetched once a day so that new models are priced without a code change. */
async function loadRates(): Promise<ModelRateMap> {
  const path = join(dataDir, "model-rates.json");
  const saved = existsSync(path);
  if (!saved || Date.now() - statSync(path).mtimeMs > 86_400_000) {
    try {
      const response = await fetch(RATES_URL, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.text();
      if (!lookupModelRate(JSON.parse(body), "claude-opus-5-5")) throw new Error("unexpected contents");
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(path, body);
    } catch (error) {
      if (!saved) throw new Error(`Could not download model prices: ${error instanceof Error ? error.message : error}`);
      console.warn("[usage-sync] could not refresh model prices; using the saved ones");
    }
  }
  return JSON.parse(readFileSync(path, "utf8"));
}

async function main() {
  const ledger = new Ledger(dataDir);
  const readers = { "Claude Code": readClaude, Codex: readCodex, OpenCode: readOpenCode, Antigravity: readAntigravity, "T3 Code history": importT3History };
  const failed: string[] = [];
  for (const [name, read] of Object.entries(readers)) {
    try {
      await read(ledger);
    } catch (error) {
      // One tool changing its log format must not stop the others. The ledger keeps what it had.
      failed.push(name);
      console.error(`[usage-sync] could not read ${name}:`, error instanceof Error ? error.message : error);
    }
  }

  const rates = await loadRates();
  const records = mergeOpenCode(ledger.rows()).map((row) => ({
    timestampMs: row.ts,
    provider: row.provider,
    model: row.model,
    sessionId: row.session,
    uncachedInput: row.input,
    cacheRead: row.cacheRead,
    cacheWrite: row.cacheWrite,
    cacheWrite1h: row.cacheWrite1h,
    output: row.output,
    speed: row.fast ? ("fast" as const) : ("standard" as const),
  }));
  ledger.close();

  const usage = machineUsageSchema.parse(bucketUsage({ records, rates, machineId, machineLabel, timezone }));
  const { windows } = combineUsage([usage]);
  console.log(`[usage-sync] ${machineLabel} (${machineId})`);
  for (const [name, w] of Object.entries(windows)) {
    console.log(`  ${name}: ${formatUsd(w.totalCost)}, ${formatTokens(w.totals.processedTokens)} tokens, ${w.sessionCount} sessions`);
    for (const p of w.providers) console.log(`    ${p.label}: ${formatUsd(p.cost)}, ${formatTokens(p.tokens)} tokens`);
  }
  const unpriced = windows.all.models.filter((m) => m.tokens > 0 && !lookupModelRate(rates, m.model)).map((m) => m.model);
  if (unpriced.length) console.log(`  No public price, counted as $0: ${[...new Set(unpriced)].join(", ")}`);

  if (!dryRun) await send(JSON.stringify(usage));
  if (failed.length) process.exitCode = 1;
}

async function send(body: string) {
  const syncUrl = process.env.USAGE_SYNC_URL?.trim() || "https://www.bnetpineda.dev/api/usage/sync";
  const syncSecret = process.env.USAGE_SYNC_SECRET?.trim() || process.env.CRON_SECRET?.trim();
  if (!syncSecret) throw new Error("Set USAGE_SYNC_SECRET (or CRON_SECRET), or pass --dry-run.");

  const res = await fetch(syncUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${syncSecret}` },
    body,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Sync failed (${res.status})`);
  const ack = (await res.json()) as { ok?: boolean; updatedAt?: string };
  if (!ack.ok || !ack.updatedAt || !Number.isFinite(Date.parse(ack.updatedAt))) {
    throw new Error("Sync did not confirm that the totals were saved");
  }
  console.log(`[usage-sync] sent, updatedAt=${ack.updatedAt}`);
}

main().catch((err) => {
  console.error("[usage-sync] error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
