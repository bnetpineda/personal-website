import { expect, test } from "bun:test";
import { IMPORTER_NOTE_PATTERNS, filingNote } from "./notes";

test("tells the importer's notes from the person's own", () => {
  expect(filingNote("Categorized by AI: Fee posted to Fees & charges")).toEqual({ by: "ai", reason: "Fee posted to Fees & charges" });
  expect(filingNote("Taught once: Opencode is Subscriptions.")).toEqual({ by: "taught", reason: "Opencode is Subscriptions." });
  expect(filingNote("Automatically imported; PHP conversion uses the rate at posting.")?.by).toBe("import");
  expect(filingNote("Imported transaction; PHP conversion uses the exchange rate at posting.")?.by).toBe("import");
  expect(filingNote("Lunch with the team")).toBeNull();
  expect(filingNote(null)).toBeNull();
  expect(filingNote("")).toBeNull();
});

test("an import the person filed from Bank activity is the importer's note too, not theirs to edit", () => {
  expect(filingNote("Imported transaction, filed by you from Bank activity; PHP conversion uses the rate on its date.")).toMatchObject({ by: "import", manual: true });
  expect(filingNote("Categorized manually as Shopping.")).toMatchObject({ by: "import", manual: true });
  expect(IMPORTER_NOTE_PATTERNS).toContain("Imported transaction, filed by you%");
  expect(IMPORTER_NOTE_PATTERNS).toContain("Categorized manually as %");
});

test("a payee the daily job sorted on its own counts as taught, and says so", () => {
  expect(filingNote("Sorted automatically: Acme Store is Shopping.")).toEqual({ by: "taught", reason: "Acme Store is Shopping.", auto: true });
  // The database tells filed entries from manual ones by the same prefixes.
  expect(IMPORTER_NOTE_PATTERNS).toContain("Sorted automatically: %");
});
