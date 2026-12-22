import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ledger, mergeOpenCode, type UsageRow } from "./ledger";
import { importT3History, readAntigravity, readClaude, readCodex, readOpenCode } from "./sources";

let dir: string;
let ledger: Ledger;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "usage-"));
  ledger = new Ledger(":memory:");
});
afterEach(() => {
  ledger.close();
  rmSync(dir, { recursive: true, force: true });
});

const lines = (...items: unknown[]) => items.map((item) => JSON.stringify(item) + "\n").join("");
const at = (time: string) => `2026-12-22T${time}.000Z`;

const reply = (id: string, output: number, time = "10:00:00") => ({
  type: "assistant", timestamp: at(time), requestId: `req_${id}`, sessionId: "s1",
  message: {
    id: `msg_${id}`, model: "claude-opus-5-6", content: "private text",
    usage: {
      input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 300, output_tokens: output,
      cache_creation: { ephemeral_1h_input_tokens: 300 },
    },
  },
});

describe("Claude Code logs", () => {
  test("a streamed reply counts once at its final size, and only new lines are read next time", async () => {
    const log = join(dir, "project", "a.jsonl");
    mkdirSync(join(dir, "project"));
    writeFileSync(log, lines({ type: "user" }, reply("1", 5), reply("1", 80), reply("1", 80)));
    await readClaude(ledger, dir);
    expect(ledger.rows()).toEqual([{
      key: "msg_1:req_1", ts: Date.parse(at("10:00:00")), provider: "claude", model: "claude-opus-5-6", session: "s1",
      input: 2, cacheRead: 1000, cacheWrite: 300, cacheWrite1h: 300, output: 80, fast: false, viaClaude: false,
    }]);

    const [half, rest] = [lines(reply("2", 7)).slice(0, 60), lines(reply("2", 7)).slice(60)];
    appendFileSync(log, half);
    await readClaude(ledger, dir);
    expect(ledger.rows()).toHaveLength(1);
    appendFileSync(log, rest);
    await readClaude(ledger, dir);
    expect(ledger.rows().map((r) => r.output)).toEqual([80, 7]);
  });

  test("usage stays after Claude Code deletes the log", async () => {
    writeFileSync(join(dir, "a.jsonl"), lines(reply("1", 5)));
    await readClaude(ledger, dir);
    rmSync(join(dir, "a.jsonl"));
    await readClaude(ledger, dir);
    expect(ledger.rows()).toHaveLength(1);
  });
});

describe("Codex logs", () => {
  const call = (id: string, turn: string) => ({
    type: "token_usage_record", timestamp: at("11:00:00"),
    payload: {
      thread_id: "t", session_id: "s", turn_id: turn, response_id: id,
      usage: { input_tokens: 1000, cached_input_tokens: 900, cache_write_input_tokens: 0, output_tokens: 50, reasoning_output_tokens: 20 },
    },
  });
  const settings = (model: string, tier: string) => ({
    type: "event_msg", timestamp: at("11:00:00"),
    payload: { type: "thread_settings_applied", thread_settings: { model, service_tier: tier } },
  });
  const turn = (id: string, model: string) => ({ type: "turn_context", timestamp: at("11:00:00"), payload: { turn_id: id, model } });
  const session = lines(
    settings("gpt-6.1-sol", "priority"), turn("one", "gpt-6.1-sol"), call("r1", "one"),
    // The model is switched while the first turn is still finishing.
    settings("gpt-6-luna", "default"), call("r2", "one"), turn("two", "gpt-6-luna"), call("r3", "two")
  );

  test("each call gets its own turn's model, and compressing the log later does not count it again", async () => {
    mkdirSync(join(dir, "sessions"));
    writeFileSync(join(dir, "sessions", "a.jsonl"), session);
    await readCodex(ledger, dir);
    rmSync(join(dir, "sessions"), { recursive: true });
    mkdirSync(join(dir, "archived_sessions"));
    writeFileSync(join(dir, "archived_sessions", "a.jsonl.zst"), Bun.zstdCompressSync(Buffer.from(session)));
    await readCodex(ledger, dir);

    const rows = ledger.rows();
    expect(rows.map((r) => [r.model, r.fast])).toEqual([["gpt-6.1-sol", true], ["gpt-6.1-sol", false], ["gpt-6-luna", false]]);
    expect(rows[0]).toMatchObject({ input: 100, cacheRead: 900, output: 50, provider: "codex", session: "s" });
  });
});

describe("OpenCode", () => {
  const tokens = (input: number, output: number, reasoning: number) => ({ input, output, reasoning, cache: { read: 1000, write: 300 } });

  test("reads sessions from both OpenCode versions, and picks up a call once it has finished", () => {
    const path = join(dir, "opencode.db");
    const db = new Database(path);
    db.exec(`CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT, type TEXT, time_created INTEGER, data TEXT);
      CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, data TEXT);`);
    const now = Date.parse(at("12:00:00"));
    const add = db.query("INSERT INTO session_message VALUES (?, 's2', ?, ?, ?)");
    add.run("m1", "assistant", now, JSON.stringify({ model: { id: "gpt-6.1-sol-fast", providerID: "openai" }, tokens: tokens(10, 5, 7) }));
    add.run("m2", "user", now, JSON.stringify({ text: "private text" }));
    add.run("m3", "assistant", now + 1, JSON.stringify({ model: { id: "opus", providerID: "claude-agent" } }));
    db.query("INSERT INTO message VALUES ('old', 's1', ?, ?)").run(
      now - 9e9, JSON.stringify({ role: "assistant", modelID: "deepseek-v4.1-flash", providerID: "opencode-go", tokens: tokens(1, 1, 0) })
    );
    readOpenCode(ledger, dir);
    expect(ledger.rows().map((r) => [r.key, r.model, r.fast, r.output])).toEqual([
      ["opencode:old", "deepseek-v4.1-flash", false, 1],
      ["opencode:m1", "gpt-6.1-sol", true, 12],
    ]);

    db.query("UPDATE session_message SET data = ? WHERE id = 'm3'").run(
      JSON.stringify({ model: { id: "opus", providerID: "claude-agent" }, tokens: tokens(2, 40, 40), padding: "x".repeat(9000) })
    );
    db.close();
    readOpenCode(ledger, dir);
    expect(ledger.rows().at(-1)).toMatchObject({ key: "opencode:m3", model: "opus", viaClaude: true, output: 80 });
  });

  const row = (over: Partial<UsageRow>): UsageRow => ({
    key: "k", ts: 0, provider: "claude", model: "claude-opus-5-6", session: "c", input: 2, cacheRead: 1000, cacheWrite: 300,
    cacheWrite1h: 300, output: 80, fast: false, viaClaude: false, ...over,
  });
  const viaClaude = (over: Partial<UsageRow>) =>
    row({ provider: "opencode", model: "opus", session: "o", cacheWrite1h: 0, viaClaude: true, ...over });

  test("a call logged by both OpenCode and Claude Code counts once, under OpenCode", () => {
    const merged = mergeOpenCode([
      row({ key: "msg_1:req_1" }),
      row({ key: "msg_2:req_2", output: 9 }),
      viaClaude({ key: "opencode:1", ts: 5000 }),
      // The summary of a long session adds up calls that Claude Code logged one by one.
      viaClaude({ key: "opencode:compaction", ts: 6000, input: 4, cacheRead: 5000 }),
    ]);
    expect(merged.map((r) => [r.key, r.provider, r.model, r.session])).toEqual([
      ["msg_1:req_1", "opencode", "claude-opus-5-6", "o"],
      ["msg_2:req_2", "claude", "claude-opus-5-6", "c"],
    ]);
  });

  test("OpenCode's copy counts when Claude Code's log is gone, with the model in use at the time", () => {
    const month = 30 * 86_400_000;
    const merged = mergeOpenCode([
      row({ key: "a", model: "claude-opus-5-5", output: 1 }),
      row({ key: "b", ts: 2 * month, output: 2 }),
      viaClaude({ key: "opencode:1", ts: month / 2 }),
    ]);
    expect(merged.at(-1)).toMatchObject({ key: "opencode:1", provider: "opencode", model: "claude-opus-5-5", cacheWrite1h: 300, output: 80 });
  });
});

/** A protobuf message from [field, value] pairs. */
function protobuf(...fields: [number, number | string | Uint8Array][]): Uint8Array {
  const varint = (n: number) => {
    const out: number[] = [];
    for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) + 128);
    return [...out, n];
  };
  return Uint8Array.from(fields.flatMap(([field, value]) => {
    if (typeof value === "number") return [...varint(field * 8), ...varint(value)];
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
    return [...varint(field * 8 + 2), ...varint(bytes.length), ...bytes];
  }));
}

test("Antigravity calls take their time from the step they produced", () => {
  mkdirSync(join(dir, "conversations"));
  const db = new Database(join(dir, "conversations", "chat.db"));
  db.exec("CREATE TABLE gen_metadata (idx INTEGER, data BLOB); CREATE TABLE steps (idx INTEGER, metadata BLOB);");
  const seconds = Date.parse(at("13:00:00")) / 1000;
  db.query("INSERT INTO steps VALUES (3, ?)").run(protobuf([8, protobuf([1, seconds])]));
  db.query("INSERT INTO gen_metadata VALUES (0, ?)").run(protobuf([1, protobuf(
    [4, protobuf([2, 15595], [3, 1076], [5, 400], [11, "call-id"])],
    [19, "gemini-4-hydrogen-tiered-high"],
    [20, protobuf([1, "last_step_index"], [2, "2"])],
  )]));
  db.close();
  readAntigravity(ledger, [dir]);
  expect(ledger.rows()).toEqual([{
    key: "antigravity:11:call-id", ts: seconds * 1000, provider: "antigravity", model: "gemini-4-hydrogen", session: "chat",
    input: 15595, cacheRead: 400, cacheWrite: 0, cacheWrite1h: 0, output: 1076, fast: false, viaClaude: false,
  }]);
});

test("T3 Code's cache only fills in logs that no longer exist", () => {
  const kept = join(dir, "kept.jsonl");
  writeFileSync(kept, "");
  const call = (key: string) => [Date.parse(at("09:00:00")), 0, 0, 2, 1000, 300, 80, 0, key, null, 0, null, null, 300];
  writeFileSync(join(dir, "usage-scan-cache-v18.json"), JSON.stringify({
    models: ["claude-opus-5-5"], sessions: ["s"],
    files: { [kept]: { p: "claude", r: [call("still-on-disk")] }, [join(dir, "gone.jsonl")]: { p: "claude", r: [call("deleted")] } },
  }));
  importT3History(ledger, dir);
  expect(ledger.rows()).toHaveLength(1);
  expect(ledger.rows()[0]).toMatchObject({ key: "deleted", model: "claude-opus-5-5", output: 80, cacheWrite1h: 300 });
});

test("a computer with none of the tools has no usage", async () => {
  const nowhere = join(dir, "missing");
  await readClaude(ledger, nowhere);
  await readCodex(ledger, nowhere);
  readOpenCode(ledger, nowhere);
  readAntigravity(ledger, [nowhere]);
  importT3History(ledger, nowhere);
  expect(ledger.rows()).toEqual([]);
});
