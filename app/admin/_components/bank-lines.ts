/*
 * Bank activity's rows in words, shared by the page (server) and its phone rows (client). Pure: no data access.
 */

/** An AI pick below this many percent is marked "Check" on Bank activity: the model was close to a coin flip. */
export const CHECK_BELOW = 60;

export interface FilingReason {
  /** The reason without the model's name ("Transfer", "Other, closest Business", "Payment to the account holder"). */
  reason: string | null;
  /** How likely the model said its pick was, 0–100; null when it didn't say. */
  confidence: number | null;
}

const LIKELY = /\s*\((\d{1,3})% likely\)\s*$/;

/**
 * "Jev: Transfer (54% likely)" → { reason: "Transfer", confidence: 54 }. The model's name is an internal detail,
 * and "Already in Transactions: …" (a twin of something already logged) keeps only what it matched.
 */
export function filingReason(aiReason: string | null | undefined, duplicate = false): FilingReason {
  if (!aiReason) return { reason: null, confidence: null };
  let text = duplicate ? aiReason.replace(/^Already in Transactions:\s*/, "") : aiReason;
  text = text.replace(/^Jev:\s*/, "");
  const likely = LIKELY.exec(text);
  const confidence = likely ? Math.min(100, Number(likely[1])) : null;
  if (likely) text = text.slice(0, likely.index);
  text = text.trim();
  return { reason: text || null, confidence };
}

/** Who filed a line, in words: "you", "a rule", "AI"; null while nothing has. */
export function filedBy(categorizedBy: string | null | undefined): "you" | "a rule" | "AI" | null {
  return categorizedBy === "manual" ? "you" : categorizedBy === "rule" ? "a rule" : categorizedBy === "ai" ? "AI" : null;
}

/** A line worth a second look: AI filed it, and said it wasn't sure. */
export function needsCheck(categorizedBy: string | null | undefined, confidence: number | null): boolean {
  return categorizedBy === "ai" && confidence != null && confidence < CHECK_BELOW;
}

/** Lines grouped by day, newest first, keeping the order they came in within a day. */
export function byDay<T extends { occurredOn: string }>(lines: readonly T[]): [string, T[]][] {
  const days = new Map<string, T[]>();
  for (const line of lines) {
    const list = days.get(line.occurredOn);
    if (list) list.push(line);
    else days.set(line.occurredOn, [line]);
  }
  return [...days.entries()];
}
