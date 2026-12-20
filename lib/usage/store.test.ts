import { afterEach, expect, jest, spyOn, test } from "bun:test";
import * as cloudflare from "@opennextjs/cloudflare";
import { buildUsageSnapshot } from "./collect";
import { getAiUsageSnapshot, upsertAiUsageSnapshot } from "./store";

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

test("a failed write is not acknowledged and leaves the previous object readable", async () => {
  const bucket = storage();
  await upsertAiUsageSnapshot(snapshot);
  bucket.put = async () => { throw new Error("offline"); };
  await expect(upsertAiUsageSnapshot({ ...snapshot, machineLabel: "new" })).rejects.toThrow("offline");
  expect((await getAiUsageSnapshot())?.snapshot).toEqual(snapshot);
});
