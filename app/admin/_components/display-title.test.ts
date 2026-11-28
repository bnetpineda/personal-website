import { describe, expect, test } from "bun:test";
import { displayTitle } from "./display-title";
import { historyTitle } from "./portfolio-format";

const title = (description: string, source?: string) => displayTitle(description, source).title;

describe("clean titles for imported entries", () => {
  test("a processor prefix leaves the title for the meta line, with reference codes and asterisks", () => {
    expect(displayTitle("Card payment: ACME*STORE 12345678")).toEqual({ title: "Acme Store", type: "Card payment" });
    expect(displayTitle("Card payment: NORTHWIND *XY9876543210")).toEqual({ title: "Northwind", type: "Card payment" });
    expect(displayTitle("CARD PAYMENT: CORNER CAFE")).toEqual({ title: "Corner Cafe", type: "Card payment" });
    expect(displayTitle("Card Payment: Grove Market")).toEqual({ title: "Grove Market", type: "Card payment" });
    expect(displayTitle("Top Up - Data: Fast Surf 30")).toEqual({ title: "Fast Surf 30", type: "Top up" });
  });

  test("a card processor in front of the merchant goes, and a trailing period code", () => {
    expect(title("Card payment: GOOGLE *GOOGLE*CLOUDBOX 01M")).toBe("Google Cloudbox");
    expect(title("Card payment: GOOGLE *Puzzle Club")).toBe("Puzzle Club");
    expect(title("Card payment: PAYPAL *TOYSHOP")).toBe("Toyshop");
    expect(title("Card payment: ACME* NORTHWIND")).toBe("Acme Northwind");
  });

  test("the original amount a bank adds in brackets is left to the amount column", () => {
    expect(displayTitle("Card payment: Corner Cafe (12.50 USD)")).toEqual({ title: "Corner Cafe", type: "Card payment" });
  });

  test("money sent or received keeps its direction, without the bank's rails, references and fee notes", () => {
    expect(title("Received money from Jane Doe with reference 991")).toBe("Received from Jane Doe");
    expect(title("Received from Jane Doe")).toBe("Received from Jane Doe");
    expect(title("Sent to J. D. CRUZ G-Xchange, Inc (GCash)")).toBe("Sent to J. D. Cruz");
    expect(title("Received from A. B. LENDING Bizmoto Wallet")).toBe("Received from A. B. Lending");
    expect(title("Received from Q. R. S. -. DIS12345678901234 Netbank")).toBe("Received from Q. R. S.");
    expect(title("Sent to BOXCO* #5A4A5AB1")).toBe("Sent to Boxco");
    expect(title("Sent money to Jo**n Sm**h K. (fee: 12.50 PHP)")).toBe("Sent to Jo**n Sm**h K.");
  });

  test("capitals become title case: small words lower, acronyms and brands as written, masked letters kept", () => {
    expect(title("PAYMENT TO THE CORNER STORE")).toBe("Payment to the Corner Store");
    expect(title("GCASH CASH IN")).toBe("GCash Cash in");
    expect(title("BDO ATM WITHDRAWAL")).toBe("BDO ATM Withdrawal");
    expect(title("Sent to JA**S DO**E M.")).toBe("Sent to Ja**s Do**e M.");
    expect(title("SHOP.COM ORDER")).toBe("Shop.com Order");
  });

  test("text in mixed case, channels without a payee and amounts stay as they are", () => {
    expect(displayTitle("QR payment")).toEqual({ title: "QR payment", type: null });
    expect(title("Outbound interbank transfer")).toBe("Outbound interbank transfer");
    expect(title("Refund for card payment")).toBe("Refund for card payment");
    expect(title("Converted 1,250.00 USD to 70,000.00 PHP")).toBe("Converted 1,250.00 USD to 70,000.00 PHP");
    expect(title("Bank transfer fee")).toBe("Bank transfer fee");
    expect(title("  Bank   transfer fee ")).toBe("Bank transfer fee");
  });

  test("a descriptor that is only a code keeps it rather than going blank", () => {
    expect(title("Card payment: 123456789")).toBe("123456789");
    expect(title("#ABC123")).toBe("#ABC123");
  });
});

describe("a broker's entry has one name on every page", () => {
  const dividend = "ABC(US0000000001) CASH DIVIDEND USD 0.5 PER SHARE (Ordinary Dividend)";
  const tax = "ABC(US0000000001) CASH DIVIDEND USD 0.5 PER SHARE - US TAX";

  test("the Overview's title is History's", () => {
    for (const [description, kind, status] of [
      [dividend, "dividend", "posted"],
      [tax, "tax", "posted"],
      ["Trade commission · WXYZ", "fee", "posted"],
      ["CASH RECEIPTS / ELECTRONIC FUND TRANSFERS", "transfer", "transfer"],
      ["Spot commission · ABCUSDT", "fee", "reviewed"],
      ["Earn flexible · REALTIME", "reward", "reviewed"],
      ["BUY WXYZ", "trade", "reviewed"],
    ] as const) {
      expect(title(description, "IBKR")).toBe(historyTitle({ kind, status, description }));
    }
    expect(title(dividend)).toBe("ABC dividend · USD 0.5 a share");
    expect(title(tax, "ibkr")).toBe("Tax on ABC dividend");
  });

  test("tickers in a broker's line stay in capitals", () => {
    expect(title("Trade commission · WXYZ", "IBKR")).toBe("Trade commission · WXYZ");
    expect(title("Hyperliquid deposit · USDC", "hyperliquid")).toBe("Hyperliquid deposit · USDC");
  });
});
