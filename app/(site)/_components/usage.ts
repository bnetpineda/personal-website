import "server-only";
import { aiUsageSnapshotSchema } from "@/lib/usage/schema";
import { getAiUsageSnapshot } from "@/lib/usage/store";
import { formatUsd, type AiUsageSnapshot } from "@/lib/usage/types";

const tokens = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
// The first period is rendered on Home before the TV controls hydrate.
const periods = [
  ["all", "All time", "All through"],
  ["7d", "Last 7 days", "7 days to"],
  ["30d", "Last 30 days", "30 days to"],
] as const;

function modelName(id: string) {
  return id
    .replace(/^claude-([a-z]+)-(\d{1,2})-(\d{1,2})(?=-|$)/i, "claude-$1-$2.$3")
    .replace(/[-_]+/g, " ")
    .replace(/\b[a-z]/g, (initial) => initial.toUpperCase())
    .replace(/^Gpt (?=\d)/, "GPT-");
}

// Keep daily history, machine identifiers and session details off the client.
export function summarizeUsage(snapshot: AiUsageSnapshot, now = Date.now()) {
  const generated = new Date(snapshot.generatedAt);
  const stale = now - generated.getTime() > 86_400_000;
  const date = generated.toLocaleDateString("en-US", {
    month: "short", day: "numeric", timeZone: snapshot.timezone,
  });
  return periods.map(([key, label, datedLabel]) => {
    const { totals, totalCost, models } = snapshot.windows[key];
    return {
      period: stale ? `${datedLabel} ${date}` : label,
      tokens: tokens.format(totals.processedTokens),
      exactTokens: totals.processedTokens.toLocaleString("en-US"),
      cost: formatUsd(totalCost),
      models: models.map(({ model, provider, tokens: count, cost }) => ({
        model,
        name: modelName(model),
        provider,
        tokens: tokens.format(count),
        exactTokens: count.toLocaleString("en-US"),
        cost: formatUsd(cost),
      })),
    };
  });
}

export type UsageSummary = ReturnType<typeof summarizeUsage>;
export type ModelUsage = UsageSummary[number]["models"][number];

async function readSnapshot() {
  // A read-only preview can use the public feed without a production database connection.
  const feed = process.env.PORTFOLIO_USAGE_URL;
  if (!feed) return (await getAiUsageSnapshot())?.snapshot;
  const response = await fetch(feed, { next: { revalidate: 300 }, signal: AbortSignal.timeout(4000) });
  return response.ok ? (await response.json())?.snapshot : null;
}

export async function getPortfolioUsage() {
  try {
    const parsed = aiUsageSnapshotSchema.safeParse(await readSnapshot());
    return parsed.success ? summarizeUsage(parsed.data) : null;
  } catch {
    return null;
  }
}
