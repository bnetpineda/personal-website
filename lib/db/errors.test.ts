import { describe, expect, test } from "bun:test";
import { dbCode, pgCode, sqliteCode, sqliteConstraint } from "./errors";

const wrapped = (cause: unknown) => Object.assign(new Error("Failed query: insert into t values ($1)\nparams: secret"), { name: "DrizzleQueryError", cause });

describe("dbCode / pgCode", () => {
  test("passes Postgres SQLSTATEs through, including from a wrapped cause", () => {
    expect(dbCode(Object.assign(new Error("dup"), { code: "23505" }))).toBe("23505");
    expect(pgCode(wrapped(Object.assign(new Error("dup"), { code: "23503" })))).toBe("23503");
  });

  test("maps SQLite constraint codes to their Postgres equivalents", () => {
    const unique = Object.assign(new Error("UNIQUE constraint failed: categories.kind, categories.name"), { code: "SQLITE_CONSTRAINT_UNIQUE" });
    expect(dbCode(unique)).toBe("23505");
    expect(pgCode(wrapped(unique))).toBe("23505");
    expect(dbCode(Object.assign(new Error("FOREIGN KEY constraint failed"), { code: "SQLITE_CONSTRAINT_FOREIGNKEY" }))).toBe("23503");
    expect(dbCode(Object.assign(new Error("CHECK constraint failed: goals_target_positive"), { code: 275 }))).toBe("23514");
    expect(dbCode(Object.assign(new Error("NOT NULL constraint failed: holdings.name"), { extendedCode: 1299 }))).toBe("23502");
  });

  test("detects message-only errors (D1 shape) through the cause chain", () => {
    expect(dbCode(wrapped(new Error("UNIQUE constraint failed: cash_flows.recurring_id, cash_flows.recurring_on")))).toBe("23505");
    expect(dbCode(wrapped(new Error("[500] FOREIGN KEY constraint failed")))).toBe("23503");
  });

  test("falls back to the driver code, and stays undefined for non-database errors", () => {
    expect(dbCode(Object.assign(new Error("busy"), { code: "SQLITE_BUSY" }))).toBe("SQLITE_BUSY");
    expect(dbCode(new Error("nope"))).toBeUndefined();
    expect(dbCode(null)).toBeUndefined();
    expect(dbCode("23505")).toBeUndefined();
  });
});

describe("sqliteConstraint", () => {
  test("parses table and columns from a UNIQUE failure without values", () => {
    const err = wrapped(Object.assign(new Error("UNIQUE constraint failed: categories.kind, categories.name"), { code: "SQLITE_CONSTRAINT_UNIQUE" }));
    expect(sqliteConstraint(err)).toEqual({ kind: "unique", code: "SQLITE_CONSTRAINT_UNIQUE", table: "categories", columns: ["kind", "name"], column: "kind" });
    expect(sqliteCode(err)).toBe("SQLITE_CONSTRAINT_UNIQUE");
  });

  test("parses the check name and not-null column", () => {
    expect(sqliteConstraint(new Error("CHECK constraint failed: goals_target_positive"))).toEqual({ kind: "check", constraint: "goals_target_positive" });
    expect(sqliteConstraint(Object.assign(new Error("NOT NULL constraint failed: holdings.name"), { code: "SQLITE_CONSTRAINT_NOTNULL" }))).toEqual({
      kind: "not_null",
      code: "SQLITE_CONSTRAINT_NOTNULL",
      table: "holdings",
      columns: ["name"],
      column: "name",
    });
  });

  test("is undefined for Postgres and non-database errors", () => {
    expect(sqliteConstraint(Object.assign(new Error("dup"), { code: "23505" }))).toBeUndefined();
    expect(sqliteConstraint(new Error("boom"))).toBeUndefined();
    expect(sqliteConstraint(undefined)).toBeUndefined();
  });
});
