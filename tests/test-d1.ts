import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/*
 * Disposable local D1 for the opt-in finance database tests.
 *
 * Nothing here can reach a real database: the proxy is created with
 * `persist: false` and `remoteBindings: false` from the minimal local-only
 * config in this folder, schema comes from the generated `d1/*.sql` files
 * (no seed data), and the whole thing lives only for this test process.
 * `lib/db/index.ts` reads `getCloudflareContext().env.FINANCE_DB`, so the
 * context OpenNext's sync getter looks up on `globalThis`
 * (`Symbol.for("__cloudflare-context__")`, see
 * `@opennextjs/cloudflare/dist/api/cloudflare-context.js`) is installed
 * here — only when FINANCE_DB_TESTS=1 and a database test asks for it.
 */

export const financeDbTestsEnabled = process.env.FINANCE_DB_TESTS === "1";
/** Dummy secret for sealing the fake credentials the tests create. Never a real one. */
export const testSessionSecret = "finance-db-tests-only-session-secret-do-not-use-in-production";

/**
 * Point secrets at throwaway values before any test module seals credentials.
 * A developer's real ADMIN_SESSION_SECRET / CREDENTIALS_SECRET must never be
 * used (or needed) by these tests, so both are replaced when tests are opted in.
 */
export function prepareFinanceDbTestEnv(): void {
  if (!financeDbTestsEnabled) return;
  process.env.ADMIN_SESSION_SECRET = testSessionSecret;
  delete process.env.CREDENTIALS_SECRET;
}

/** The slice of a D1 binding this helper uses; the real type comes from the platform proxy. */
export interface TestD1Database {
  prepare: (query: string) => { run: () => Promise<unknown> };
}

interface TestPlatformProxy {
  env: Record<string, unknown> & { FINANCE_DB?: TestD1Database };
  cf: unknown;
  ctx: unknown;
  dispose: () => Promise<void>;
}

interface TestD1State {
  starting?: Promise<TestD1Database>;
  proxy?: TestPlatformProxy;
  installedEnv?: Record<string, unknown>;
  exitHook?: () => void;
}

export interface EnsureTestD1Options {
  /** Defaults to the local-only config next to this file. */
  configPath?: string;
  /** Defaults to `<repo>/d1` (the drizzle-kit D1 migrations, no seed). */
  sqlDir?: string;
}

const STATE = Symbol.for("personal-website.financeDbTestD1");
const CF_CONTEXT = Symbol.for("__cloudflare-context__");

function testD1State(): TestD1State {
  const globals = globalThis as unknown as Record<symbol, TestD1State>;
  return (globals[STATE] ??= {});
}

const repoRoot = () => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaultConfigPath = () => path.join(repoRoot(), "tests", "wrangler.test.jsonc");
const defaultSqlDir = () => path.join(repoRoot(), "d1");

async function applyMigrations(db: TestD1Database, sqlDir: string): Promise<void> {
  let files: string[];
  try {
    files = (await readdir(sqlDir)).filter((file) => file.endsWith(".sql")).sort();
  } catch {
    throw new Error(
      `No generated D1 migrations in ${sqlDir}. Run \`bun run db:generate\` (drizzle-kit, sqlite dialect) so d1/*.sql exists, then re-run the tests.`,
    );
  }
  if (files.length === 0) {
    throw new Error(
      `No *.sql files in ${sqlDir}. Run \`bun run db:generate\` (drizzle-kit, sqlite dialect) so d1/*.sql exists, then re-run the tests.`,
    );
  }
  for (const file of files) {
    const text = await readFile(path.join(sqlDir, file), "utf8");
    // drizzle-kit sqlite migrations separate statements with "--> statement-breakpoint".
    for (const chunk of text.split("--> statement-breakpoint")) {
      const statement = chunk
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n")
        .trim();
      // PRAGMA chunks only toggle foreign keys for offline sqlite-cli runs; D1 enforces them already.
      if (!statement || /^pragma\b/i.test(statement)) continue;
      await db.prepare(statement).run();
    }
  }
}

async function startTestD1(options: EnsureTestD1Options): Promise<TestD1Database> {
  prepareFinanceDbTestEnv();
  // Loaded lazily so plain `bun test` runs (database tests skipped) never pull in Wrangler/Miniflare.
  const { getPlatformProxy } = await import("wrangler");
  const proxy = (await getPlatformProxy({
    configPath: options.configPath ?? defaultConfigPath(),
    // Never load the project's .env* files (and their real secrets) into the test platform.
    envFiles: [],
    persist: false,
    remoteBindings: false,
  })) as unknown as TestPlatformProxy;

  const binding = proxy.env.FINANCE_DB;
  if (!binding || typeof binding.prepare !== "function") {
    await proxy.dispose().catch(() => {});
    throw new Error(
      `Local test platform has no FINANCE_DB D1 binding (got: ${Object.keys(proxy.env).join(", ") || "nothing"}). ` +
        "The tests/wrangler.test.jsonc config must declare a FINANCE_DB d1_databases binding.",
    );
  }

  try {
    await applyMigrations(binding, options.sqlDir ?? defaultSqlDir());
  } catch (error) {
    await proxy.dispose().catch(() => {});
    throw error;
  }

  const state = testD1State();
  state.proxy = proxy;
  state.installedEnv = { ...proxy.env, FINANCE_DB: binding, ADMIN_SESSION_SECRET: testSessionSecret };
  (globalThis as unknown as Record<symbol, unknown>)[CF_CONTEXT] = { env: state.installedEnv, cf: proxy.cf, ctx: proxy.ctx };
  // Fallback release if the runner never calls the afterAll hook registered in test-setup.ts.
  state.exitHook = () => {
    void disposeTestD1().catch(() => {});
  };
  process.once("exit", state.exitHook);
  return binding;
}

/**
 * Create (once per process) the throwaway local D1, apply `d1/*.sql`, and
 * install it as the Cloudflare context `getDb()` reads. Later calls in the
 * same process reuse it, so a `lib/db` that caches its Drizzle client keeps
 * talking to the same disposable database; test rows stay isolated by the
 * scopes each test already uses (`qa:<uuid>` account keys, descriptions…).
 */
export async function ensureTestD1(options: EnsureTestD1Options = {}): Promise<TestD1Database> {
  if (!financeDbTestsEnabled) {
    throw new Error("Refusing to create a test database without FINANCE_DB_TESTS=1. The opt-in keeps plain `bun test` runs away from any database.");
  }
  const state = testD1State();
  state.starting ??= startTestD1(options).catch((error: unknown) => {
    state.starting = undefined;
    throw error;
  });
  return state.starting;
}

/** Release the local platform proxy. Registered from test-setup.ts so it runs once, after the whole run. */
export async function disposeTestD1(): Promise<void> {
  const state = testD1State();
  if (state.starting && !state.proxy) {
    await state.starting.catch(() => {});
  }
  const proxy = state.proxy;
  state.starting = undefined;
  state.proxy = undefined;
  if (state.exitHook) {
    process.removeListener("exit", state.exitHook);
    state.exitHook = undefined;
  }
  const globals = globalThis as unknown as Record<symbol, unknown>;
  const installed = globals[CF_CONTEXT] as { env?: unknown } | undefined;
  if (installed && state.installedEnv && installed.env === state.installedEnv) delete globals[CF_CONTEXT];
  state.installedEnv = undefined;
  await proxy?.dispose();
}
