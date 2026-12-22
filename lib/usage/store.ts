import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { combineUsage } from "./collect";
import { aiUsageSnapshotSchema, machineUsageSchema } from "./schema";
import type { AiUsagePayload, AiUsageSnapshot, MachineUsage } from "./types";

export const AI_USAGE_CACHE_TAG = "ai-usage";
export const DEFAULT_USAGE_MACHINE_ID = "zephyrus-g14";

// Use only the subset of R2 needed here; Worker globals are not part of the Next.js type environment.
declare global {
  interface CloudflareEnv {
    AI_USAGE: {
      get(key: string): Promise<{ json(): Promise<unknown> } | null>;
      put(key: string, value: string): Promise<unknown>;
      list(options: { prefix: string }): Promise<{ objects: { key: string }[] }>;
    };
  }
}

async function bucket() {
  const { env } = await getCloudflareContext({ async: true });
  return env.AI_USAGE;
}

const usagePrefix = "usage/";
const usageKey = (machineId: string) => `${usagePrefix}${machineId}.json`;
// Finished snapshots from the first collector, which only covered one computer.
const keyFor = (machineId: string) => `machines/${machineId}.json`;
const fallbackKey = "latest-other.json";

async function readMachines(storage: CloudflareEnv["AI_USAGE"]): Promise<MachineUsage[]> {
  const { objects } = await storage.list({ prefix: usagePrefix });
  const machines = await Promise.all(objects.map(async ({ key }) => {
    const parsed = machineUsageSchema.safeParse(await (await storage.get(key))?.json());
    // One unreadable machine must not take the others off the page.
    if (!parsed.success) console.error("[ai-usage] skipped an unreadable machine");
    return parsed.success ? parsed.data : null;
  }));
  return machines.filter((machine) => machine !== null);
}

/** A build or a fresh bucket can render the page before the first sync. */
export async function getAiUsageSnapshot(): Promise<AiUsagePayload | null> {
  try {
    const storage = await bucket();
    const [first, ...rest] = await readMachines(storage);
    const g14Updated = [first, ...rest].some((machine) => machine?.machineId === DEFAULT_USAGE_MACHINE_ID);
    // The G14's old snapshot already contains the desktop's history up to November 28. Adding the desktop
    // to it would count those months twice, so it stands alone until the G14 sends the new format.
    const old = g14Updated ? null : await storage.get(keyFor(DEFAULT_USAGE_MACHINE_ID));
    if (first && !old) {
      const snapshot = combineUsage([first, ...rest]);
      return { snapshot, updatedAt: snapshot.generatedAt };
    }

    const object = old ?? (await storage.get(fallbackKey));
    if (!object) return null;
    const { snapshot, updatedAt } = (await object.json()) as AiUsagePayload;
    if (typeof updatedAt !== "string" || !Number.isFinite(Date.parse(updatedAt))) return null;
    return { snapshot: aiUsageSnapshotSchema.parse(snapshot), updatedAt };
  } catch {
    console.error("[ai-usage] snapshot unavailable");
    return null;
  }
}

export async function saveMachineUsage(usage: MachineUsage): Promise<{ updatedAt: Date }> {
  await (await bucket()).put(usageKey(usage.machineId), JSON.stringify(usage));
  return { updatedAt: new Date() };
}

export async function upsertAiUsageSnapshot(snapshot: AiUsageSnapshot): Promise<{ updatedAt: Date }> {
  const storage = await bucket();
  const updatedAt = new Date();
  const payload = JSON.stringify({ snapshot, updatedAt: updatedAt.toISOString() });
  await storage.put(keyFor(snapshot.machineId), payload);
  // Prefer the G14 whenever present, but retain the previous fallback for alternate collectors.
  if (snapshot.machineId !== DEFAULT_USAGE_MACHINE_ID) await storage.put(fallbackKey, payload);
  return { updatedAt };
}
