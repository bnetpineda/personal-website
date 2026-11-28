import { payeeOf } from "@/lib/finance/payee";
import { brokerPhrase, statementTitle } from "./portfolio-format";

/*
 * What a row calls an imported entry: the bank's or broker's descriptor cleaned into a name a person would write,
 * the same on every page (the Overview's Activity and search, Bank activity, the entry sheets; History agrees through
 * `statementTitle`). Pure, so it's tested. The descriptor itself never changes: search uses it, and the entry's sheet
 * shows it ("Bank description"). Text the person typed is theirs: callers pass only imported descriptors.
 *
 *   "Card payment: ACME*STORE 12345678"         → "Acme Store", type "Card payment"
 *   "Card payment: Corner Cafe (12.50 USD)"     → "Corner Cafe", type "Card payment"
 *   "Received money from Jane Doe with reference 991" → "Received from Jane Doe"
 *   "Sent to J. D. CRUZ G-Xchange, Inc (GCash)" → "Sent to J. D. Cruz"
 *   "ABC(US0000000001) CASH DIVIDEND USD 0.5 PER SHARE (Ordinary Dividend)" → "ABC dividend · USD 0.5 a share"
 *   "QR payment"                                → "QR payment" (a channel with no payee stays as it is)
 */

export interface DisplayTitle {
  /** The cleaned name, for the row's title (it may still take two lines). */
  title: string;
  /** How it was paid, when the descriptor led with it ("Card payment"): the row's meta line says it instead. */
  type: string | null;
}

/** Sources whose descriptors are brokers' statement lines: History's titles, word for word. */
const BROKERS = new Set(["ibkr", "binance", "hyperliquid"]);

/** A card processor's prefix before the merchant ("GOOGLE *YouTube", "PAYPAL *SHOP", "SQ *CAFE"). */
const PROCESSOR = /^(?:GOOGLE|PAYPAL|SQ|SP|TST|PY|IZ|ZTL|SUMUP)\s?\*\s*(?=\S)/i;
/** A trailing note of the original amount ("(12.50 USD)"): the row shows amounts on their own. */
const AMOUNT_NOTE = /\s*\((?:[\d.,]+\s*[A-Z]{3}|[A-Z]{3}\s*[\d.,]+)\)$/;
/** A payment's kind written before a colon ("Card payment: …", "Top Up - Data: …"). */
const PREFIXED = /^([A-Za-z][A-Za-z ]{1,24}?)(?:\s+-\s+[A-Za-z ]{1,20})?:\s+(.+)$/;
/** A security's ISIN in brackets, anywhere. */
const ISIN = /\s*\([A-Z]{2}[A-Z0-9]{9}\d\)/g;

/** Capitals that stay capitals in a cleaned name. */
const ACRONYMS = new Set(
  "AI ATM BDO BIR BPI DFA EU HK ID II III IKEA IV LBC LLC LLP LRT LTO MRT NBI PH PLDT PNB QR RCBC SG SM SSS TV UAE UK USA VAT".split(" ")
);
/** Brands spelled their own way. */
const BRANDS = new Map(
  Object.entries({ GCASH: "GCash", GOTYME: "GoTyme", MARIBANK: "MariBank", SEABANK: "SeaBank", PAYPAL: "PayPal", YOUTUBE: "YouTube", OPENAI: "OpenAI", CHATGPT: "ChatGPT", IPHONE: "iPhone", ICLOUD: "iCloud" })
);
/** Small words that stay lower case inside a name ("Bank of the Isles"). */
const SMALL = new Set(["AN", "AND", "AT", "BY", "DE", "DEL", "FOR", "IN", "OF", "ON", "OR", "THE", "TO", "VIA"]);

/**
 * The name a row shows for an imported entry, and the kind of payment its descriptor led with. `source` is where it
 * came from (a provider id like "gotyme", or an entry's account like "IBKR"): a broker's line reads exactly as on
 * History.
 */
export function displayTitle(description: string, source?: string | null): DisplayTitle {
  const text = description.replace(/\s+/g, " ").trim();
  if (!text) return { title: description, type: null };
  const known = brokerPhrase(text);
  if (known) return { title: known, type: null };
  if (source && BROKERS.has(source.trim().toLowerCase())) return { title: statementTitle(text), type: null };

  // "Received from …" / "Sent to …": the direction stays; who, without the bank's rails, references and fee notes.
  const direction = /^(received|sent)(?: money)? (from|to) /i.exec(text);
  if (direction) {
    const who = tidy(payeeOf(text));
    const lead = direction[1].toLowerCase() === "received" ? "Received from" : "Sent to";
    return { title: who ? `${lead} ${who}` : tidy(text) || text, type: null };
  }

  const prefixed = PREFIXED.exec(text);
  if (prefixed) {
    const rest = tidy(prefixed[2].replace(AMOUNT_NOTE, ""));
    if (rest) return { title: rest, type: typeCase(prefixed[1].trim()) };
  }
  return { title: tidy(text) || text, type: null };
}

/** "Card Payment" / "CARD PAYMENT" → "Card payment"; acronyms stay ("QR payment"). */
function typeCase(text: string) {
  return text
    .split(" ")
    .map((word, i) => (ACRONYMS.has(word.toUpperCase()) && word === word.toUpperCase() ? word : i === 0 ? capitalize(word) : word.toLowerCase()))
    .join(" ");
}

/** A descriptor's words without processor marks, reference codes and shouting. Empty when nothing is left. */
function tidy(raw: string): string {
  // A lone asterisk separates a processor's parts ("ACME*STORE"); a run of them masks a name ("Ja**s"), so it stays.
  const s = raw.replace(ISIN, " ").replace(PROCESSOR, "").replace(/(?<!\*)\*(?!\*)/g, " ");
  const tokens = s.split(" ").filter(Boolean);
  const kept = tokens.filter((token, i) => !isReference(token, i === tokens.length - 1 && tokens.length > 2));
  // Nothing but a code: show the code as it is, rather than nothing.
  if (!kept.length) return tokens.join(" ");
  const words = kept.filter((token, i) => i === 0 || token.toLowerCase() !== kept[i - 1].toLowerCase());
  return recase(words.join(" ").replace(/^[\s,;:·–-]+|[\s,;:·–-]+$/g, ""));
}

/**
 * A reference code rather than a word: "#5A4A5AB1", a run of five or more digits ("US1066982371"), letters and
 * digits mixed six or more long ("P1A2B3C4"), a stray mark ("-."), and, at the end of a longer name, a short period
 * code ("01M"). Amounts ("1,250.00") aren't codes.
 */
function isReference(token: string, last: boolean): boolean {
  if (/^(?:[–-]\.|[.,;:*#]+)$/.test(token)) return true;
  if (/^#\w{3,}$/.test(token)) return true;
  if (/\d{5,}/.test(token)) return true;
  if (/^(?=(?:\D*\d){3})(?=.*[A-Za-z])[A-Za-z0-9]{6,}$/.test(token)) return true;
  return last && /^\d{1,3}[A-Za-z]$/.test(token);
}

/**
 * A descriptor in capitals throughout, in title case: small words lower case, acronyms and brands as they're
 * written, initials and masked letters ("RA**N" → "Ra**n") kept. Text with any lower case is left as written.
 */
function recase(text: string): string {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length < 2 || letters !== letters.toUpperCase()) return text;
  let first = true;
  return text.replace(/[A-Za-z][A-Za-z'’*]*/g, (word, offset: number) => {
    const isFirst = first;
    first = false;
    if (word.replace(/\*/g, "").length < 2) return word;
    const brand = BRANDS.get(word);
    if (brand) return brand;
    if (ACRONYMS.has(word)) return word;
    // A domain's ending ("SHOP.COM") reads in lower case.
    if (text[offset - 1] === ".") return word.toLowerCase();
    if (!isFirst && SMALL.has(word)) return word.toLowerCase();
    return capitalize(word);
  });
}

function capitalize(word: string) {
  return word[0].toUpperCase() + word.slice(1).toLowerCase();
}
