import { afterAll, mock } from "bun:test";
import { disposeTestD1, financeDbTestsEnabled, prepareFinanceDbTestEnv } from "./tests/test-d1";

// Next enforces the "server-only" boundary at build time (lib/client-bundle.test.ts checks it statically).
// Bun runs server modules directly in tests, so the marker is a no-op here.
mock.module("server-only", () => ({}));

// Opt-in database tests (FINANCE_DB_TESTS=1) run against a throwaway local D1 with dummy
// secrets (never real credentials); see tests/test-d1.ts. Plain runs are untouched.
prepareFinanceDbTestEnv();
if (financeDbTestsEnabled) {
  afterAll(async () => {
    await disposeTestD1();
  });
}
