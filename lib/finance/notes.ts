/*
 * The importer files entries with a note of its own: the AI's reason (lib/finance/imports/ai-service.ts),
 * a taught payee (app/admin/_actions/imports.ts teachPayee; the daily job's own "Sorted automatically",
 * lib/finance/imports/teach-service.ts), a plain "imported" line (lib/finance/imports/service.ts) or one filed by the
 * person from Bank activity (app/admin/_actions/bank-activity.ts). Lists show those as a read-only line in the entry's
 * sheet instead of text, and keep notes the person typed as they are.
 */

export interface FilingNote {
  /** "ai": the model chose the category; "taught": a payee taught once in Teach Jev; "import": filed by a rule or by hand from imports. */
  by: "ai" | "taught" | "import";
  /** The note without its prefix (the AI's reason, "Opencode is Subscriptions."). */
  reason: string;
  /** A payee the daily job taught on its own (AI kept guessing the same way), not the person. */
  auto?: true;
  /** An import the person filed themselves (from Bank activity). */
  manual?: true;
}

const AI = "Categorized by AI: ";
const TAUGHT = "Taught once: ";
const AUTO = "Sorted automatically: ";
/** SQL LIKE patterns for the notes the importer writes, so manual entries can be told from filed ones. */
export const IMPORTER_NOTE_PATTERNS = [
  `${AI}%`,
  `${TAUGHT}%`,
  `${AUTO}%`,
  "Imported transaction; PHP conversion uses %",
  "Imported transaction, filed by you%",
  "Automatically imported; PHP conversion uses %",
  "Categorized manually as %",
];
const IMPORTED = /^(Imported transaction|Automatically imported); PHP conversion uses /;
/** Filed by the person from Bank activity: today's wording, and an older one. */
const FILED_BY_YOU = /^(?:Imported transaction, filed by you\b|Categorized manually as )/;

/** How an entry got its category, when the note is one the app wrote; null for the person's own note (or none). */
export function filingNote(notes: string | null | undefined): FilingNote | null {
  if (!notes) return null;
  if (notes.startsWith(AI)) return { by: "ai", reason: notes.slice(AI.length) };
  if (notes.startsWith(TAUGHT)) return { by: "taught", reason: notes.slice(TAUGHT.length) };
  if (notes.startsWith(AUTO)) return { by: "taught", reason: notes.slice(AUTO.length), auto: true };
  if (FILED_BY_YOU.test(notes)) return { by: "import", reason: notes, manual: true };
  if (IMPORTED.test(notes)) return { by: "import", reason: notes };
  return null;
}
