import { defineConfig } from "drizzle-kit";

/*
 * D1 (SQLite) migrations live in ./d1 and are generated offline — no credentials here:
 *   bunx drizzle-kit generate
 * Applying them is done with wrangler at deploy time (see `d1/`), not `drizzle-kit migrate`.
 */
export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./d1",
  dialect: "sqlite",
});
