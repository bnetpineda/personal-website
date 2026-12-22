import { afterEach, expect, jest, spyOn, test } from "bun:test";
import * as cloudflare from "@opennextjs/cloudflare";
import { bucketUsage, buildUsageSnapshot } from "./collect";
import { getAiUsageSnapshot, saveMachineUsage, upsertAiUsageSnapshot } from "./store";

afterEach(() => jest.restoreAllMocks());

function storage() {
  const objects = new Map<string, string>();
  const bucket: CloudflareEnv["AI_USAGE"] = {
    async put(key, value) {
      objects.set(key, value);
    },
    async get(key) {
      const data = objects.get(key);
      return data === undefined ? null : { json: async () => JSON.parse(data) };
    },
    async list({ prefix }) {
      return { objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) };
    },
  };
  spyOn(cloudflare, "getCloudflareContext").mockReturnValue({
    env: { AI_USAGE: bucket },
  } as ReturnType<typeof cloudflare.getCloudflareContext>);
  return bucket;
}

const snapshot = buildUsageSnapshot({
  records: [], rates: {}, machineId: "zephyrus-g14", machineLabel: "G14", timezone: "Asia/Manila",
});

test("a fresh bucket accepts a fallback, then serves the G14 even after another machine syncs", async () => {
  storage();
  expect(await getAiUsageSnapshot()).toBeNull();
  const other = { ...snapshot, machineId: "second" };
  await upsertAiUsageSnapshot(other);
  expect((await getAiUsageSnapshot())?.snapshot).toEqual(other);
  const { updatedAt } = await upsertAiUsageSnapshot(snapshot);
  await upsertAiUsageSnapshot(other);
  expect(await getAiUsageSnapshot()).toEqual({ snapshot, updatedAt: updatedAt.toISOString() });
});

const machine = (machineId: string, input: number) => bucketUsage({
  records: [{
    timestampMs: Date.now(), provider: "opencode", model: "m", sessionId: "s", uncachedInput: input,
    cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0, output: 0, speed: "standard",
  }],
  rates: {}, machineId, machineLabel: machineId, timezone: "Asia/Manila",
});
const allTokens = async () => (await getAiUsageSnapshot())?.snapshot.windows.all.totals.processedTokens;

test("computers are added together, and a new sync replaces that computer's last one", async () => {
  storage();
  await saveMachineUsage(machine("desktop", 5));
  expect(await allTokens()).toBe(5);
  await saveMachineUsage(machine("zephyrus-g14", 100));
  await saveMachineUsage(machine("desktop", 7));
  expect(await allTokens()).toBe(107);
});

test("the G14's old snapshot, which includes the desktop's history, is never added to the desktop", async () => {
  storage();
  await upsertAiUsageSnapshot(snapshot);
  await saveMachineUsage(machine("desktop", 5));
  expect((await getAiUsageSnapshot())?.snapshot).toEqual(snapshot);
  await saveMachineUsage(machine("zephyrus-g14", 100));
  expect(await allTokens()).toBe(105);
});

test("one unreadable computer does not hide the others", async () => {
  const bucket = storage();
  await saveMachineUsage(machine("desktop", 5));
  await bucket.put("usage/broken.json", "{}");
  const log = spyOn(console, "error").mockImplementation(() => {});
  expect(await allTokens()).toBe(5);
  expect(log).toHaveBeenCalledTimes(1);
});

test("a failed write is not acknowledged and leaves the previous object readable", async () => {
  const bucket = storage();
  await upsertAiUsageSnapshot(snapshot);
  bucket.put = async () => { throw new Error("offline"); };
  await expect(upsertAiUsageSnapshot({ ...snapshot, machineLabel: "new" })).rejects.toThrow("offline");
  expect((await getAiUsageSnapshot())?.snapshot).toEqual(snapshot);
});
