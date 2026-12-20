import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  EMPTY_ENV,
  buildSecretsJson,
  cacheEntries,
  collectNeedles,
  computeR2Key,
  isDryRun,
  parseEnv,
  scanForSecrets,
  scrubEnv,
  unscannableKeys,
  weakLiveKeys,
  wranglerDeployEnv,
} from "./cloudflare";

// Compare one key against the adapter's own computeCacheKey when it imports cleanly.
type ComputeCacheKey = (
  key: string,
  opts: { prefix?: string; buildId?: string; cacheType?: string },
) => string;
let adapterComputeCacheKey: ComputeCacheKey | null = null;
try {
  // A variable import path keeps tsc from resolving the deep module (it has no type declarations).
  const internalModule = "@opennextjs/cloudflare/dist/api/overrides/internal.js";
  const mod = (await import(internalModule)) as {
    computeCacheKey: ComputeCacheKey;
  };
  adapterComputeCacheKey = mod.computeCacheKey;
} catch {
  adapterComputeCacheKey = null;
}

test("parseEnv handles comments, blank lines, quotes, = inside a value, and CRLF", () => {
  const text = [
    "# a comment",
    "",
    "PLAIN=value",
    'QUOTED="a=b=c"',
    "SINGLE='x y'",
    "HAS_EQ=a=b=c",
    "TRAILING=spaces  ",
    "EMPTY=",
    "NOT_A_VALID_LINE",
  ].join("\r\n");
  const parsed = parseEnv(text);
  expect(parsed.PLAIN).toBe("value");
  expect(parsed.QUOTED).toBe("a=b=c");
  expect(parsed.SINGLE).toBe("x y");
  expect(parsed.HAS_EQ).toBe("a=b=c");
  expect(parsed.TRAILING).toBe("spaces");
  expect(parsed.EMPTY).toBe("");
  expect(parsed.NOT_A_VALID_LINE).toBeUndefined();
});

test("collectNeedles skips short values and non-secret names, adds URL password and hostname", () => {
  const needles = collectNeedles([
    ["SHORT", "short"],
    ["AI_CATEGORIZE_MODEL", "typesafe-ai/jev"],
    ["NEXTJS_ENV", "development"],
    ["NEXT_PUBLIC_ANALYTICS", "public-value-long"],
    ["SECRET", "super-secret-value"],
    ["DATABASE_URL", "postgresql://user:pa%24%24word@ep-foo.us-east-2.aws.neon.tech/db"],
  ]);
  const values = needles.map((n) => n.value);
  expect(values).toContain("super-secret-value");
  expect(values).not.toContain("short");
  expect(values).not.toContain("typesafe-ai/jev");
  expect(values).not.toContain("development");
  expect(values).not.toContain("public-value-long");
  expect(values).toContain("postgresql://user:pa%24%24word@ep-foo.us-east-2.aws.neon.tech/db");
  expect(values).toContain("ep-foo.us-east-2.aws.neon.tech");
  expect(values).toContain("pa%24%24word");
  expect(values).toContain("pa$$word");
  expect(needles.find((n) => n.value === "pa$$word")?.key).toBe("DATABASE_URL");
});

test("collectNeedles leaves out localhost, IP addresses and short passwords", () => {
  const needles = collectNeedles([
    ["DATABASE_URL", "postgresql://postgres:postgres1@localhost:5432/app"],
    ["OTHER_URL", "postgresql://user:pw@127.0.0.1:5432/app"],
  ]);
  const values = needles.map((n) => n.value);
  expect(values).toContain("postgresql://postgres:postgres1@localhost:5432/app");
  expect(values).toContain("postgres1");
  expect(values).not.toContain("localhost");
  expect(values).not.toContain("127.0.0.1");
  expect(values).not.toContain("pw");
});

test("unscannableKeys names each secret that is set but too short to look for", () => {
  const keys = unscannableKeys([
    ["CRON_SECRET", "abc"],
    ["CRON_SECRET", "abc"],
    ["SEVEN", "1234567"],
    ["EIGHT", "12345678"],
    ["EMPTY", ""],
    ["AI_CATEGORIZE_MODEL", "gpt"],
    ["NEXT_PUBLIC_FLAG", "on"],
    ["ADMIN_SESSION_SECRET", "a-long-enough-session-secret"],
  ]);
  expect(keys).toEqual(["CRON_SECRET", "SEVEN"]);
  // The same keys are the ones collectNeedles leaves out, so nothing is both unreported and unscanned.
  const scanned = collectNeedles([["CRON_SECRET", "abc"], ["SEVEN", "1234567"], ["EIGHT", "12345678"]]).map((n) => n.key);
  expect(scanned).toEqual(["EIGHT"]);
});

test("weakLiveKeys names a required live secret that is too short, and no other key", () => {
  const strong = {
    ADMIN_PASSWORD_HASH: "scrypt$16384$8$1$salt$hash",
    ADMIN_SESSION_SECRET: "a-long-enough-session-secret",
    CRON_SECRET: "a-long-enough-cron-secret",
  };
  expect(weakLiveKeys(strong)).toEqual([]);
  expect(weakLiveKeys({ ...strong, CRON_SECRET: "abc", ADMIN_SESSION_SECRET: "1234567" })).toEqual([
    "ADMIN_SESSION_SECRET",
    "CRON_SECRET",
  ]);
  // A missing or empty one is the "missing" warning's job, and a short value under another key is only reported by the scan.
  expect(weakLiveKeys({ ...strong, CRON_SECRET: "" })).toEqual([]);
  expect(weakLiveKeys({ CRON_SECRET: strong.CRON_SECRET })).toEqual([]);
  expect(weakLiveKeys({ ...strong, SOME_FLAG: "on" })).toEqual([]);
});

test("cacheEntries finds both kinds and computes the same R2 keys as the adapter", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cache-"));
  try {
    const buildId = "testbuildid";

    const fetchDir = path.join(dir, "__fetch", buildId);
    fs.mkdirSync(fetchDir, { recursive: true });
    fs.writeFileSync(path.join(fetchDir, "abc123"), "{}");

    const pageDir = path.join(dir, buildId, "route-cache", "APP_PAGE", "deadbeef", "$");
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, "index.cache"), "{}");

    const entries = cacheEntries(dir);
    expect(entries.length).toBe(2);

    const fetch = entries.find((e) => e.cacheType === "fetch")!;
    expect(fetch.key).toBe("/abc123");
    expect(fetch.buildId).toBe(buildId);
    expect(computeR2Key(fetch.key, fetch.buildId, "fetch")).toBe(
      `incremental-cache/${buildId}/${createHash("sha256").update("/abc123").digest("hex")}.fetch`,
    );

    const page = entries.find((e) => e.cacheType === "cache")!;
    expect(page.key).toBe("/route-cache/APP_PAGE/deadbeef/$/index");
    expect(page.buildId).toBe(buildId);
    expect(computeR2Key(page.key, page.buildId, "cache")).toBe(
      `incremental-cache/${buildId}/${createHash("sha256").update("/route-cache/APP_PAGE/deadbeef/$/index").digest("hex")}.cache`,
    );

    if (adapterComputeCacheKey) {
      expect(computeR2Key(page.key, page.buildId, "cache")).toBe(
        adapterComputeCacheKey(page.key, {
          prefix: "incremental-cache",
          buildId,
          cacheType: "cache",
        }),
      );
      expect(computeR2Key(fetch.key, fetch.buildId, "fetch")).toBe(
        adapterComputeCacheKey(fetch.key, {
          prefix: "incremental-cache",
          buildId,
          cacheType: "fetch",
        }),
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scanForSecrets finds a planted secret and names its key", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-"));
  try {
    fs.mkdirSync(path.join(dir, "nested"));
    fs.writeFileSync(path.join(dir, "nested", "file.js"), "const x = 1; // fake-secret-123");
    const hit = scanForSecrets(dir, [{ value: "fake-secret-123", key: "SECRET" }]);
    expect(hit).not.toBeNull();
    expect(hit!.file).toBe("nested/file.js");
    expect(hit!.key).toBe("SECRET");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scanForSecrets passes on a clean tree", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-"));
  try {
    fs.writeFileSync(path.join(dir, "a.txt"), "nothing to see");
    const hit = scanForSecrets(dir, [{ value: "fake-secret-123", key: "SECRET" }]);
    expect(hit).toBeNull();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scanForSecrets reads a file of any size", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-"));
  try {
    // The server bundle is close to 10 MB, so a size limit would skip the file most likely to hold a value.
    const bundle = Buffer.concat([Buffer.alloc(9 * 1024 * 1024, "a"), Buffer.from("fake-secret-123")]);
    fs.writeFileSync(path.join(dir, "handler.mjs"), bundle);
    const hit = scanForSecrets(dir, [{ value: "fake-secret-123", key: "SECRET" }]);
    expect(hit).toEqual({ file: "handler.mjs", key: "SECRET" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scanForSecrets throws when the folder is missing, so nothing unread passes as clean", () => {
  const missing = path.join(os.tmpdir(), "scan-no-such-folder");
  expect(() => scanForSecrets(missing, [{ value: "fake-secret-123", key: "SECRET" }])).toThrow();
});

test("scrubEnv writes the exact empty stub", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scrub-"));
  try {
    const cloudflare = path.join(dir, "cloudflare");
    fs.mkdirSync(cloudflare, { recursive: true });
    const envFile = path.join(cloudflare, "next-env.mjs");
    fs.writeFileSync(envFile, "export const production = { SECRET: \"x\" };");
    scrubEnv(dir);
    expect(fs.readFileSync(envFile, "utf8")).toBe(EMPTY_ENV);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scrubEnv fails when the file is missing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scrub-"));
  try {
    fs.mkdirSync(path.join(dir, "cloudflare"), { recursive: true });
    expect(() => scrubEnv(dir)).toThrow();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("buildSecretsJson omits previous database credentials and preserves other special characters", () => {
  const json = buildSecretsJson({
    DATABASE_URL: "postgresql://u:p$w@h/db",
    PROD_DATABASE_URL_UNPOOLED: "old-direct",
    DATABASE_URL_UNPOOLED: "old-development",
    FINANCE_PG_DSN: "transfer-only",
    CLOUDFLARE_D1_API_TOKEN: "d1-only",
    CLOUDFLARE_API_TOKEN: "deploy-only",
    EMPTY: "",
    QUOTED: 'he said "hi" = done',
    DOLLAR: "$100 $200",
  });
  const parsed = JSON.parse(json);
  expect(parsed.EMPTY).toBeUndefined();
  expect(parsed.DATABASE_URL).toBeUndefined();
  expect(parsed.PROD_DATABASE_URL_UNPOOLED).toBeUndefined();
  expect(parsed.DATABASE_URL_UNPOOLED).toBeUndefined();
  expect(parsed.FINANCE_PG_DSN).toBeUndefined();
  expect(parsed.CLOUDFLARE_D1_API_TOKEN).toBeUndefined();
  expect(parsed.CLOUDFLARE_API_TOKEN).toBeUndefined();
  expect(parsed.QUOTED).toBe('he said "hi" = done');
  expect(parsed.DOLLAR).toBe("$100 $200");
});

test("wranglerDeployEnv keeps wrangler from handing the deploy to the OpenNext CLI", () => {
  const env = wranglerDeployEnv({ PATH: "/bin", CLOUDFLARE_ACCOUNT_ID: "abc" });
  expect(env.OPEN_NEXT_DEPLOY).toBe("true");
  expect(env.PATH).toBe("/bin");
  expect(env.CLOUDFLARE_ACCOUNT_ID).toBe("abc");
});

test("a dedicated D1 token is used only by the tag-table check, with a single-token fallback", () => {
  const env = { CLOUDFLARE_D1_API_TOKEN: "d1-only", CLOUDFLARE_API_TOKEN: "deploy", FINANCE_PG_DSN: "source" };
  expect(wranglerDeployEnv(env, "d1")).toEqual({ CLOUDFLARE_API_TOKEN: "d1-only" });
  expect(wranglerDeployEnv(env, "r2")).toEqual({ CLOUDFLARE_API_TOKEN: "deploy" });
  expect(wranglerDeployEnv(env)).toEqual({ CLOUDFLARE_API_TOKEN: "deploy", OPEN_NEXT_DEPLOY: "true" });
  expect(wranglerDeployEnv({ CLOUDFLARE_API_TOKEN: "shared" }, "d1").CLOUDFLARE_API_TOKEN).toBe("shared");
});

test("isDryRun detects --dry-run", () => {
  expect(isDryRun(["--dry-run"])).toBe(true);
  expect(isDryRun([])).toBe(false);
  expect(isDryRun(["--outdir", "x"])).toBe(false);
});
