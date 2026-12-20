import { sql } from "drizzle-orm";
import type { ConnectionSnapshot, Provider, SyncProvider } from "../finance/connections/types";
import type { AiSuggestion, CategorizedBy, EntryKind, EntryStatus, HistoryCoverage, SpotTrade } from "../finance/imports/types";
import type { PortfolioSource } from "../finance/performance";
import type { FinanceSummary } from "../finance/ai-summary";
import type { DailyStepRecord } from "../finance/daily-steps";
import {
  type AnySQLiteColumn,
  check,
  customType,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
// Relative import on purpose: drizzle-kit loads this file without tsconfig path aliases.
import {
  ASSET_CLASSES,
  CASH_FLOW_KINDS,
  LIABILITY_KINDS,
  PRICE_SOURCES,
  RECURRENCE_FREQUENCIES,
  type AssetClass,
  type GoalMeasure,
} from "../finance/constants";

/*
 * SQLite (Cloudflare D1) mapping of the former Postgres schema. Postgres types that SQLite lacks are
 * preserved as CHECK constraints, so raw SQL gets the same rejections as typed inserts:
 * - pgEnum            -> text column (exported builders keep the old callable shape) + IN check
 * - numeric           -> canonical decimal TEXT via customType below, mapped to JS number; range
 *                        checks CAST the text ('100' > '20' numerically, not lexicographically)
 * - date              -> ISO `YYYY-MM-DD` text, validated as a real calendar date
 * - timestamptz       -> integer epoch milliseconds (`timestamp_ms`), mapped to Date, SQL default now
 * - uuid              -> text, random UUIDv4 from both a SQL default (raw inserts) and $defaultFn (typed)
 * - boolean           -> integer mode boolean (0/1, checked)
 * - jsonb / arrays    -> text mode json (checked with json_valid)
 * - serial/bigserial  -> integer PRIMARY KEY AUTOINCREMENT; smallint/int -> integer
 * - varchar(n)        -> text({length: n}) + length check (SQLite itself ignores the length)
 * The one deliberate omission is `ai_usage_snapshots`: public usage snapshots move out of D1 to R2.
 */

/** Enum columns keep the Postgres builders' callable shape: `assetClassEnum("asset_class")`. */
function enumColumn<T extends readonly string[]>(values: T) {
  return (name: string) => text(name, { enum: [...values] as unknown as [T[number], ...T[number][]] }).$type<T[number]>();
}

export const assetClassEnum = enumColumn(ASSET_CLASSES);
export const priceSourceEnum = enumColumn(PRICE_SOURCES);
export const cashFlowKindEnum = enumColumn(CASH_FLOW_KINDS);
export const liabilityKindEnum = enumColumn(LIABILITY_KINDS);
export const recurrenceFrequencyEnum = enumColumn(RECURRENCE_FREQUENCIES);

/* ----- exact decimal as canonical TEXT -------------------------------------------------------- */

interface DecimalConfig {
  precision?: number;
  scale?: number;
}

/** Plain (non-exponent) decimal string for a JS number, with fractional trailing zeros stripped. */
function expandDecimalString(value: number): string {
  const raw = String(value);
  if (!/[eE]/.test(raw)) return raw;
  const [mantissaPart, exponentPart] = raw.split(/[eE]/);
  const exponent = Number(exponentPart);
  const negative = mantissaPart.startsWith("-");
  const mantissa = negative ? mantissaPart.slice(1) : mantissaPart;
  const [intPart, fracPart = ""] = mantissa.split(".");
  const digits = intPart + fracPart;
  const point = intPart.length + exponent;
  let plain: string;
  if (point <= 0) plain = `0.${"0".repeat(-point)}${digits}`;
  else if (point >= digits.length) plain = digits + "0".repeat(point - digits.length);
  else plain = `${digits.slice(0, point)}.${digits.slice(point)}`;
  plain = plain.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  return negative ? `-${plain}` : plain;
}

/**
 * Round to `scale` fractional digits from the number's decimal representation (its shortest
 * round-trip string), half away from zero — Postgres numeric behaviour. `Number.toFixed` alone
 * rounds the binary float, so ties go the wrong way: (1.005).toFixed(2) is "1.00" because the
 * float sits just below 1.005, while numeric(14,2) given the decimal 1.005 stores 1.01.
 */
function roundFixedDecimal(value: number, scale: number): string {
  const plain = expandDecimalString(value);
  const negative = plain.startsWith("-");
  const unsigned = negative ? plain.slice(1) : plain;
  const [rawInt, rawFrac = ""] = unsigned.split(".");
  let intPart = rawInt.replace(/^0+(?=\d)/, "") || "0";
  let fracPart = rawFrac;
  if (rawFrac.length > scale) {
    fracPart = rawFrac.slice(0, scale);
    // The discarded tail is >= half a unit of the last kept digit iff its first digit is >= 5.
    if (rawFrac[scale] >= "5") {
      const digits = `${intPart}${fracPart}`.replace(/^0+(?=\d)/, "") || "0";
      const incremented = (BigInt(digits) + BigInt(1)).toString().padStart(scale + 1, "0");
      const splitAt = incremented.length - scale;
      intPart = (scale === 0 ? incremented : incremented.slice(0, splitAt)).replace(/^0+(?=\d)/, "") || "0";
      fracPart = scale === 0 ? "" : incremented.slice(splitAt).padStart(scale, "0");
    }
  }
  fracPart = fracPart.padEnd(scale, "0");
  const sign = negative && !/^0+$/.test(`${intPart}${fracPart}`) ? "-" : "";
  return scale === 0 ? `${sign}${intPart}` : `${sign}${intPart}.${fracPart}`;
}

function decimalToDriver(value: number, config: DecimalConfig): string {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError("Decimal values must be finite numbers");
  if (config.scale === undefined) return expandDecimalString(value);
  const stored = roundFixedDecimal(value, config.scale);
  if (config.precision !== undefined) {
    const intDigits = stored.replace(/^-/, "").split(".")[0].replace(/^0+(?=\d)/, "");
    if (intDigits.length > config.precision - config.scale) {
      throw new RangeError(`Decimal value exceeds numeric(${config.precision},${config.scale}) precision`);
    }
  }
  return stored;
}

function decimalFromDriver(value: string): number {
  const stored = typeof value === "number" ? expandDecimalString(value) : value;
  if (typeof stored !== "string" || !/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(stored)) {
    throw new TypeError("Invalid decimal value stored in database");
  }
  const parsed = Number(stored);
  if (!Number.isFinite(parsed)) throw new TypeError("Invalid decimal value stored in database");
  return parsed;
}

function decimalType(config: DecimalConfig = {}) {
  return customType<{ data: number; driverData: string }>({
    dataType: () => "text",
    toDriver: (value) => decimalToDriver(value, config),
    fromDriver: (value) => decimalFromDriver(value),
  });
}

const unboundedDecimal = decimalType();
const moneyDecimal = decimalType({ precision: 14, scale: 2 });
const decimal18_2 = decimalType({ precision: 18, scale: 2 });
const decimal7_3 = decimalType({ precision: 7, scale: 3 });

/* Unbounded numerics keep tiny token prices exact; money amounts use (14,2). */
const decimal = (name: string) => unboundedDecimal(name);
const money = (name: string) => moneyDecimal(name);
const numeric18_2 = (name: string) => decimal18_2(name);
const currency = () => text("currency", { length: 3 }).notNull().default("PHP");

/* ----- constraint helpers mirroring the Postgres types SQLite does not enforce ----------------- */

/**
 * Canonical plain decimal in TEXT: optional minus, digits, optional fraction — nothing else,
 * no leading zeros, and (for fixed-scale columns) exactly `scale` fractional digits within
 * `precision` (integer digits <= precision - scale). `CAST(... AS NUMERIC)` alone would
 * silently turn 'abc' into 0, so the shape is checked with GLOB first.
 */
function decimalCheck(name: string, column: AnySQLiteColumn, config: DecimalConfig = {}) {
  let valid = sql`typeof(${column}) = 'text' and length(${column}) > 0 and ${column} <> '-' and ${column} not glob '*[^0-9.-]*'
    and ${column} not glob '*.*.*' and substr(${column}, 2) not glob '*[^0-9.]*' and ${column} not glob '.*'
    and ${column} not glob '-.*' and ${column} not glob '*.' and ${column} not glob '0[0-9]*' and ${column} not glob '-0[0-9]*'`;
  if (config.scale !== undefined) {
    valid = sql`${valid} and instr(${column}, '.') > 0 and length(${column}) - instr(${column}, '.') = ${sql.raw(String(config.scale))}`;
  }
  if (config.precision !== undefined && config.scale !== undefined) {
    valid = sql`${valid} and instr(${column}, '.') - 1 - (substr(${column}, 1, 1) = '-') <= ${sql.raw(String(config.precision - config.scale))}`;
  }
  return check(name, sql`${column} is null or (${valid})`);
}

/*
 * Format checks use only short expressions. D1 rejects LIKE/GLOB patterns past ~50 characters
 * with "LIKE or GLOB pattern too complex", so a per-character class pattern (the 356-char UUID
 * one, the 67-char colour one) fails every insert there even though plain SQLite accepts it.
 * length + separator positions + separator count + one short invalid-character GLOB say the same.
 */
function uuidCheck(name: string, column: AnySQLiteColumn) {
  return check(
    name,
    sql`${column} is null or (typeof(${column}) = 'text' and length(${column}) = 36
      and substr(${column}, 9, 1) = '-' and substr(${column}, 14, 1) = '-' and substr(${column}, 19, 1) = '-' and substr(${column}, 24, 1) = '-'
      and length(${column}) - length(replace(${column}, '-', '')) = 4
      and ${column} not glob '*[^0-9a-fA-F-]*')`,
  );
}

/** IS also rejects invalid months, for which date() returns NULL and a CHECK using = would pass. */
function isoDateCheck(name: string, column: AnySQLiteColumn) {
  return check(
    name,
    sql`${column} is null or (typeof(${column}) = 'text' and length(${column}) = 10
      and substr(${column}, 5, 1) = '-' and substr(${column}, 8, 1) = '-'
      and length(${column}) - length(replace(${column}, '-', '')) = 2
      and ${column} not glob '*[^0-9-]*' and date(${column}, '+0 days') is ${column})`,
  );
}

function enumCheck(name: string, column: AnySQLiteColumn, values: readonly string[]) {
  return check(name, sql`${column} in ${sql.raw(`(${values.map((v) => `'${v}'`).join(", ")})`)}`);
}

function lengthCheck(name: string, column: AnySQLiteColumn, max: number) {
  return check(name, sql`${column} is null or length(${column}) <= ${sql.raw(String(max))}`);
}

/** The old `~ '^[A-Z]{3}$'` currency checks: exactly three characters, none outside A-Z. */
function currencyFormatCheck(name: string, column: AnySQLiteColumn) {
  return check(name, sql`length(${column}) = 3 and ${column} not glob '*[^A-Z]*'`);
}

function booleanCheck(name: string, column: AnySQLiteColumn) {
  return check(name, sql`${column} in (0, 1)`);
}

function integerCheck(name: string, column: AnySQLiteColumn) {
  return check(name, sql`${column} is null or typeof(${column}) = 'integer'`);
}

function jsonCheck(name: string, column: AnySQLiteColumn) {
  return check(name, sql`${column} is null or (typeof(${column}) = 'text' and json_valid(${column}))`);
}

/* ----- uuid / timestamp column factories ------------------------------------------------------- */

/** Random UUIDv4 from SQLite primitives; used as the SQL DEFAULT so raw inserts get one too. */
const randomUuidSql = () =>
  sql`(lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))))`;
const uuidPk = () => text("id").primaryKey().default(randomUuidSql()).$defaultFn(() => crypto.randomUUID());

const epochMsNow = () => sql`(cast((julianday('now') - 2440587.5) * 86400000 as integer))`;
const timestampMs = (name: string) => integer(name, { mode: "timestamp_ms" });

const timestamps = {
  createdAt: timestampMs("created_at").notNull().default(epochMsNow()),
  updatedAt: timestampMs("updated_at").notNull().default(epochMsNow()).$onUpdate(() => new Date()),
};

function timestampChecks(prefix: string, t: { createdAt: AnySQLiteColumn; updatedAt: AnySQLiteColumn }) {
  return [integerCheck(`${prefix}_created_at_timestamp`, t.createdAt), integerCheck(`${prefix}_updated_at_timestamp`, t.updatedAt)];
}

export const holdings = sqliteTable(
  "holdings",
  {
    id: uuidPk(),
    assetClass: assetClassEnum("asset_class").notNull(),
    name: text("name").notNull(),
    symbol: text("symbol"),
    platform: text("platform"),
    quantity: decimal("quantity").notNull(),
    /** Average cost per unit, in `currency`. */
    avgCost: decimal("avg_cost").notNull(),
    currency: currency(),
    priceSource: priceSourceEnum("price_source").notNull().default("manual"),
    /** CoinGecko API id (e.g. "bitcoin") or Finnhub ticker (e.g. "VOO"). */
    priceRef: text("price_ref"),
    /** Latest unit price in `currency`; null means "value at cost" (e.g. cash). */
    lastPrice: decimal("last_price"),
    /** Quote time reported by the provider (or when a manual price was entered). */
    priceUpdatedAt: timestampMs("price_updated_at"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    notes: text("notes"),
    statementSource: text("statement_source"),
    statementAsOf: text("statement_as_of"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("holdings_statement_currency_unique").on(t.statementSource, t.currency),
    uuidCheck("holdings_id_uuid", t.id),
    enumCheck("holdings_asset_class_enum", t.assetClass, ASSET_CLASSES),
    enumCheck("holdings_price_source_enum", t.priceSource, PRICE_SOURCES),
    currencyFormatCheck("holdings_currency_format", t.currency),
    decimalCheck("holdings_quantity_decimal", t.quantity),
    decimalCheck("holdings_avg_cost_decimal", t.avgCost),
    decimalCheck("holdings_last_price_decimal", t.lastPrice),
    isoDateCheck("holdings_statement_as_of_iso_date", t.statementAsOf),
    booleanCheck("holdings_archived_boolean", t.archived),
    integerCheck("holdings_price_updated_at_timestamp", t.priceUpdatedAt),
    ...timestampChecks("holdings", t),
    check("holdings_quantity_nonnegative", sql`cast(${t.quantity} as numeric) >= 0`),
    check("holdings_avg_cost_nonnegative", sql`cast(${t.avgCost} as numeric) >= 0`),
    check("holdings_last_price_nonnegative", sql`${t.lastPrice} is null or cast(${t.lastPrice} as numeric) >= 0`),
  ],
);

export const fxRates = sqliteTable(
  "fx_rates",
  {
    currency: text("currency", { length: 3 }).primaryKey(),
    /** PHP per 1 unit of `currency`. */
    rateToPhp: decimal("rate_to_php").notNull(),
    /** Reference date published by the FX provider. */
    asOf: text("as_of").notNull(),
    updatedAt: timestampMs("updated_at").notNull().default(epochMsNow()),
  },
  (t) => [
    lengthCheck("fx_rates_currency_length", t.currency, 3),
    decimalCheck("fx_rates_rate_to_php_decimal", t.rateToPhp),
    isoDateCheck("fx_rates_as_of_iso_date", t.asOf),
    integerCheck("fx_rates_updated_at_timestamp", t.updatedAt),
  ],
);

/** The provider's PHP rate on a past day, so an entry dated then converts at that day's rate. A refetchable cache. */
export const fxRateHistory = sqliteTable(
  "fx_rate_history",
  {
    currency: text("currency", { length: 3 }).notNull(),
    /** Reference date published by the FX provider. */
    on: text("on").notNull(),
    /** PHP per 1 unit of `currency` on that day. */
    rateToPhp: decimal("rate_to_php").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.currency, t.on] }),
    lengthCheck("fx_rate_history_currency_length", t.currency, 3),
    isoDateCheck("fx_rate_history_on_iso_date", t.on),
    decimalCheck("fx_rate_history_rate_to_php_decimal", t.rateToPhp),
    check("fx_rate_history_rate_positive", sql`cast(${t.rateToPhp} as numeric) > 0`),
  ],
);

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: cashFlowKindEnum("kind").notNull(),
    name: text("name").notNull(),
    color: text("color", { length: 7 }).notNull(),
    /** Monthly budget in PHP (expense categories only). */
    monthlyBudget: money("monthly_budget"),
    sortOrder: integer("sort_order").notNull().default(0),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("categories_kind_name_unique").on(t.kind, t.name),
    enumCheck("categories_kind_enum", t.kind, CASH_FLOW_KINDS),
    integerCheck("categories_id_integer", t.id),
    check(
      "categories_color_hex",
      sql`length(${t.color}) = 7 and substr(${t.color}, 1, 1) = '#' and length(${t.color}) - length(replace(${t.color}, '#', '')) = 1 and ${t.color} not glob '*[^0-9a-fA-F#]*'`,
    ),
    decimalCheck("categories_monthly_budget_decimal", t.monthlyBudget, { precision: 14, scale: 2 }),
    check("categories_budget_nonnegative", sql`${t.monthlyBudget} is null or cast(${t.monthlyBudget} as numeric) >= 0`),
    integerCheck("categories_sort_order_integer", t.sortOrder),
    booleanCheck("categories_archived_boolean", t.archived),
    ...timestampChecks("categories", t),
  ],
);

export const cashFlows = sqliteTable(
  "cash_flows",
  {
    id: uuidPk(),
    kind: cashFlowKindEnum("kind").notNull(),
    occurredOn: text("occurred_on").notNull(),
    amount: money("amount").notNull(),
    currency: currency(),
    /** `amount` converted to PHP with the FX rate at save time. */
    amountPhp: money("amount_php").notNull(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    /** Where the money moved, e.g. "GCash" or "BPI credit card". */
    account: text("account"),
    notes: text("notes"),
    /** Set when the entry was posted from a recurring item. */
    recurringId: text("recurring_id").references((): AnySQLiteColumn => recurringCashFlows.id, { onDelete: "set null" }),
    /** The scheduled occurrence it was posted for (occurred_on may be edited afterwards). */
    recurringOn: text("recurring_on"),
    /** Set when the entry records a payment towards a debt ("Pay" on the Debts page). */
    liabilityId: text("liability_id").references((): AnySQLiteColumn => liabilities.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("cash_flows_kind_occurred_on_idx").on(t.kind, t.occurredOn),
    index("cash_flows_category_id_idx").on(t.categoryId),
    index("cash_flows_liability_id_idx").on(t.liabilityId),
    // One entry per scheduled occurrence, so overlapping cron/page-view runs can't double-post.
    uniqueIndex("cash_flows_recurring_occurrence_unique").on(t.recurringId, t.recurringOn),
    uuidCheck("cash_flows_id_uuid", t.id),
    uuidCheck("cash_flows_recurring_id_uuid", t.recurringId),
    uuidCheck("cash_flows_liability_id_uuid", t.liabilityId),
    enumCheck("cash_flows_kind_enum", t.kind, CASH_FLOW_KINDS),
    isoDateCheck("cash_flows_occurred_on_iso_date", t.occurredOn),
    isoDateCheck("cash_flows_recurring_on_iso_date", t.recurringOn),
    decimalCheck("cash_flows_amount_decimal", t.amount, { precision: 14, scale: 2 }),
    decimalCheck("cash_flows_amount_php_decimal", t.amountPhp, { precision: 14, scale: 2 }),
    integerCheck("cash_flows_category_id_integer", t.categoryId),
    currencyFormatCheck("cash_flows_currency_format", t.currency),
    ...timestampChecks("cash_flows", t),
    check("cash_flows_amount_positive", sql`cast(${t.amount} as numeric) > 0`),
  ],
);

/** Template for income/expenses that repeat (salary, rent, subscriptions…). */
export const recurringCashFlows = sqliteTable(
  "recurring_cash_flows",
  {
    id: uuidPk(),
    kind: cashFlowKindEnum("kind").notNull(),
    amount: money("amount").notNull(),
    currency: currency(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    account: text("account"),
    notes: text("notes"),
    frequency: recurrenceFrequencyEnum("frequency").notNull(),
    /** First occurrence; anchors the day of month / weekday. */
    startOn: text("start_on").notNull(),
    /** "Twice a month" only: the other day of month. */
    secondDay: integer("second_day"),
    endOn: text("end_on"),
    /** Oldest occurrence not yet posted, confirmed or skipped; null once the schedule has ended. */
    nextOn: text("next_on"),
    /** Occurrences after `next_on` already posted or skipped out of order, so they stop showing as due. */
    handledOn: text("handled_on", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    /** true: post entries automatically on their date; false: wait for confirmation (variable bills). */
    autoPost: integer("auto_post", { mode: "boolean" }).notNull().default(true),
    paused: integer("paused", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("recurring_cash_flows_next_on_idx").on(t.nextOn),
    uuidCheck("recurring_cash_flows_id_uuid", t.id),
    enumCheck("recurring_cash_flows_kind_enum", t.kind, CASH_FLOW_KINDS),
    enumCheck("recurring_cash_flows_frequency_enum", t.frequency, RECURRENCE_FREQUENCIES),
    decimalCheck("recurring_cash_flows_amount_decimal", t.amount, { precision: 14, scale: 2 }),
    integerCheck("recurring_cash_flows_category_id_integer", t.categoryId),
    integerCheck("recurring_cash_flows_second_day_integer", t.secondDay),
    isoDateCheck("recurring_cash_flows_start_on_iso_date", t.startOn),
    isoDateCheck("recurring_cash_flows_end_on_iso_date", t.endOn),
    isoDateCheck("recurring_cash_flows_next_on_iso_date", t.nextOn),
    jsonCheck("recurring_cash_flows_handled_on_json", t.handledOn),
    booleanCheck("recurring_cash_flows_auto_post_boolean", t.autoPost),
    booleanCheck("recurring_cash_flows_paused_boolean", t.paused),
    currencyFormatCheck("recurring_currency_format", t.currency),
    ...timestampChecks("recurring_cash_flows", t),
    check("recurring_amount_positive", sql`cast(${t.amount} as numeric) > 0`),
    check("recurring_second_day_range", sql`${t.secondDay} is null or ${t.secondDay} between 1 and 31`),
    check("recurring_end_after_start", sql`${t.endOn} is null or ${t.endOn} >= ${t.startOn}`),
  ],
);

export const liabilities = sqliteTable(
  "liabilities",
  {
    id: uuidPk(),
    kind: liabilityKindEnum("kind").notNull(),
    name: text("name").notNull(),
    lender: text("lender"),
    balance: money("balance").notNull(),
    currency: currency(),
    creditLimit: money("credit_limit"),
    /** Interest rate in percent, as quoted by the lender. */
    interestRate: decimal7_3("interest_rate"),
    dueDay: integer("due_day"),
    minPayment: money("min_payment"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [
    uuidCheck("liabilities_id_uuid", t.id),
    enumCheck("liabilities_kind_enum", t.kind, LIABILITY_KINDS),
    decimalCheck("liabilities_balance_decimal", t.balance, { precision: 14, scale: 2 }),
    decimalCheck("liabilities_credit_limit_decimal", t.creditLimit, { precision: 14, scale: 2 }),
    decimalCheck("liabilities_interest_rate_decimal", t.interestRate, { precision: 7, scale: 3 }),
    decimalCheck("liabilities_min_payment_decimal", t.minPayment, { precision: 14, scale: 2 }),
    integerCheck("liabilities_due_day_integer", t.dueDay),
    booleanCheck("liabilities_archived_boolean", t.archived),
    currencyFormatCheck("liabilities_currency_format", t.currency),
    ...timestampChecks("liabilities", t),
    check("liabilities_balance_nonnegative", sql`cast(${t.balance} as numeric) >= 0`),
    check("liabilities_due_day_range", sql`${t.dueDay} is null or ${t.dueDay} between 1 and 31`),
  ],
);

export const netWorthSnapshots = sqliteTable(
  "net_worth_snapshots",
  {
    /** Calendar date in Asia/Manila (computed in JS, never SQL CURRENT_DATE). */
    snapshotDate: text("snapshot_date").primaryKey(),
    assetsPhp: numeric18_2("assets_php").notNull(),
    liabilitiesPhp: numeric18_2("liabilities_php").notNull(),
    netWorthPhp: numeric18_2("net_worth_php").notNull(),
    investedPhp: numeric18_2("invested_php").notNull(),
    byClass: text("by_class", { mode: "json" }).$type<Partial<Record<AssetClass, number>>>().notNull(),
    updatedAt: timestampMs("updated_at").notNull().default(epochMsNow()),
  },
  (t) => [
    isoDateCheck("net_worth_snapshots_snapshot_date_iso_date", t.snapshotDate),
    decimalCheck("net_worth_snapshots_assets_php_decimal", t.assetsPhp, { precision: 18, scale: 2 }),
    decimalCheck("net_worth_snapshots_liabilities_php_decimal", t.liabilitiesPhp, { precision: 18, scale: 2 }),
    decimalCheck("net_worth_snapshots_net_worth_php_decimal", t.netWorthPhp, { precision: 18, scale: 2 }),
    decimalCheck("net_worth_snapshots_invested_php_decimal", t.investedPhp, { precision: 18, scale: 2 }),
    jsonCheck("net_worth_snapshots_by_class_json", t.byClass),
    integerCheck("net_worth_snapshots_updated_at_timestamp", t.updatedAt),
  ],
);

/**
 * Each investment account's value per day, in US dollars (see lib/finance/performance.ts). Binance and
 * Hyperliquid rows are dated by the Manila day their balances were read, IBKR rows by statement date. Every
 * connected account is recorded, whether or not it counts in net worth.
 */
export const portfolioSnapshots = sqliteTable(
  "portfolio_snapshots",
  {
    provider: text("provider").$type<SyncProvider>().notNull(),
    snapshotDate: text("snapshot_date").notNull(),
    valueUsd: numeric18_2("value_usd").notNull(),
    /** Cost and unrealized P/L of the holdings with a known cost; null when there are none (and on IBKR NAV days). */
    costUsd: numeric18_2("cost_usd"),
    pnlUsd: numeric18_2("pnl_usd"),
    source: text("source").$type<PortfolioSource>().notNull(),
    updatedAt: timestampMs("updated_at").notNull().default(epochMsNow()),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.snapshotDate] }),
    isoDateCheck("portfolio_snapshots_snapshot_date_iso_date", t.snapshotDate),
    decimalCheck("portfolio_snapshots_value_usd_decimal", t.valueUsd, { precision: 18, scale: 2 }),
    decimalCheck("portfolio_snapshots_cost_usd_decimal", t.costUsd, { precision: 18, scale: 2 }),
    decimalCheck("portfolio_snapshots_pnl_usd_decimal", t.pnlUsd, { precision: 18, scale: 2 }),
    integerCheck("portfolio_snapshots_updated_at_timestamp", t.updatedAt),
    check("portfolio_snapshots_provider", sql`${t.provider} in ('binance', 'ibkr', 'hyperliquid')`),
    check("portfolio_snapshots_source", sql`${t.source} in ('balances', 'nav')`),
  ],
);

export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ipHash: text("ip_hash").notNull(),
    success: integer("success", { mode: "boolean" }).notNull(),
    createdAt: timestampMs("created_at").notNull().default(epochMsNow()),
  },
  (t) => [
    index("login_attempts_ip_hash_created_at_idx").on(t.ipHash, t.createdAt),
    index("login_attempts_created_at_idx").on(t.createdAt),
    integerCheck("login_attempts_id_integer", t.id),
    booleanCheck("login_attempts_success_boolean", t.success),
    integerCheck("login_attempts_created_at_timestamp", t.createdAt),
  ],
);

/** One private account connection per syncing provider. Secrets are encrypted before persistence. */
export const accountConnections = sqliteTable(
  "account_connections",
  {
    provider: text("provider").$type<SyncProvider>().primaryKey(),
    encryptedCredentials: text("encrypted_credentials").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    // Opt in after reviewing existing manual holdings to avoid double counting.
    includeInNetWorth: integer("include_in_net_worth", { mode: "boolean" }).notNull().default(false),
    snapshot: text("snapshot", { mode: "json" }).$type<ConnectionSnapshot>(),
    lastAttemptAt: timestampMs("last_attempt_at"),
    lastSyncedAt: timestampMs("last_synced_at"),
    error: text("error"),
    credentialsExpireOn: text("credentials_expire_on"),
    historySyncedAt: timestampMs("history_synced_at"),
    historyError: text("history_error"),
    historyCoverage: text("history_coverage", { mode: "json" }).$type<HistoryCoverage>(),
    syncLease: text("sync_lease"),
    leaseExpiresAt: timestampMs("lease_expires_at"),
    ...timestamps,
  },
  (t) => [
    check("account_connections_provider", sql`${t.provider} in ('binance', 'ibkr', 'hyperliquid')`),
    booleanCheck("account_connections_enabled_boolean", t.enabled),
    booleanCheck("account_connections_include_in_net_worth_boolean", t.includeInNetWorth),
    jsonCheck("account_connections_snapshot_json", t.snapshot),
    integerCheck("account_connections_last_attempt_at_timestamp", t.lastAttemptAt),
    integerCheck("account_connections_last_synced_at_timestamp", t.lastSyncedAt),
    isoDateCheck("account_connections_credentials_expire_on_iso_date", t.credentialsExpireOn),
    integerCheck("account_connections_history_synced_at_timestamp", t.historySyncedAt),
    jsonCheck("account_connections_history_coverage_json", t.historyCoverage),
    uuidCheck("account_connections_sync_lease_uuid", t.syncLease),
    integerCheck("account_connections_lease_expires_at_timestamp", t.leaseExpiresAt),
    ...timestampChecks("account_connections", t),
  ],
);

/**
 * Closing balances from uploaded bank statements (Wise, MariBank, GoTyme), one per account and currency.
 * They count as cash in net worth; an older statement never replaces a newer balance.
 */
export const statementBalances = sqliteTable(
  "statement_balances",
  {
    provider: text("provider").$type<Provider>().notNull(),
    account: text("account").notNull(),
    currency: text("currency", { length: 3 }).notNull(),
    amount: money("amount").notNull(),
    asOf: text("as_of").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.account, t.currency] }),
    check("statement_balances_provider", sql`${t.provider} in ('wise', 'maribank', 'gotyme')`),
    lengthCheck("statement_balances_currency_length", t.currency, 3),
    decimalCheck("statement_balances_amount_decimal", t.amount, { precision: 14, scale: 2 }),
    isoDateCheck("statement_balances_as_of_iso_date", t.asOf),
    ...timestampChecks("statement_balances", t),
  ],
);

/** Immutable source amounts. Review decisions survive repeated imports and deleted cash-flow entries. */
export const importedEntries = sqliteTable(
  "imported_entries",
  {
    id: uuidPk(),
    provider: text("provider").$type<Provider>().notNull(),
    accountKey: text("account_key").notNull(),
    externalId: text("external_id").notNull(),
    occurredOn: text("occurred_on").notNull(),
    kind: text("kind").$type<EntryKind>().notNull(),
    amount: decimal("amount").notNull(),
    // Supports native crypto units. Never assume a three-letter token is fiat.
    currency: text("currency", { length: 30 }).notNull(),
    description: text("description").notNull(),
    realizedPnl: decimal("realized_pnl"),
    trade: text("trade", { mode: "json" }).$type<SpotTrade>(),
    status: text("status").$type<EntryStatus>().notNull().default("pending"),
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    transferId: text("transfer_id"),
    // Who made the review decision; AI decisions keep a one-line reason for the audit trail.
    categorizedBy: text("categorized_by").$type<CategorizedBy>(),
    aiReason: text("ai_reason"),
    // Only meaningful while the entry is pending and categorized_by = 'ai'; every other writer clears it.
    aiSuggestion: text("ai_suggestion").$type<AiSuggestion>(),
    // Set once the model has seen the entry, so scheduled runs never pay to re-ask.
    aiAttemptedAt: timestampMs("ai_attempted_at"),
    // The logged entry (by hand or from a schedule) this import matched as "already in Transactions".
    // Unique, so one logged entry can stand in for one import only.
    twinCashFlowId: text("twin_cash_flow_id").references(() => cashFlows.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("imported_entries_source_unique").on(t.provider, t.accountKey, t.externalId),
    uniqueIndex("imported_entries_twin_unique").on(t.twinCashFlowId),
    index("imported_entries_status_date_idx").on(t.status, t.occurredOn),
    index("imported_entries_transfer_idx").on(t.transferId),
    index("imported_entries_binance_trades_idx").on(t.accountKey, t.updatedAt).where(sql`${t.provider} = 'binance' and ${t.trade} is not null`),
    uuidCheck("imported_entries_id_uuid", t.id),
    uuidCheck("imported_entries_transfer_id_uuid", t.transferId),
    uuidCheck("imported_entries_twin_cash_flow_id_uuid", t.twinCashFlowId),
    isoDateCheck("imported_entries_occurred_on_iso_date", t.occurredOn),
    decimalCheck("imported_entries_amount_decimal", t.amount),
    decimalCheck("imported_entries_realized_pnl_decimal", t.realizedPnl),
    lengthCheck("imported_entries_currency_length", t.currency, 30),
    jsonCheck("imported_entries_trade_json", t.trade),
    integerCheck("imported_entries_category_id_integer", t.categoryId),
    integerCheck("imported_entries_ai_attempted_at_timestamp", t.aiAttemptedAt),
    ...timestampChecks("imported_entries", t),
    check("imported_entries_provider", sql`${t.provider} in ('wise', 'binance', 'ibkr', 'maribank', 'hyperliquid', 'gotyme')`),
    check("imported_entries_kind", sql`${t.kind} in ('payment','transfer','reward','dividend','interest','fee','tax','trade','other')`),
    check("imported_entries_status", sql`${t.status} in ('pending','posted','ignored','transfer','reviewed')`),
    check("imported_entries_categorized_by", sql`${t.categorizedBy} is null or ${t.categorizedBy} in ('rule','ai','manual')`),
    check("imported_entries_ai_suggestion", sql`${t.aiSuggestion} is null or ${t.aiSuggestion} in ('post','transfer','investment','ignore')`),
  ],
);

/** One durable cursor per Binance account and stream. No credentials are stored here. */
export const investmentSyncs = sqliteTable(
  "investment_syncs",
  {
    id: uuidPk(),
    accountKey: text("account_key").notNull(),
    scope: text("scope").notNull(),
    fromDate: text("from_date").notNull(),
    toDate: text("to_date").notNull(),
    cursor: text("cursor").notNull(),
    completedAt: timestampMs("completed_at"),
    lastSyncedAt: timestampMs("last_synced_at"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    error: text("error"),
    lease: text("lease"),
    leaseExpiresAt: timestampMs("lease_expires_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("investment_syncs_account_scope_unique").on(t.accountKey, t.scope),
    uuidCheck("investment_syncs_id_uuid", t.id),
    uuidCheck("investment_syncs_lease_uuid", t.lease),
    isoDateCheck("investment_syncs_from_date_iso_date", t.fromDate),
    isoDateCheck("investment_syncs_to_date_iso_date", t.toDate),
    integerCheck("investment_syncs_completed_at_timestamp", t.completedAt),
    integerCheck("investment_syncs_last_synced_at_timestamp", t.lastSyncedAt),
    booleanCheck("investment_syncs_enabled_boolean", t.enabled),
    integerCheck("investment_syncs_lease_expires_at_timestamp", t.leaseExpiresAt),
    ...timestampChecks("investment_syncs", t),
  ],
);

/** Report ranges are evidence of an import, not proof that an entire account history is complete. */
export const investmentReports = sqliteTable(
  "investment_reports",
  {
    id: uuidPk(),
    provider: text("provider").$type<Provider>().notNull(),
    fileHash: text("file_hash").notNull(),
    accounts: text("accounts", { mode: "json" }).$type<string[]>().notNull(),
    fromDate: text("from_date").notNull(),
    toDate: text("to_date").notNull(),
    entries: integer("entries").notNull(),
    createdAt: timestampMs("created_at").notNull().default(epochMsNow()),
  },
  (t) => [
    uniqueIndex("investment_reports_file_unique").on(t.provider, t.fileHash),
    uuidCheck("investment_reports_id_uuid", t.id),
    jsonCheck("investment_reports_accounts_json", t.accounts),
    isoDateCheck("investment_reports_from_date_iso_date", t.fromDate),
    isoDateCheck("investment_reports_to_date_iso_date", t.toDate),
    integerCheck("investment_reports_entries_integer", t.entries),
    integerCheck("investment_reports_created_at_timestamp", t.createdAt),
  ],
);

export const categoryRules = sqliteTable(
  "category_rules",
  {
    id: uuidPk(),
    contains: text("contains").notNull(),
    provider: text("provider").$type<Provider>(),
    kind: cashFlowKindEnum("kind").notNull(),
    categoryId: integer("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
    autoPost: integer("auto_post", { mode: "boolean" }).notNull().default(false),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uuidCheck("category_rules_id_uuid", t.id),
    enumCheck("category_rules_kind_enum", t.kind, CASH_FLOW_KINDS),
    integerCheck("category_rules_category_id_integer", t.categoryId),
    booleanCheck("category_rules_auto_post_boolean", t.autoPost),
    booleanCheck("category_rules_enabled_boolean", t.enabled),
    ...timestampChecks("category_rules", t),
  ],
);

/** Cached per-pair Spot FIFO. `asOf` is "" for all imported fills, or a balance snapshot time. */
export const spotFifo = sqliteTable(
  "spot_fifo",
  {
    accountKey: text("account_key").notNull(),
    asOf: text("as_of").notNull(),
    symbol: text("symbol").notNull(),
    baseAsset: text("base_asset").notNull(),
    quoteAsset: text("quote_asset").notNull(),
    bought: real("bought").notNull(),
    sold: real("sold").notNull(),
    remaining: real("remaining").notNull(),
    cost: real("cost").notNull(),
    realized: real("realized").notNull(),
    unmatched: integer("unmatched").notNull(),
    externalFees: integer("external_fees").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.accountKey, t.asOf, t.symbol] }),
    integerCheck("spot_fifo_unmatched_integer", t.unmatched),
    integerCheck("spot_fifo_external_fees_integer", t.externalFees),
  ],
);

/** Signature of the trade rows a FIFO cache was built from, so a page can tell when to rebuild. */
export const spotFifoMeta = sqliteTable(
  "spot_fifo_meta",
  {
    accountKey: text("account_key").notNull(),
    asOf: text("as_of").notNull(),
    sourceCount: integer("source_count").notNull(),
    sourceHash: text("source_hash").notNull().default(""),
    ignoredBases: text("ignored_bases", { mode: "json" }).$type<string[]>().notNull(),
    paymentAssets: text("payment_assets", { mode: "json" }).$type<string[]>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.accountKey, t.asOf] }),
    integerCheck("spot_fifo_meta_source_count_integer", t.sourceCount),
    jsonCheck("spot_fifo_meta_ignored_bases_json", t.ignoredBases),
    jsonCheck("spot_fifo_meta_payment_assets_json", t.paymentAssets),
  ],
);

/** A month's own budget for a category, replacing its monthly default for that month only. */
export const categoryBudgets = sqliteTable(
  "category_budgets",
  {
    categoryId: integer("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
    /** YYYY-MM */
    month: text("month", { length: 7 }).notNull(),
    /** PHP; null means "no budget this month" even when the category has a default. */
    amount: money("amount"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.categoryId, t.month] }),
    integerCheck("category_budgets_category_id_integer", t.categoryId),
    decimalCheck("category_budgets_amount_decimal", t.amount, { precision: 14, scale: 2 }),
    ...timestampChecks("category_budgets", t),
    check(
      "category_budgets_month_format",
      sql`length(${t.month}) = 7 and substr(${t.month}, 5, 1) = '-' and length(${t.month}) - length(replace(${t.month}, '-', '')) = 1 and ${t.month} not glob '*[^0-9-]*' and cast(substr(${t.month}, 6, 2) as integer) between 1 and 12`,
    ),
    check("category_budgets_amount_nonnegative", sql`${t.amount} is null or cast(${t.amount} as numeric) >= 0`),
  ],
);

/** Something to save towards. Progress comes from live figures unless the measure is "manual". */
export const goals = sqliteTable(
  "goals",
  {
    id: uuidPk(),
    name: text("name").notNull(),
    measure: text("measure").$type<GoalMeasure>().notNull(),
    /** PHP, or a number of months for the emergency fund. */
    target: money("target").notNull(),
    /** PHP saved so far, for "manual" goals only. */
    saved: money("saved"),
    targetOn: text("target_on"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uuidCheck("goals_id_uuid", t.id),
    decimalCheck("goals_target_decimal", t.target, { precision: 14, scale: 2 }),
    decimalCheck("goals_saved_decimal", t.saved, { precision: 14, scale: 2 }),
    isoDateCheck("goals_target_on_iso_date", t.targetOn),
    booleanCheck("goals_archived_boolean", t.archived),
    integerCheck("goals_sort_order_integer", t.sortOrder),
    ...timestampChecks("goals", t),
    check("goals_measure", sql`${t.measure} in ('emergency_fund', 'net_worth', 'cash', 'investments', 'manual')`),
    check("goals_target_positive", sql`cast(${t.target} as numeric) > 0`),
    check("goals_saved_nonnegative", sql`${t.saved} is null or cast(${t.saved} as numeric) >= 0`),
  ],
);

/**
 * One row of admin-wide state. Session tokens carry the epoch they were issued in; bumping it signs
 * every device out ("Sign out everywhere"), which a stateless token can't do on its own.
 */
export const adminState = sqliteTable(
  "admin_state",
  {
    id: integer("id").primaryKey().default(1),
    sessionEpoch: integer("session_epoch").notNull().default(0),
    updatedAt: timestampMs("updated_at").notNull().default(epochMsNow()).$onUpdate(() => new Date()),
  },
  (t) => [
    check("admin_state_single_row", sql`${t.id} = 1`),
    integerCheck("admin_state_id_integer", t.id),
    integerCheck("admin_state_session_epoch_integer", t.sessionEpoch),
    integerCheck("admin_state_updated_at_timestamp", t.updatedAt),
  ],
);

/**
 * The Overview's AI feedback, newest first. `inputHash` is the digest of the facts it was written from,
 * so the daily run only pays for a new one when the numbers changed.
 */
export const aiSummaries = sqliteTable(
  "ai_summaries",
  {
    id: uuidPk(),
    model: text("model").notNull(),
    inputHash: text("input_hash").notNull(),
    summary: text("summary", { mode: "json" }).$type<FinanceSummary>().notNull(),
    createdAt: timestampMs("created_at").notNull().default(epochMsNow()),
  },
  (t) => [
    index("ai_summaries_created_at_idx").on(t.createdAt),
    uuidCheck("ai_summaries_id_uuid", t.id),
    jsonCheck("ai_summaries_summary_json", t.summary),
    integerCheck("ai_summaries_created_at_timestamp", t.createdAt),
  ],
);

/**
 * What each daily cron run did, step by step (status and time only: values and error messages can carry
 * amounts or prompts). Read for the "daily job" alert; runs older than 60 days are pruned by the job.
 */
export const dailyJobRuns = sqliteTable(
  "daily_job_runs",
  {
    id: uuidPk(),
    startedAt: timestampMs("started_at").notNull(),
    finishedAt: timestampMs("finished_at").notNull().default(epochMsNow()),
    steps: text("steps", { mode: "json" }).$type<Record<string, DailyStepRecord>>().notNull(),
  },
  (t) => [
    index("daily_job_runs_started_at_idx").on(t.startedAt),
    uuidCheck("daily_job_runs_id_uuid", t.id),
    jsonCheck("daily_job_runs_steps_json", t.steps),
    integerCheck("daily_job_runs_started_at_timestamp", t.startedAt),
    integerCheck("daily_job_runs_finished_at_timestamp", t.finishedAt),
  ],
);

/** An entry as it was before a payee was auto-sorted, so Undo can put it back. */
export interface AutoTaughtEntry { id: string; categoryId: number; notes: string | null; importCategoryId: number | null; categorizedBy: CategorizedBy | null; aiReason: string | null }

/**
 * Payees the daily job filed on its own because the model kept guessing the same category, with what
 * it changed. Undo restores both the entries and the rule; an undone payee is never auto-sorted again.
 */
export const autoTaughtPayees = sqliteTable(
  "auto_taught_payees",
  {
    id: uuidPk(),
    payee: text("payee").notNull(),
    payeeKey: text("payee_key").notNull(),
    kind: cashFlowKindEnum("kind").notNull(),
    categoryId: integer("category_id").notNull().references(() => categories.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").references(() => categoryRules.id, { onDelete: "set null" }),
    /** The rule's settings before, when one already existed for this payee; null when this created it. */
    ruleBefore: text("rule_before", { mode: "json" }).$type<{ categoryId: number; enabled: boolean; autoPost: boolean } | null>(),
    entriesBefore: text("entries_before", { mode: "json" }).$type<AutoTaughtEntry[]>().notNull(),
    createdAt: timestampMs("created_at").notNull().default(epochMsNow()),
    undoneAt: timestampMs("undone_at"),
  },
  (t) => [
    index("auto_taught_payees_key_idx").on(t.payeeKey, t.kind),
    uuidCheck("auto_taught_payees_id_uuid", t.id),
    uuidCheck("auto_taught_payees_rule_id_uuid", t.ruleId),
    enumCheck("auto_taught_payees_kind_enum", t.kind, CASH_FLOW_KINDS),
    integerCheck("auto_taught_payees_category_id_integer", t.categoryId),
    jsonCheck("auto_taught_payees_rule_before_json", t.ruleBefore),
    jsonCheck("auto_taught_payees_entries_before_json", t.entriesBefore),
    integerCheck("auto_taught_payees_created_at_timestamp", t.createdAt),
    integerCheck("auto_taught_payees_undone_at_timestamp", t.undoneAt),
  ],
);

/** Alert content is derived from current data; only dismissals need persistence. */
export const notificationDismissals = sqliteTable(
  "notification_dismissals",
  {
    key: text("key").primaryKey(),
    dismissedAt: timestampMs("dismissed_at").notNull().default(epochMsNow()),
  },
  (t) => [integerCheck("notification_dismissals_dismissed_at_timestamp", t.dismissedAt)],
);

export type ImportedEntry = typeof importedEntries.$inferSelect;
export type CategoryRule = typeof categoryRules.$inferSelect;

export type Holding = typeof holdings.$inferSelect;
export type FxRate = typeof fxRates.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type CashFlow = typeof cashFlows.$inferSelect;
export type RecurringCashFlow = typeof recurringCashFlows.$inferSelect;
export type Liability = typeof liabilities.$inferSelect;
export type NetWorthSnapshot = typeof netWorthSnapshots.$inferSelect;
export type PortfolioSnapshot = typeof portfolioSnapshots.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type CategoryBudget = typeof categoryBudgets.$inferSelect;
