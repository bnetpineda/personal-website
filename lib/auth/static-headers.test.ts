import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SITE_SECURITY_HEADERS } from "./csp";

/*
 * next.config.ts headers() sends SITE_SECURITY_HEADERS on every dynamic route, but Cloudflare serves
 * static assets without running the Worker, so those headers never reach them. public/_headers carries
 * the same two headers for static assets; this test fails if either list drifts from the other.
 */
const projectRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const raw = readFileSync(join(projectRoot, "public", "_headers"), "utf8");

// Header name (case-insensitive) -> the values written in the file.
const valuesByName = new Map<string, Set<string>>();
for (const line of raw.split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Za-z][A-Za-z0-9-]*)\s*:\s*(.*?)\s*$/);
  if (!match) continue;
  const name = match[1].toLowerCase();
  const values = valuesByName.get(name) ?? new Set<string>();
  values.add(match[2]);
  valuesByName.set(name, values);
}

describe("public/_headers", () => {
  test("carries every SITE_SECURITY_HEADERS entry with the same value", () => {
    for (const { key, value } of SITE_SECURITY_HEADERS) {
      const values = valuesByName.get(key.toLowerCase());
      expect(values?.has(value)).toBe(true);
    }
  });
});
