import { describe, expect, test } from "bun:test";
import { clientIp, ipBucket } from "./lockout";

describe("clientIp", () => {
  test("cloudflare's header wins over a forged x-forwarded-for", () => {
    const headers = new Headers({
      "cf-connecting-ip": "198.51.100.20",
      "x-forwarded-for": "203.0.113.7, 198.51.100.20",
    });
    expect(clientIp(headers)).toBe("198.51.100.20");
  });

  test("an IPv6 address from cloudflare still goes through ipBucket", () => {
    const headers = new Headers({ "cf-connecting-ip": "2001:db8:85a3:12:1111:2222:3333:4444" });
    expect(ipBucket(clientIp(headers))).toBe("2001:db8:85a3:12::/64");
  });

  test("off cloudflare it falls back to the first x-forwarded-for entry, then x-real-ip", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  test("unknown when no address header is set", () => {
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(new Headers({ "cf-connecting-ip": "  ", "x-forwarded-for": "" }))).toBe("unknown");
  });
});
