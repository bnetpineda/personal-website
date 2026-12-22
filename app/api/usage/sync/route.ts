import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { env } from "@/lib/env";
import { aiUsageSnapshotSchema, machineUsageSchema } from "@/lib/usage/schema";
import { AI_USAGE_CACHE_TAG, saveMachineUsage, upsertAiUsageSnapshot } from "@/lib/usage/store";

const MAX_BODY_BYTES = 2 * 1024 * 1024; // Daily totals grow by about 1 KB per day of use

function authorized(request: Request): boolean {
  const secret = env.usageSyncSecret() ?? env.cronSecret();
  if (!secret) return false;
  const given = createHash("sha256")
    .update(request.headers.get("authorization") ?? "")
    .digest();
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return Response.json(
      { error: "Payload too large" },
      { status: 413, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return Response.json({ error: "Malformed JSON" }, { status: 400 });
  }

  const invalid = (issues: unknown[]) =>
    Response.json({ error: "Invalid usage payload", issues: issues.slice(0, 5) }, { status: 400 });

  let save: () => Promise<{ updatedAt: Date }>;
  let machineId: string;
  if ((json as { version?: unknown } | null)?.version === 2) {
    const parsed = machineUsageSchema.safeParse(json);
    if (!parsed.success) return invalid(parsed.error.issues);
    ({ machineId } = parsed.data);
    save = () => saveMachineUsage(parsed.data);
  } else {
    // A computer still on the first collector keeps syncing until it is updated.
    const parsed = aiUsageSnapshotSchema.safeParse(json);
    if (!parsed.success) return invalid(parsed.error.issues);
    ({ machineId } = parsed.data);
    save = () => upsertAiUsageSnapshot(parsed.data);
  }

  let updatedAt: Date;
  try {
    ({ updatedAt } = await save());
  } catch {
    return Response.json(
      { error: "Usage storage unavailable" },
      { status: 503, headers: { "Cache-Control": "private, no-store", "Retry-After": "300" } }
    );
  }
  revalidateTag(AI_USAGE_CACHE_TAG, "max");
  revalidatePath("/");

  return Response.json(
    {
      ok: true,
      machineId,
      updatedAt: updatedAt.toISOString(),
    },
    { status: 200, headers: { "Cache-Control": "private, no-store" } }
  );
}
