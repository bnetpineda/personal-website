import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { UsageProviderId } from "../../lib/usage/types";

/** One model call. Holds counts and ids only, never prompts, paths or replies. */
export interface UsageRow {
  /** The provider's own id for the call, so reading the same log twice counts it once. */
  key: string;
  ts: number;
  provider: UsageProviderId;
  model: string;
  session: string;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  cacheWrite1h: number;
  output: number;
  fast: boolean;
  /** Set when OpenCode ran the call through Claude Code, which writes its own log of the same call. */
  viaClaude?: boolean;
}

export interface SourceState {
  size: number;
  mtime: number;
  /** Bytes already read, for logs that only grow. */
  offset: number;
  /** What a reader has to remember between lines, such as the current model. */
  memo: Record<string, unknown>;
}

/**
 * The permanent record of usage on this computer. Claude Code deletes transcripts after a while, so
 * the logs alone would make the all-time figures shrink.
 */
export class Ledger {
  private db: Database;

  constructor(dir: string) {
    if (dir !== ":memory:") mkdirSync(dir, { recursive: true });
    this.db = new Database(dir === ":memory:" ? dir : join(dir, "ledger.sqlite"));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 10000;
      CREATE TABLE IF NOT EXISTS usage (
        key TEXT PRIMARY KEY, ts INTEGER NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, session TEXT NOT NULL,
        input INTEGER NOT NULL, cache_read INTEGER NOT NULL, cache_write INTEGER NOT NULL, cache_write_1h INTEGER NOT NULL,
        output INTEGER NOT NULL, fast INTEGER NOT NULL, via_claude INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS source (
        path TEXT PRIMARY KEY, size INTEGER NOT NULL, mtime REAL NOT NULL, offset INTEGER NOT NULL, memo TEXT NOT NULL
      ) WITHOUT ROWID;
    `);
  }

  state(path: string): SourceState | null {
    const row = this.db.query("SELECT size, mtime, offset, memo FROM source WHERE path = ?").get(path) as
      | (Omit<SourceState, "memo"> & { memo: string })
      | null;
    return row && { ...row, memo: JSON.parse(row.memo) };
  }

  /** Saves the rows and how far the source was read together, so a crash repeats work instead of losing it. */
  save(path: string, state: SourceState, rows: readonly UsageRow[]) {
    // A reply is logged several times while it streams, and a resumed session copies earlier calls. The
    // longest version of a call is the finished one; it stays with the session that made it first.
    const insert = this.db.query(`
      INSERT INTO usage VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET
        input = excluded.input, cache_read = excluded.cache_read, cache_write = excluded.cache_write,
        cache_write_1h = excluded.cache_write_1h, output = excluded.output
      WHERE excluded.output > output`);
    this.db.transaction(() => {
      for (const r of rows) {
        insert.run(
          r.key, r.ts, r.provider, r.model, r.session, r.input, r.cacheRead, r.cacheWrite, r.cacheWrite1h, r.output,
          Number(r.fast), Number(r.viaClaude ?? false)
        );
      }
      this.db
        .query("INSERT OR REPLACE INTO source VALUES (?, ?, ?, ?, ?)")
        .run(path, state.size, state.mtime, state.offset, JSON.stringify(state.memo));
    })();
  }

  rows(): UsageRow[] {
    const rows = this.db
      .query(`SELECT key, ts, provider, model, session, input, cache_read AS cacheRead, cache_write AS cacheWrite,
        cache_write_1h AS cacheWrite1h, output, fast, via_claude AS viaClaude FROM usage
        WHERE input + cache_read + cache_write + output > 0 ORDER BY ts, key`)
      .all() as (Omit<UsageRow, "fast" | "viaClaude"> & { fast: number; viaClaude: number })[];
    return rows.map((r) => ({ ...r, fast: r.fast === 1, viaClaude: r.viaClaude === 1 }));
  }

  close() {
    this.db.close();
  }
}

const HOUR = 3_600_000;

/**
 * OpenCode can run Claude through Claude Code, and then both of them log the call with the same token
 * counts. Keep Claude Code's copy, which names the exact model and the kind of cache write, and file it
 * under OpenCode.
 *
 * An OpenCode row without a twin is one of two things. If Claude Code logged other calls of that session
 * around then, the row is a compaction, which sums calls that are already counted, or a call Claude Code is
 * about to log: drop it. Otherwise Claude Code's log is gone and OpenCode has the only copy. It says just
 * "opus", so it takes the full name from the nearest logged call of that family.
 */
export function mergeOpenCode(rows: readonly UsageRow[]): UsageRow[] {
  const signature = (r: UsageRow) => [r.input, r.cacheRead, r.cacheWrite, r.output].join("|");
  const logged = rows.filter((r) => r.provider === "claude").map((r) => ({ ...r }));
  const bySignature = new Map<string, UsageRow[]>();
  for (const r of logged) {
    const same = bySignature.get(signature(r));
    if (same) same.push(r);
    else bySignature.set(signature(r), [r]);
  }

  const names = new Map<string, string>();
  const exactModel = (row: UsageRow) => {
    if (row.model.startsWith("claude-")) return row.model;
    const key = `${row.model}|${Math.floor(row.ts / HOUR)}`;
    let name = names.get(key);
    if (!name) {
      let gap = Infinity;
      name = row.model;
      for (const r of logged) {
        if (Math.abs(r.ts - row.ts) >= gap || !r.model.startsWith(`claude-${row.model}-`)) continue;
        gap = Math.abs(r.ts - row.ts);
        name = r.model;
      }
      names.set(key, name);
    }
    return name;
  };

  const rest: UsageRow[] = [];
  const alone: UsageRow[] = [];
  const paired = new Map<string, number[]>();
  for (const row of rows) {
    if (row.provider === "claude") continue;
    if (!row.viaClaude) {
      rest.push(row);
      continue;
    }
    const twins = bySignature.get(signature(row));
    const at = twins?.findIndex((r) => r.provider === "claude" && Math.abs(r.ts - row.ts) < HOUR) ?? -1;
    if (at >= 0) {
      twins![at]!.provider = "opencode";
      twins![at]!.session = row.session;
      const times = paired.get(row.session);
      if (times) times.push(row.ts);
      else paired.set(row.session, [row.ts]);
    } else {
      alone.push(row);
    }
  }
  for (const row of alone) {
    if (paired.get(row.session)?.some((ts) => Math.abs(ts - row.ts) < HOUR)) continue;
    // Claude Code asks for the one-hour cache on a subscription.
    rest.push({ ...row, model: exactModel(row), cacheWrite1h: row.cacheWrite });
  }
  return [...logged, ...rest];
}
