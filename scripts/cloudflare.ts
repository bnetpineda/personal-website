import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/*
 * Cloudflare build / preview / deploy for this site.
 *
 *   build    an OpenNext build for the live site, then remove every secret from the output.
 *   preview  an OpenNext build against .env.local, then run the Worker locally on port 8791.
 *   deploy   a live build, then upload the page cache and deploy the Worker (or --dry-run).
 *
 * Values are never printed.
 */

type CacheType = "fetch" | "cache";

interface CacheEntry {
  file: string;
  key: string;
  buildId: string;
  cacheType: CacheType;
}

interface Needle {
  value: string;
  key: string;
}

const WRANGLER = path.join(process.cwd(), "node_modules", "wrangler", "bin", "wrangler.js");
const OPENNEXT_CLI = path.join(
  process.cwd(),
  "node_modules",
  "@opennextjs",
  "cloudflare",
  "dist",
  "cli",
  "index.js",
);
const OPEN_NEXT_DIR = path.join(process.cwd(), ".open-next");
const CACHE_DIR = path.join(OPEN_NEXT_DIR, "cache");

export const EMPTY_ENV =
  "export const production = {};\nexport const development = {};\nexport const test = {};\n";

const D1_TABLE =
  "CREATE TABLE IF NOT EXISTS revalidations (tag TEXT NOT NULL, revalidatedAt INTEGER NOT NULL, stale INTEGER, expire INTEGER default NULL, UNIQUE(tag) ON CONFLICT REPLACE);";

const REQUIRED_LIVE_KEYS = [
  "ADMIN_PASSWORD_HASH",
  "ADMIN_SESSION_SECRET",
  "CRON_SECRET",
];

const NON_SECRET_KEYS = new Set(["AI_CATEGORIZE_MODEL", "NEXTJS_ENV"]);

// The move and deployment are operator tasks. None of their credentials belong to the site.
function operatorOnly(key: string): boolean {
  return /^(?:(?:PROD_)?DATABASE_URL(?:_UNPOOLED)?|FINANCE_PG_DSN|CLOUDFLARE_(?:D1_)?API_TOKEN)$/.test(key);
}

function isNonSecretKey(key: string): boolean {
  return NON_SECRET_KEYS.has(key) || key.startsWith("NEXT_PUBLIC_");
}

/**
 * Parse a dotenv-style file. Supports comments, blank lines, single- or double-quoted
 * values, `=` inside a value, and CRLF or LF line endings.
 */
export function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

/** Read a dotenv file, returning an empty object when the file is absent. */
export function readEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  return parseEnv(fs.readFileSync(filePath, "utf8"));
}

/** Anything shorter would also match unrelated code, and a build would fail for no reason. */
const MIN_NEEDLE_LENGTH = 8;

/**
 * Collect the values to scan for. Every secret value of at least 8 characters becomes a
 * needle under its key name. A value that parses as a URL with a password also contributes
 * that password (as written and URL-decoded) and its hostname, so a database address is
 * found even when the full URL was split or re-encoded. Non-secret keys are skipped.
 */
export function collectNeedles(entries: Array<[string, string]>): Needle[] {
  const needles: Needle[] = [];
  const seen = new Set<string>();
  const add = (value: string, key: string) => {
    if (value.length >= MIN_NEEDLE_LENGTH && !seen.has(value)) {
      seen.add(value);
      needles.push({ value, key });
    }
  };
  for (const [key, value] of entries) {
    if (isNonSecretKey(key)) continue;
    add(value, key);
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      continue;
    }
    if (!url.password) continue;
    // `localhost` and IP addresses appear in unrelated code, so a hostname needs a dot and a letter.
    if (url.hostname.includes(".") && /[a-z]/i.test(url.hostname)) add(url.hostname, key);
    add(url.password, key);
    try {
      add(decodeURIComponent(url.password), key);
    } catch {
      // A malformed escape still leaves the raw password above as a needle.
    }
  }
  return needles;
}

/**
 * Secret keys whose value is set but too short to be a needle. The scan cannot look for these in
 * the build output, so the caller reports them instead of letting them pass as clean.
 */
export function unscannableKeys(entries: Array<[string, string]>): string[] {
  const keys = new Set<string>();
  for (const [key, value] of entries) {
    if (!isNonSecretKey(key) && value !== "" && value.length < MIN_NEEDLE_LENGTH) keys.add(key);
  }
  return [...keys];
}

/**
 * Required live secrets that are set but too short. One that short is easy to guess and cannot be
 * looked for in the build output, so a live build stops on it. A missing one is reported elsewhere.
 */
export function weakLiveKeys(live: Record<string, string>): string[] {
  return REQUIRED_LIVE_KEYS.filter((key) => {
    const value = live[key];
    return value !== undefined && value !== "" && value.length < MIN_NEEDLE_LENGTH;
  });
}

/** Every value from the live file and .env.local, plus deployment credentials. */
function secretEntries(live: Record<string, string>): Array<[string, string]> {
  const local = readEnvFile(path.join(process.cwd(), ".env.local"));
  const entries: Array<[string, string]> = [
    ...Object.entries(local),
    ...Object.entries(live),
  ];
  for (const [key, value] of Object.entries(process.env)) {
    if (value && operatorOnly(key)) entries.push([key, value]);
  }
  return entries;
}

/** Overwrite the compiled env with an empty stub. Fails if the file is missing. */
export function scrubEnv(openNextDir: string): void {
  const envFile = path.join(openNextDir, "cloudflare", "next-env.mjs");
  if (!fs.existsSync(envFile)) {
    throw new Error(
      "Expected .open-next/cloudflare/next-env.mjs but it is missing; the adapter may have changed where it writes env values.",
    );
  }
  fs.writeFileSync(envFile, EMPTY_ENV);
}

/**
 * Search every file under a directory for the given needles, whatever its size: the server
 * bundle is the largest file and the one most likely to hold a value. Returns the first hit
 * as the file path (relative to the directory, forward slashes) and the key name that
 * matched, or null when nothing is found. A file that cannot be read throws, so an unread
 * file never passes as clean.
 */
export function scanForSecrets(
  rootDir: string,
  needles: Needle[],
): { file: string; key: string } | null {
  if (needles.length === 0) return null;
  const walk = (dir: string): { file: string; key: string } | null => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const hit = walk(fullPath);
        if (hit) return hit;
        continue;
      }
      // A link is read when it points at a file. A link to a folder is not followed: it could loop,
      // and what it points at is either inside this tree and read there, or not part of the build output.
      if (!entry.isFile() && !fs.statSync(fullPath, { throwIfNoEntry: false })?.isFile()) continue;
      const content = fs.readFileSync(fullPath);
      for (const { value, key } of needles) {
        if (content.includes(value)) {
          return { file: path.relative(rootDir, fullPath).split("\\").join("/"), key };
        }
      }
    }
    return null;
  };
  return walk(rootDir);
}

/**
 * The R2 object name the adapter reads for a cache entry: the build id, a hash of the entry's
 * key, then its kind. Same as `computeCacheKey` in @opennextjs/cloudflare.
 */
export function computeR2Key(key: string, buildId: string, cacheType: CacheType): string {
  const hash = createHash("sha256").update(key).digest("hex");
  return `incremental-cache/${buildId}/${hash}.${cacheType}`.replace(/\/+/g, "/");
}

/**
 * Walk the OpenNext cache directory and list its entries. A file under `__fetch/<buildId>/`
 * is a fetch entry; any other `<buildId>/<rest>.cache` file is a page/data entry.
 */
export function cacheEntries(cacheDir: string): CacheEntry[] {
  if (!fs.existsSync(cacheDir)) return [];
  const entries: CacheEntry[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      const relativePath = path.relative(cacheDir, fullPath).split("\\").join("/");
      if (relativePath.startsWith("__fetch")) {
        const [__fetch, buildId, ...keyParts] = relativePath.split("/");
        if (__fetch !== "__fetch" || buildId === undefined || keyParts.length === 0) {
          throw new Error(`Invalid path for a cache asset file: ${relativePath}`);
        }
        entries.push({ file: fullPath, key: `/${keyParts.join("/")}`, buildId, cacheType: "fetch" });
      } else {
        if (!relativePath.endsWith(".cache")) {
          throw new Error(`Invalid path for a cache asset file: ${relativePath}`);
        }
        const [buildId, ...keyParts] = relativePath.slice(0, -".cache".length).split("/");
        if (buildId === undefined || keyParts.length === 0) {
          throw new Error(`Invalid path for a cache asset file: ${relativePath}`);
        }
        entries.push({ file: fullPath, key: `/${keyParts.join("/")}`, buildId, cacheType: "cache" });
      }
    }
  };
  walk(cacheDir);
  return entries;
}

/** Serialize the live values as one JSON object, leaving empty values out. */
export function buildSecretsJson(live: Record<string, string>): string {
  const entries = Object.entries(live).filter(([key, value]) => value !== "" && !operatorOnly(key));
  return JSON.stringify(Object.fromEntries(entries));
}

/** A deploy arg list is a dry run when it contains --dry-run. */
export function isDryRun(args: string[]): boolean {
  return args.includes("--dry-run");
}

/**
 * Allow a separate D1 credential for the tag-table check. In an OpenNext project wrangler hands a deploy to
 * `opennextjs-cloudflare deploy` unless OPEN_NEXT_DEPLOY is set. That command would upload the
 * page cache again its own way, which fails on Windows; this script has already done that work.
 */
export function wranglerDeployEnv(
  env: Record<string, string | undefined>,
  operation: "deploy" | "d1" | "r2" = "deploy",
): Record<string, string | undefined> {
  const child = applicationEnv(env);
  const token = (operation === "d1" && env.CLOUDFLARE_D1_API_TOKEN) || env.CLOUDFLARE_API_TOKEN;
  if (token) child.CLOUDFLARE_API_TOKEN = token;
  if (operation === "deploy") child.OPEN_NEXT_DEPLOY = "true";
  return child;
}

function findNode(): string {
  const node = Bun.which("node");
  if (!node) {
    throw new Error("node was not found on PATH; install Node.js or add it to PATH.");
  }
  return node;
}

function run(
  node: string,
  args: string[],
  opts: { env?: Record<string, string | undefined>; quiet?: boolean } = {},
): void {
  const result = Bun.spawnSync([node, ...args], {
    env: opts.env ?? process.env,
    stdout: opts.quiet ? "ignore" : "inherit",
    stderr: opts.quiet ? "ignore" : "inherit",
    cwd: process.cwd(),
  });
  if (result.exitCode !== 0) {
    throw new Error(`Command failed: ${args.slice(0, 2).join(" ")}`);
  }
}

/** The R2 bucket name for the NEXT_INC_CACHE_R2_BUCKET binding, read from wrangler.jsonc. */
function readBucketName(): string {
  const config = Bun.JSONC.parse(
    fs.readFileSync(path.join(process.cwd(), "wrangler.jsonc"), "utf8"),
  ) as { r2_buckets?: Array<{ binding?: string; bucket_name?: string }> };
  const binding = config.r2_buckets?.find(
    (bucket) => bucket.binding === "NEXT_INC_CACHE_R2_BUCKET",
  );
  if (!binding?.bucket_name) {
    throw new Error("No R2 bucket with binding NEXT_INC_CACHE_R2_BUCKET in wrangler.jsonc.");
  }
  return binding.bucket_name;
}

function liveEnvPath(): string {
  return process.env.LIVE_ENV_FILE ?? path.join(process.cwd(), ".env.live");
}

function applicationEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !operatorOnly(key)));
}

/** The live file's values for a live build. Stops when a required secret is too short to use. */
function readLiveEnv(): Record<string, string> {
  const live = readEnvFile(liveEnvPath());
  const weak = weakLiveKeys(live);
  if (weak.length > 0) {
    throw new Error(
      `${path.basename(liveEnvPath())}: ${weak.join(", ")} is shorter than ${MIN_NEEDLE_LENGTH} characters. ` +
        "A secret that short is easy to guess and cannot be checked for in the build output. Set a longer one.",
    );
  }
  return live;
}

function scrubAndScan(live: Record<string, string>): void {
  scrubEnv(OPEN_NEXT_DIR);
  const entries = secretEntries(live);
  const unscannable = unscannableKeys(entries);
  if (unscannable.length > 0) {
    console.warn(
      `Warning: not checked for in the build output, because the value is shorter than ${MIN_NEEDLE_LENGTH} characters: ${unscannable.join(", ")}.`,
    );
  }
  const hit = scanForSecrets(OPEN_NEXT_DIR, collectNeedles(entries));
  if (hit) {
    throw new Error(`A build artifact still contains a secret: ${hit.file} (key ${hit.key})`);
  }
}

function ensureD1(node: string, localDb: boolean): void {
  run(node, [
    WRANGLER,
    "d1",
    "execute",
    "NEXT_TAG_CACHE_D1",
    localDb ? "--local" : "--remote",
    "--yes",
    "--command",
    D1_TABLE,
  ], { env: localDb ? applicationEnv(process.env) : wranglerDeployEnv(process.env, "d1") });
}

/** Run one `wrangler r2 object put`. Returns null when it worked, otherwise the last lines wrangler printed. */
async function putObject(
  node: string,
  target: string,
  flag: string,
  file: string,
): Promise<string | null> {
  const proc = Bun.spawn(
    [node, WRANGLER, "r2", "object", "put", target, flag, "--content-type", "application/json", "--file", file],
    { stdout: "pipe", stderr: "pipe", env: flag === "--local" ? applicationEnv(process.env) : wranglerDeployEnv(process.env, "r2"), cwd: process.cwd() },
  );
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code === 0) return null;
  return `${out}\n${err}`.trim().split(/\r?\n/).slice(-8).join("\n");
}

async function uploadCache(node: string, remote: boolean): Promise<void> {
  const entries = cacheEntries(CACHE_DIR);
  if (entries.length === 0) {
    console.log("No cache entries to upload.");
    return;
  }
  const bucket = readBucketName();
  console.log(`Uploading ${entries.length} cache entries to ${remote ? "remote" : "local"} R2...`);
  const flag = remote ? "--remote" : "--local";
  // Local R2 stores its index in SQLite, so write one at a time there; remote can go in parallel.
  const concurrency = remote ? 5 : 1;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (true) {
      const index = next++;
      if (index >= entries.length) return;
      const entry = entries[index];
      const target = `${bucket}/${computeR2Key(entry.key, entry.buildId, entry.cacheType)}`;
      // The network can fail once, so a remote upload gets a second try before the deploy stops.
      let failure = await putObject(node, target, flag, entry.file);
      if (failure !== null && remote) failure = await putObject(node, target, flag, entry.file);
      if (failure !== null) throw new Error(`R2 upload failed for ${target}:\n${failure}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, () => worker()));
  console.log("Cache uploaded.");
}

async function buildCommand(node: string, args: string[]): Promise<void> {
  const live = readLiveEnv();
  run(node, [OPENNEXT_CLI, "build", ...args], { env: applicationEnv({ ...process.env, ...live }) });
  scrubAndScan(live);
}

async function previewCommand(node: string, args: string[]): Promise<void> {
  const live = readEnvFile(liveEnvPath());
  run(node, [OPENNEXT_CLI, "build"], { env: applicationEnv(process.env) });
  scrubAndScan(live);
  ensureD1(node, true);
  await uploadCache(node, false);
  run(node, [
    WRANGLER,
    "dev",
    "--local",
    "--infer-origin-from-routes=false",
    "--port",
    "8791",
    "--env-file",
    path.join(process.cwd(), ".env.local"),
    ...args,
  ], { env: applicationEnv(process.env) });
}

async function deployCommand(node: string, args: string[]): Promise<void> {
  if (!isDryRun(args)) {
    const config = Bun.JSONC.parse(fs.readFileSync("wrangler.jsonc", "utf8")) as {
      d1_databases: Array<{ binding: string; database_id: string }>;
    };
    const finance = config.d1_databases.find((db) => db.binding === "FINANCE_DB");
    const tags = config.d1_databases.find((db) => db.binding === "NEXT_TAG_CACHE_D1");
    if (!finance?.database_id || finance.database_id.startsWith("00000000-") ||
        finance.database_id === tags?.database_id) {
      throw new Error("Set FINANCE_DB to the dedicated, verified finance database before deploying.");
    }
  }
  const live = readLiveEnv();
  run(node, [OPENNEXT_CLI, "build"], { env: applicationEnv({ ...process.env, ...live }) });
  scrubAndScan(live);

  const env = wranglerDeployEnv(process.env);
  if (isDryRun(args)) {
    const rest = args.filter((arg) => arg !== "--dry-run");
    run(node, [WRANGLER, "deploy", "--dry-run", "--outdir", ".wrangler/dry-run", ...rest], { env });
    return;
  }

  ensureD1(node, false);
  await uploadCache(node, true);

  const liveFileExists = fs.existsSync(liveEnvPath());
  if (!liveFileExists) {
    console.log("No .env.live file, so the Worker's secrets are left as they are.");
    run(node, [WRANGLER, "deploy", ...args], { env });
    return;
  }

  const missing = REQUIRED_LIVE_KEYS.filter((key) => !live[key]);
  if (missing.length > 0) {
    console.warn(`Warning: .env.live is missing ${missing.join(", ")}.`);
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-secrets-"));
  // Ctrl+C reaches wrangler too, and it stops. Staying alive until then lets `finally` delete the secrets file.
  const stayAlive = () => {};
  process.on("SIGINT", stayAlive);
  process.on("SIGTERM", stayAlive);
  try {
    const secretsFile = path.join(tempDir, "secrets.json");
    fs.writeFileSync(secretsFile, buildSecretsJson(live), { mode: 0o600 });
    run(node, [WRANGLER, "deploy", "--secrets-file", secretsFile, ...args], { env });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
    process.off("SIGINT", stayAlive);
    process.off("SIGTERM", stayAlive);
  }
}

async function main(): Promise<void> {
  const [command = "build", ...rest] = process.argv.slice(2);
  const node = findNode();
  if (command === "build") {
    await buildCommand(node, rest);
  } else if (command === "preview") {
    await previewCommand(node, rest);
  } else if (command === "deploy") {
    await deployCommand(node, rest);
  } else {
    throw new Error(`Unknown command: ${command}`);
  }
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
