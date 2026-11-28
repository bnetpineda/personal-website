import { addDays, dayLabel, daysBetween, fullDayLabel } from "@/lib/finance/dates";
import { typesetSign } from "@/lib/finance/format";
import type { SpotTrade } from "@/lib/finance/imports/types";
import { entryKindLabel, entryStatusLabel } from "./labels";

/*
 * Portfolio's words and numbers for small screens: coin quantities rounded to what a person reads,
 * day headings for grouped lists, and brokers' statement text in plain case. Pure, so it's tested.
 */

const formats = new Map<string, Intl.NumberFormat>();
function format(key: string, options: Intl.NumberFormatOptions) {
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.NumberFormat("en-PH", options)));
  return f;
}

/*
 * One rule for small amounts on Holdings, Earnings and History (decision 13 of .mobile-ux/R5-SPEC.md): an amount worth
 * less than ₱50 at today's prices folds into one "N small …" row with its total, and the row says the threshold in the
 * page's currency ("under ₱50 each"). A page in US dollars (no peso rate) uses US$1. Without a price today an amount
 * is never small: it stays in view.
 */

/** The small-amount threshold in the page's currency. */
export function smallLimit(base: string): number {
  return base === "USD" ? 1 : 50;
}

/** Worth less than the threshold (by size, so a small loss or withdrawal counts too); null (no price) never is. */
export function isSmallAmount(value: number | null | undefined, base: string): boolean {
  return value != null && Number.isFinite(value) && Math.abs(value) < smallLimit(base);
}

/**
 * Rows split by that rule, order kept: the small ones fold only when there are two or more (folding one row into one
 * row saves nothing, and hides it).
 */
export function splitSmall<T>(rows: readonly T[], worth: (row: T) => number | null | undefined, base: string): { shown: T[]; small: T[] } {
  const small = rows.filter((row) => isSmallAmount(worth(row), base));
  if (small.length < 2) return { shown: [...rows], small: [] };
  return { shown: rows.filter((row) => !small.includes(row)), small };
}

/** The fold row's words for the threshold: "under ₱50 each". */
export function smallLabel(base: string): string {
  return `under ${format(`whole|${base}`, { style: "currency", currency: base, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(smallLimit(base))} each`;
}

/**
 * The window a return covers, if it can stand as a recent figure (decision 10 of .mobile-ux/R5-SPEC.md). Each account
 * brings its own window; the combined one runs from the earliest start to the latest end. Null when there is none, or
 * when even the latest ended more than `maxAgeDays` ago (accounts that stopped syncing): the page says "Not enough
 * recent data" instead of a figure for a few days weeks back. `partial`: an account's window ended that long ago (it
 * adds a stale stretch to the sum), or some accounts have none (`accounts` is how many there are).
 */
export function recentWindow(
  windows: readonly { from: string; to: string }[],
  today: string,
  { accounts = windows.length, maxAgeDays = 7 }: { accounts?: number; maxAgeDays?: number } = {}
): { from: string; to: string; partial: boolean } | null {
  if (!windows.length) return null;
  const to = windows.map((w) => w.to).sort().at(-1)!;
  if (daysBetween(to, today) > maxAgeDays) return null;
  const from = windows.map((w) => w.from).sort()[0];
  const partial = windows.length < accounts || windows.some((w) => daysBetween(w.to, today) > maxAgeDays);
  return { from, to, partial };
}

/**
 * A coin quantity at most six significant digits long (four below one), without ever rounding whole
 * units away: 4.58494, 0.0001234, 12,345.7, 1,234,567.
 */
export function formatUnits(value: number, { signed = false }: { signed?: boolean } = {}): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const abs = Math.abs(value);
  const signDisplay = signed ? "exceptZero" : "auto";
  if (abs < 1) return format(`s|${signed}`, { maximumSignificantDigits: 4, signDisplay }).format(value);
  const decimals = Math.max(0, 6 - (Math.floor(Math.log10(abs)) + 1));
  return format(`f|${decimals}|${signed}`, { maximumFractionDigits: decimals, signDisplay }).format(value);
}

/** Dollar-pegged coins read like dollars: two decimals, not six significant digits. */
const DOLLAR_COINS = new Set(["USDT", "USDC", "USDE", "FDUSD", "BUSD", "TUSD", "DAI", "USDH", "USD0", "PYUSD"]);

/** A coin amount with its unit: "−250.12 USDC", "0.0001234 HYPE"; a sign is a true minus, as on money (`typesetSign`). */
export function formatCoin(value: number, currency: string, { signed = false }: { signed?: boolean } = {}): string {
  const number = DOLLAR_COINS.has(currency.toUpperCase()) && Math.abs(value) >= 0.01
    ? format(`d|${signed}`, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: signed ? "exceptZero" : "auto" }).format(value)
    : formatUnits(value, { signed });
  return `${typesetSign(number)} ${currency}`;
}

/** "Today", "Yesterday", "Mon, Nov 2", or with the year once it isn't this one. */
export function dayHeading(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  return day.slice(0, 4) === today.slice(0, 4) ? dayLabel(day) : fullDayLabel(day);
}

/** Statement words that read better in lower case; anything else in capitals (a ticker, a code) stays. */
export const WORDS: ReadonlySet<string> = new Set(
  "ACCOUNT ACCRUAL ADJUSTMENT AND BALANCE BUY BY CAPITAL CASH CHOICE COMMISSION COMMISSIONS CREDIT DEBIT DEPOSIT DEPOSITS DISBURSEMENT DIVIDEND DIVIDENDS ELECTRONIC FEE FEES FOR FROM FUND FUNDS IN INCOME INITIATED INTEREST LIEU MONTHLY OF ON ORDINARY OTHER PAYMENT PER RECEIPT RECEIPTS RETURN REVERSAL SELL SHARE SHARES TAX TAXES THE TO TRANSFER TRANSFERS WITHDRAWAL WITHDRAWALS WITHHOLDING".split(" ")
);
/** A security's ISIN, as IBKR appends it to a symbol: "XYZ(US0000000001)". */
export const ISIN = /\s*\([A-Z]{2}[A-Z0-9]{9}\d\)/g;
const QUOTES = ["USDT", "USDC", "FDUSD", "BUSD", "TUSD", "USD", "EUR", "TRY", "BRL", "BTC", "ETH", "BNB"];

/** Text set in capitals, in sentence case; mixed-case text is left as written. */
export function plainCase(text: string): string {
  if (/[a-z]/.test(text) || !/[A-Z]{2}/.test(text)) return text;
  let first = true;
  return text.replace(/[A-Z][A-Z']*/g, (word) => {
    const common = WORDS.has(word);
    const out = common ? (first ? word[0] + word.slice(1).toLowerCase() : word.toLowerCase()) : word;
    first = false;
    return out;
  });
}

/** "SOLUSDT" → "SOL/USDT", when the quote coin is a known one. */
function pairLabel(symbol: string): string {
  const quote = QUOTES.find((q) => symbol.endsWith(q) && symbol.length > q.length);
  return quote ? `${symbol.slice(0, -quote.length)}/${quote}` : symbol;
}

export interface HistoryText {
  kind: string;
  status: string;
  description: string;
  trade?: SpotTrade | null;
  /** The entry's own currency: for a Hyperliquid fill, the coin its price is quoted in. */
  currency?: string;
}

/** A Hyperliquid fill as it is stored: "Buy 2.5 HYPE @ 40.125", "Open Long 0.5 BTC @ 65000". */
const FILL = /^([A-Z][A-Za-z >]*?) (\d[\d.]*) ([A-Za-z0-9/_.-]+) @ (\d[\d.]*)$/;

/**
 * A history entry's description as a person would write it: a fill with its size and its price in the coin it is
 * quoted in ("Buy 2.5 HYPE @ 40.125 USDC"), brokers' capitals in sentence case, ISINs and statement boilerplate
 * left out. The stored text stays the entry's full name (a tooltip and search still use it). Everything but the
 * fills is `statementTitle`, which the Overview's rows use too (displayTitle), so an entry has one name everywhere.
 */
export function historyTitle(e: HistoryText): string {
  const d = e.description.trim();
  if (e.trade) return `${e.trade.side === "BUY" ? "Buy" : "Sell"} ${formatUnits(e.trade.quantity)} ${e.trade.baseAsset} @ ${formatUnits(e.trade.price)} ${e.trade.quoteAsset}`;
  const m = e.kind === "trade" && e.currency ? FILL.exec(d) : null;
  if (m) return `${m[1]} ${formatUnits(Number(m[2]))} ${m[3]} @ ${formatUnits(Number(m[4]))} ${e.currency}`;
  return statementTitle(d);
}

/**
 * A broker's statement line (IBKR, Binance, Hyperliquid) as a title: their boilerplate in plain words
 * (`brokerPhrase`), otherwise their capitals in sentence case with tickers kept and ISINs left out.
 */
export function statementTitle(description: string): string {
  const d = description.replace(/\s+/g, " ").trim();
  return brokerPhrase(d) ?? plainCase(d.replace(ISIN, ""));
}

/**
 * Brokers' own wording in plain words: "Spot commission · BTCUSDT" → "Trade fee · BTC/USDT", an IBKR dividend
 * line → "XYZ dividend · USD 0.6125 a share", its withholding → "Tax on XYZ dividend". Null for anything else.
 */
export function brokerPhrase(d: string): string | null {
  let m = /^Spot commission · ([A-Z0-9_]+)$/.exec(d);
  if (m) return `Trade fee · ${pairLabel(m[1])}`;
  m = /^Earn (flexible|locked) · ([A-Z_]+)$/.exec(d);
  if (m) {
    const product = m[1] === "flexible" ? "Flexible" : "Locked";
    return m[2] === "BONUS" ? `${product} Earn bonus` : m[2] === "REALTIME" || m[2].endsWith("REWARD") ? `${product} Earn reward` : `${product} Earn · ${plainCase(m[2].replace(/_/g, " "))}`;
  }
  m = /^Binance (deposit|withdraw) · (.+)$/.exec(d);
  if (m) return `Binance ${m[1] === "withdraw" ? "withdrawal" : "deposit"} · ${m[2]}`;
  m = /^(BUY|SELL) ([A-Z0-9._ -]+)$/.exec(d);
  if (m) return `${m[1] === "BUY" ? "Buy" : "Sell"} ${m[2]}`;
  // IBKR: "XYZ(US…) CASH DIVIDEND USD 0.6125 PER SHARE (Ordinary Dividend)", and its withholding "… - US TAX".
  m = /^([A-Z0-9.\- ]+?)\([A-Z]{2}[A-Z0-9]{9}\d\)\s+(?:CASH DIVIDEND|PAYMENT IN LIEU OF DIVIDEND|CHOICE DIVIDEND)\s+([A-Z]{3})\s+([\d.]+)\s+PER SHARE(.*)$/.exec(d);
  if (m) return /\bTAX\b/.test(m[4]) ? `Tax on ${m[1]} dividend` : `${m[1]} dividend · ${m[2]} ${m[3]} a share`;
  return null;
}

/**
 * A row's meta line in the order every list uses ("category · account/source"): the kind, the status only when it
 * says something more ("Reviewed" is where investment activity normally ends up, and a transfer filed as a transfer
 * would say it twice), then the account (left out when empty: a title that already names it).
 */
export function historyMeta(e: { kind: string; status: string }, account: string): string {
  const kind = entryKindLabel(e.kind);
  const status = entryStatusLabel(e.status);
  return [kind, e.status !== "reviewed" && status !== kind ? status : null, account].filter(Boolean).join(" · ");
}

export interface FoldableEntry {
  id: string;
  provider: string;
  accountKey: string;
  externalId: string;
  kind: string;
}

/**
 * Each fill's fee folded into the fill's own row, so a list of trades isn't twice as long. Every importer files a
 * fill's fee under the fill's id plus ":fee" (Binance, Hyperliquid) or ":commission" (IBKR), so a fee goes with
 * exactly its fill, and only when that fill is in the same list (a fee whose fill is on another page, or filtered
 * out, keeps its own row). Returns the rows to show, in their order, and the fees folded into each fill (by its id).
 */
export function foldFees<T extends FoldableEntry>(entries: readonly T[]): { rows: T[]; fees: Map<string, T[]> } {
  const key = (e: { provider: string; accountKey: string }, externalId: string) => `${e.provider}|${e.accountKey}|${externalId}`;
  const fills = new Map(entries.filter((e) => e.kind === "trade").map((e) => [key(e, e.externalId), e]));
  const fees = new Map<string, T[]>();
  const folded = new Set<string>();
  for (const e of entries) {
    if (e.kind !== "fee") continue;
    const of = /^(.+):(?:fee|commission)$/.exec(e.externalId)?.[1];
    const fill = of ? fills.get(key(e, of)) : undefined;
    if (!fill) continue;
    fees.set(fill.id, [...(fees.get(fill.id) ?? []), e]);
    folded.add(e.id);
  }
  return { rows: entries.filter((e) => !folded.has(e.id)), fees };
}

/** Capitals that stay capitals in a fund's or company's name ("S&P 500 ETF"). */
const NAME_ACRONYMS = new Set("ADR AI ESG ETF ETN EU FTSE II III IV MSCI NYSE REIT UCITS UK US USA USD".split(" "));
/** A company's legal ending, which a short name leaves out ("Inc", "Corp"). */
const LEGAL = /(?:\s|-)+(?:INC|INCORPORATED|CORP|CORPORATION|CO|LTD|LIMITED|PLC|LLC|SA|NV|AG)\.?(?=$|\s|-)/g;

/**
 * What a holding is called on a phone: its ticker first, as History names the same instrument ("Buy ABC"), then a
 * short name when the broker gives one ("ABC · Example 500 ETF", "XYZ · Sample Holdings Class C"). Names that already
 * lead with the ticker ("XYZ · Staked", "USD cash") or are only the ticker ("XYZ") stay as they are. A broker's
 * capitals are put in title case (acronyms, tickers and numbers kept) and the company's legal ending is dropped.
 */
export function holdingName({ name, symbol }: { name: string; symbol: string }): string {
  const ticker = symbol.trim();
  const full = name.replace(/\s+/g, " ").trim();
  if (!ticker || !full || full === ticker || full.startsWith(`${ticker} `)) return full || ticker;
  return `${ticker} · ${shortName(full)}`;
}

/** "SAMPLE HOLDINGS INC-CL C" → "Sample Holdings Class C"; mixed-case names are left as written. */
function shortName(name: string): string {
  if (/[a-z]/.test(name)) return name;
  const tidy = name
    .replace(/(?:\s|-)+CL(?:ASS)?\.?\s+([A-Z])$/, " CLASS $1")
    .replace(LEGAL, "")
    .replace(/\s+/g, " ")
    .trim();
  return (tidy || name)
    .split(" ")
    .map((word) => (/[\d&]/.test(word) || NAME_ACRONYMS.has(word) || word.length === 1 ? word : word[0] + word.slice(1).toLowerCase()))
    .join(" ");
}
