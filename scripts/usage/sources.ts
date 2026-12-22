import { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { Ledger, SourceState, UsageRow } from "./ledger";

const home = homedir();
const dataHome = process.env.XDG_DATA_HOME || join(home, ".local", "share");

/** Where each tool keeps its logs. The same folders on Windows, macOS and Linux. */
export const DEFAULT_PATHS = {
  claude: join(process.env.CLAUDE_CONFIG_DIR || join(home, ".claude"), "projects"),
  codex: process.env.CODEX_HOME || join(home, ".codex"),
  opencode: join(dataHome, "opencode"),
  gemini: join(home, ".gemini"),
  /** T3 Code's own folder. Only for history that the tools have deleted since. */
  t3: process.env.T3_USERDATA_DIR || join(home, ".t3", "userdata"),
};

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" ? (value as Json) : {});
const count = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
const text = (value: unknown) => (typeof value === "string" ? value : "");

function files(root: string, pattern: string): string[] {
  if (!existsSync(root)) return [];
  return [...new Bun.Glob(pattern).scanSync({ cwd: root, absolute: true, dot: true })];
}

/** Size and time of a file, or null when it has not changed since it was last read. */
function changed(ledger: Ledger, path: string, also: string[] = []): { now: SourceState; before: SourceState | null } | null {
  const stats = [path, ...also].map((p) => statSync(p, { throwIfNoEntry: false })).filter((s) => s !== undefined);
  if (!stats.length) return null; // Deleted since it was listed.
  const size = stats.reduce((sum, s) => sum + s.size, 0);
  const mtime = Math.max(...stats.map((s) => s.mtimeMs));
  const before = ledger.state(path);
  if (before && before.size === size && before.mtime === mtime) return null;
  return { now: { size, mtime, offset: 0, memo: {} }, before };
}

type LineReader = (line: Json, memo: Record<string, unknown>) => UsageRow | null;

/** Reads only what was added to a log since last time. Codex compresses old logs, which are read whole. */
async function readLog(ledger: Ledger, path: string, needles: string[], read: LineReader) {
  const change = changed(ledger, path);
  if (!change) return;
  const { now, before } = change;
  const zipped = path.endsWith(".zst");
  const resume = !zipped && before && before.offset <= now.size;
  const start = resume ? before.offset : 0;
  const memo = resume ? before.memo : {};

  const added = await Bun.file(path).slice(start).bytes().catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null; // The tools tidy up their logs while this runs.
    throw error;
  });
  if (!added) return;
  const bytes = zipped ? Bun.zstdDecompressSync(added) : added;
  // The last line may still be half written; leave it for the next run.
  const end = zipped ? bytes.length : bytes.lastIndexOf(10) + 1;
  const rows: UsageRow[] = [];
  for (const line of new TextDecoder().decode(bytes.subarray(0, end)).split("\n")) {
    if (!needles.some((needle) => line.includes(needle))) continue;
    try {
      const row = read(object(JSON.parse(line)), memo);
      if (row) rows.push(row);
    } catch {
      // A damaged line says nothing about the ones after it.
    }
  }
  ledger.save(path, { ...now, offset: start + end, memo }, rows);
}

export async function readClaude(ledger: Ledger, root = DEFAULT_PATHS.claude) {
  for (const path of files(root, "**/*.jsonl")) {
    await readLog(ledger, path, ['"usage"'], (line) => {
      const message = object(line.message);
      const usage = object(message.usage);
      const ts = Date.parse(text(line.timestamp));
      const model = text(message.model);
      if (line.type !== "assistant" || !message.id || !message.usage || !ts || !model || model === "<synthetic>") return null;
      return {
        key: `${message.id}:${line.requestId}`,
        ts,
        provider: "claude",
        model,
        session: text(line.sessionId),
        input: count(usage.input_tokens),
        cacheRead: count(usage.cache_read_input_tokens),
        cacheWrite: count(usage.cache_creation_input_tokens),
        cacheWrite1h: count(object(usage.cache_creation).ephemeral_1h_input_tokens),
        output: count(usage.output_tokens),
        fast: usage.speed === "fast",
      };
    });
  }
}

export async function readCodex(ledger: Ledger, root = DEFAULT_PATHS.codex) {
  const needles = ['"token_usage_record"', '"turn_context"', '"thread_settings_applied"'];
  for (const path of files(root, "{sessions,archived_sessions}/**/*.{jsonl,jsonl.zst}")) {
    await readLog(ledger, path, needles, (line, memo) => {
      const payload = object(line.payload);
      if (line.type === "turn_context") {
        memo.model = payload.model ?? memo.model;
        // Switching models takes effect on the next turn, while the current one may still be finishing.
        memo.turns = { ...Object.fromEntries(Object.entries(object(memo.turns)).slice(-4)), [text(payload.turn_id)]: memo.model };
      } else if (line.type === "event_msg" && payload.type === "thread_settings_applied") {
        const settings = object(payload.thread_settings);
        memo.model = settings.model ?? memo.model;
        memo.fast = settings.service_tier === "priority";
      }
      const ts = Date.parse(text(line.timestamp));
      if (line.type !== "token_usage_record" || !payload.response_id || !ts) return null;
      const usage = object(payload.usage);
      const cacheRead = count(usage.cached_input_tokens);
      const cacheWrite = count(usage.cache_write_input_tokens);
      return {
        key: JSON.stringify(["codex", payload.thread_id, payload.response_id]),
        ts,
        provider: "codex",
        model: text(object(memo.turns)[text(payload.turn_id)]) || text(memo.model) || "unknown",
        session: text(payload.session_id) || text(payload.thread_id),
        // Codex counts cached tokens as part of the input, and reasoning as part of the output.
        input: Math.max(0, count(usage.input_tokens) - cacheRead - cacheWrite),
        cacheRead,
        cacheWrite,
        cacheWrite1h: 0,
        output: count(usage.output_tokens),
        fast: memo.fast === true,
      };
    });
  }
}

interface OpenCodeCall {
  id: string;
  session: string;
  ts: number;
  provider: string | null;
  model: string | null;
  input: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  output: number | null;
  reasoning: number | null;
}

export function readOpenCode(ledger: Ledger, root = DEFAULT_PATHS.opencode) {
  // Release channels other than the main one have their own opencode-<channel>.db.
  for (const path of files(root, "opencode*.db")) {
    const change = changed(ledger, path, [`${path}-wal`]);
    if (!change) continue;
    // A call is written when it starts and gets its token counts when it ends, so look back a few days.
    const since = change.before ? change.before.offset - 3 * 86_400_000 : 0;
    const db = new Database(path, { readonly: true });
    try {
      const tables = new Set((db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name));
      const tokens = `json_extract(data, '$.tokens.input') AS input, json_extract(data, '$.tokens.cache.read') AS cacheRead,
        json_extract(data, '$.tokens.cache.write') AS cacheWrite, json_extract(data, '$.tokens.output') AS output,
        json_extract(data, '$.tokens.reasoning') AS reasoning`;
      const calls: OpenCodeCall[] = [];
      if (tables.has("session_message")) {
        calls.push(...(db.query(`SELECT id, session_id AS session, time_created AS ts, json_extract(data, '$.model.providerID') AS provider,
          json_extract(data, '$.model.id') AS model, ${tokens} FROM session_message
          WHERE type IN ('assistant', 'compaction') AND time_created > ?`).all(since) as OpenCodeCall[]));
      }
      // Sessions from OpenCode 1 stay in their old table after an upgrade.
      if (tables.has("message")) {
        calls.push(...(db.query(`SELECT id, session_id AS session, time_created AS ts, json_extract(data, '$.providerID') AS provider,
          json_extract(data, '$.modelID') AS model, ${tokens} FROM message
          WHERE json_extract(data, '$.role') = 'assistant' AND time_created > ?`).all(since) as OpenCodeCall[]));
      }

      const rows: UsageRow[] = [];
      let newest = change.before?.offset ?? 0;
      for (const call of calls) {
        newest = Math.max(newest, call.ts);
        // OpenCode counts reasoning beside the output; it is billed as output.
        const output = count(call.output) + count(call.reasoning);
        if (!call.model || count(call.input) + count(call.cacheRead) + count(call.cacheWrite) + output === 0) continue;
        const [, model, fast] = /^(gpt-.+?)(-fast)?$/.exec(call.model) ?? [null, call.model, undefined];
        rows.push({
          key: `opencode:${call.id}`,
          ts: call.ts,
          provider: "opencode",
          model: model!,
          session: call.session,
          input: count(call.input),
          cacheRead: count(call.cacheRead),
          cacheWrite: count(call.cacheWrite),
          cacheWrite1h: 0,
          output,
          fast: Boolean(fast),
          viaClaude: call.provider === "claude-agent",
        });
      }
      ledger.save(path, { ...change.now, offset: newest }, rows);
    } finally {
      db.close();
    }
  }
}

/** The fields of one protobuf message: numbers as they are, everything else as bytes. */
function protobuf(bytes: Uint8Array): Map<number, (number | Uint8Array)[]> {
  const fields = new Map<number, (number | Uint8Array)[]>();
  let at = 0;
  const varint = () => {
    let value = 0;
    let scale = 1;
    for (;;) {
      if (at >= bytes.length) throw new Error("Truncated protobuf");
      const byte = bytes[at++]!;
      value += (byte & 127) * scale;
      if (byte < 128) return value;
      scale *= 128;
    }
  };
  while (at < bytes.length) {
    const tag = varint();
    const field = Math.floor(tag / 8);
    let value: number | Uint8Array;
    if (tag % 8 === 0) {
      value = varint();
    } else {
      const length = tag % 8 === 2 ? varint() : tag % 8 === 1 ? 8 : tag % 8 === 5 ? 4 : NaN;
      if (!(at + length <= bytes.length)) throw new Error("Unexpected protobuf");
      value = bytes.subarray(at, at + length);
      at += length;
    }
    const seen = fields.get(field);
    if (seen) seen.push(value);
    else fields.set(field, [value]);
  }
  return fields;
}

const nested = (fields: ReturnType<typeof protobuf>, field: number) => {
  const value = fields.get(field)?.[0];
  return value instanceof Uint8Array ? protobuf(value) : null;
};
const words = (value: number | Uint8Array | undefined) => (value instanceof Uint8Array ? new TextDecoder().decode(value) : "");

/** Antigravity keeps one database per conversation, with a protobuf record for every model call. */
export function readAntigravity(ledger: Ledger, roots = [DEFAULT_PATHS.gemini, join(DEFAULT_PATHS.t3, "providers", "antigravity")]) {
  for (const path of roots.flatMap((root) => files(root, "**/conversations/*.db"))) {
    const change = changed(ledger, path, [`${path}-wal`]);
    if (!change) continue;
    const session = basename(path, ".db");
    const rows: UsageRow[] = [];
    const db = new Database(path, { readonly: true });
    try {
      const stepTime = db.query("SELECT metadata FROM steps WHERE idx = ?");
      let ts = 0;
      for (const { idx, data } of db.query("SELECT idx, data FROM gen_metadata ORDER BY idx").all() as { idx: number; data: Uint8Array }[]) {
        const call = nested(protobuf(data), 1);
        const usage = call && nested(call, 4);
        if (!call || !usage) continue;

        // The call has no time of its own. It produced the step after the last one it was shown.
        const tags = new Map((call.get(20) ?? []).map((tag) => {
          const pair = protobuf(tag as Uint8Array);
          return [words(pair.get(1)?.[0]), words(pair.get(2)?.[0])];
        }));
        const step = stepTime.get(Number(tags.get("last_step_index") ?? NaN) + 1) as { metadata: Uint8Array | null } | null;
        const times = step?.metadata && protobuf(step.metadata);
        const stamp = times && [8, 7, 6, 1].map((field) => nested(times, field)?.get(1)?.[0]).find((s) => typeof s === "number");
        ts = stamp ? stamp * 1000 : ts || change.now.mtime;

        const n = (field: number) => count(usage.get(field)?.[0]);
        rows.push({
          key: `antigravity:11:${words(usage.get(11)?.[0]) || `${session}:${idx}`}`,
          ts: Math.round(ts),
          provider: "antigravity",
          // The effort is part of the name here, but not of the price.
          model: (words(call.get(19)?.[0]) || "unknown").replace(/-(tiered-)?(low|medium|high|max)$/, ""),
          session,
          input: n(2),
          cacheRead: n(5),
          cacheWrite: n(4),
          cacheWrite1h: 0,
          output: n(3),
          fast: false,
        });
      }
    } finally {
      db.close();
    }
    ledger.save(path, change.now, rows);
  }
}

/**
 * T3 Code cached the counts of logs that Claude Code and Codex have deleted since. Logs that still
 * exist are read directly. After the first run this finds nothing new, and T3 Code can be removed.
 */
export function importT3History(ledger: Ledger, root = DEFAULT_PATHS.t3) {
  if (!existsSync(root)) return;
  const newest = readdirSync(root)
    .map((name) => ({ name, version: Number(/^usage-scan-cache-v(\d+)\.json$/.exec(name)?.[1] ?? 0) }))
    .sort((a, b) => b.version - a.version)[0];
  if (!newest?.version) return;
  const path = join(root, newest.name);
  const change = changed(ledger, path);
  if (!change) return;

  const cache = JSON.parse(readFileSync(path, "utf8")) as {
    models: string[];
    sessions: string[];
    files: Record<string, { p: string; r: (number | string | null)[][] }>;
  };
  const rows: UsageRow[] = [];
  for (const [log, { p, r: calls }] of Object.entries(cache.files)) {
    if ((p !== "claude" && p !== "codex") || existsSync(log)) continue;
    calls.forEach((r, i) => {
      rows.push({
        key: text(r[8]) || `t3:${log}:${i}`,
        ts: Number(r[0]),
        provider: p,
        model: cache.models[Number(r[1])] ?? "unknown",
        session: cache.sessions[Number(r[2])] ?? basename(log),
        input: count(r[3]),
        cacheRead: count(r[4]),
        cacheWrite: count(r[5]),
        cacheWrite1h: count(r[13]),
        output: count(r[6]),
        fast: Number(r[10]) === 1,
      });
    });
  }
  ledger.save(path, change.now, rows);
}
