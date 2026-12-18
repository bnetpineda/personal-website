import "server-only";
import { request as send } from "node:https";
import { ConnectionError } from "./types";

/**
 * Where Binance is read. Its firewall answers 403 to everything a Cloudflare Worker sends to api.binance.com or to
 * api1 through api4. api-gcp is another of the addresses Binance documents, with the same endpoints, and lets a Worker in.
 */
export const BINANCE_ORIGIN = "https://api-gcp.binance.com";
/** Names the app to the services it reads. A Worker adds no User-Agent of its own, and CoinGecko refuses a request without one. */
export const USER_AGENT = "PersonalFinanceDashboard/1.0";

const HOSTS = new Set([new URL(BINANCE_ORIGIN).hostname, "ndcdyn.interactivebrokers.com", "api.hyperliquid.xyz"]);
/** Hyperliquid's public read queries are POSTs. Nothing else may send a body, its /exchange endpoint included. */
const POST_URL = "https://api.hyperliquid.xyz/info";

/** Reads only: fixed hosts, no redirects, bounded time/body. URLs with tokens are never logged. */
/** `transport` is node:https in production; tests pass a fake to check the guards without the network. */
export function readText(url: URL, headers: Record<string, string> = {}, signal?: AbortSignal, body?: unknown, transport: typeof send = send): Promise<string> {
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname) || url.port || url.username || url.password || (body !== undefined && url.href !== POST_URL)) {
    throw new ConnectionError("Unsupported account API address.");
  }
  return new Promise((resolve, reject) => {
    const request = transport(url, {
      method: body === undefined ? "GET" : "POST",
      headers: { accept: "application/json, application/xml, text/plain", "User-Agent": USER_AGENT, ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
    }, (response) => {
      const status = response.statusCode ?? 0;
      if (status !== 200) {
        response.resume();
        const message = status === 401 || status === 403
          ? "Account access was denied. Check the credential, account eligibility, and allowed server IPs."
          : status === 429 || status === 418
            ? "The provider rate limit was reached. Wait a few minutes and retry."
            : status === 451
              ? "This provider is unavailable from the server's region."
              : `The account provider returned HTTP ${status}. Try again later.`;
        reject(new ConnectionError(message));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 8_000_000) {
          request.destroy();
          reject(new ConnectionError("The account report is too large. Use a single-day report."));
        } else chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      response.on("error", () => reject(new ConnectionError("The account response was interrupted. Try again.")));
    });
    request.on("error", () => reject(new ConnectionError("The account provider could not be reached in time. Try again.")));
    request.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

export async function readJson(url: URL, headers: Record<string, string> = {}, signal?: AbortSignal, body?: unknown): Promise<unknown> {
  try {
    return JSON.parse(await readText(url, headers, signal, body));
  } catch (error) {
    if (error instanceof ConnectionError) throw error;
    throw new ConnectionError("The account provider returned an unreadable response. Previous balances were kept.");
  }
}
