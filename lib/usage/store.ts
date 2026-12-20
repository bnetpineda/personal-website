import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { aiUsageSnapshotSchema } from "./schema";
import type { AiUsagePayload, AiUsageSnapshot } from "./types";

export const AI_USAGE_CACHE_TAG = "ai-usage";
export const DEFAULT_USAGE_MACHINE_ID = "zephyrus-g14";

// Use only the subset of R2 needed here; Worker globals are not part of the Next.js type environment.
declare global {
  interface CloudflareEnv {
    AI_USAGE: {
      get(key: string): Promise<{ json(): Promise<unknown> } | null>;
      put(key: string, value: string): Promise<unknown>;
    };
  }
}

async function bucket() {
  const { env } = await getCloudflareContext({ async: true });
  return env.AI_USAGE;
}

const keyFor = (machineId: string) => `machines/${machineId}.json`;
const fallbackKey = "latest-other.json";

/** A build or a fresh bucket can render the page before the first sync. */
export async function getAiUsageSnapshot(machineId = DEFAULT_USAGE_MACHINE_ID): Promise<AiUsagePayload | null> {
  try {
    const storage = await bucket();
    const object = (await storage.get(keyFor(machineId))) ?? (await storage.get(fallbackKey));
    if (!object) return null;
    const { snapshot, updatedAt } = (await object.json()) as AiUsagePayload;
    if (typeof updatedAt !== "string" || !Number.isFinite(Date.parse(updatedAt))) return null;
    return { snapshot: aiUsageSnapshotSchema.parse(snapshot), updatedAt };
  } catch {
    console.error("[ai-usage] snapshot unavailable");
    return null;
  }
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
