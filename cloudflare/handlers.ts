/*
 * The logic behind the custom Worker entry, kept free of generated files so it can be type-checked
 * and tested. worker.ts is only the thin glue around the OpenNext handler.
 */

const APEX_HOST = "bnetpineda.dev";
const CANONICAL_ORIGIN = "https://www.bnetpineda.dev";
const DAILY_CRON_URL = `${CANONICAL_ORIGIN}/api/cron/daily`;

/** The Worker's service binding to itself, which lets the cron call its own fetch handler. */
export type WorkerSelfReference = {
  fetch(input: string | Request, init?: RequestInit): Promise<Response>;
};

export type CronEnv = {
  CRON_SECRET?: string;
  WORKER_SELF_REFERENCE: WorkerSelfReference;
};

/** The Worker's binding to its static files. */
export type AssetsBinding = {
  fetch(input: string | Request, init?: RequestInit): Promise<Response>;
};

/** `wrangler dev` serves these over plain HTTP, and nothing else should be. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Vercel used to send the apex (`bnetpineda.dev`) to `www` with a 307, and plain HTTP to HTTPS with
 * a 308, on every request. Both hosts are attached to this Worker now, so the Worker does it itself.
 * "Always Use HTTPS" in the Cloudflare dashboard already redirects plain HTTP before the Worker runs.
 * This stays as the second lock, so the admin password can't travel in the clear if that is turned off.
 */
export function canonicalRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.host === APEX_HOST) return Response.redirect(`${CANONICAL_ORIGIN}${url.pathname}${url.search}`, 307);
  if (url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)) {
    url.protocol = "https:";
    return Response.redirect(url.href, 308);
  }
  return null;
}

/** Video files. `assets.run_worker_first` in wrangler.jsonc sends the same paths to the Worker first. */
const MEDIA_PATH = /\.(webm|mp4)$/i;

/**
 * The part of a file a `Range` header asks for, in a file of `size` bytes. Null means "send the
 * whole file": no header, a unit other than bytes, several ranges at once, or a malformed one.
 */
export function parseRange(header: string | null, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const match = header?.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (match[1] === "" && match[2] === "")) return null;
  if (match[1] === "") {
    // "-500" asks for the last 500 bytes.
    const length = Number(match[2]);
    if (length === 0 || size === 0) return "unsatisfiable";
    return { start: Math.max(0, size - length), end: size - 1 };
  }
  const start = Number(match[1]);
  if (start >= size) return "unsatisfiable";
  const end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  return end < start ? null : { start, end };
}

/**
 * Cloudflare's static file serving ignores `Range` and always sends the whole file. Safari asks for
 * a video in parts and does not play one that comes back whole, so video files are answered here:
 * the file is read through the assets binding and the requested part goes out as a 206.
 * Returns null when the request is not for a video file that exists, so the site answers it.
 */
export async function serveMedia(request: Request, assets: AssetsBinding): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!MEDIA_PATH.test(new URL(request.url).pathname)) return null;

  // Ask for the whole file whatever part the browser wanted. If-None-Match still applies.
  const forwarded = new Headers(request.headers);
  forwarded.delete("range");
  forwarded.delete("if-range");
  const asset = await assets.fetch(new Request(request.url, { method: "GET", headers: forwarded }));
  if (asset.status === 404) {
    await asset.body?.cancel();
    return null;
  }
  if (asset.status !== 200) return asset;

  const headers = new Headers(asset.headers);
  headers.set("Accept-Ranges", "bytes");
  const head = request.method === "HEAD";

  // If-Range holds the ETag of the copy the browser has part of. A different file is sent whole,
  // and so is a date: Cloudflare's files carry an ETag and no Last-Modified to compare a date with.
  const ifRange = request.headers.get("if-range");
  const wanted = ifRange !== null && ifRange !== asset.headers.get("etag") ? null : request.headers.get("range");
  if (wanted === null) {
    if (head) await asset.body?.cancel();
    return new Response(head ? null : asset.body, { status: 200, headers });
  }

  const bytes = await asset.arrayBuffer();
  const range = parseRange(wanted, bytes.byteLength);
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${bytes.byteLength}`);
    headers.delete("Content-Length");
    return new Response(null, { status: 416, headers });
  }
  if (range === null) {
    headers.set("Content-Length", String(bytes.byteLength));
    return new Response(head ? null : bytes, { status: 200, headers });
  }
  const part = bytes.slice(range.start, range.end + 1);
  headers.set("Content-Range", `bytes ${range.start}-${range.end}/${bytes.byteLength}`);
  headers.set("Content-Length", String(part.byteLength));
  return new Response(head ? null : part, { status: 206, headers });
}

/** What `next start` sends for a resized image: Next's default `images.minimumCacheTTL`, four hours. */
const IMAGE_CACHE_CONTROL = "public, max-age=14400, must-revalidate";

/**
 * The adapter's image handler sends Cache-Control only for images with a build hash in their name.
 * A photo from `public/` came back with none, so a browser fetched it, and the Worker resized it,
 * again on every view. Those responses get the header Next itself would send.
 */
export function withImageCaching(request: Request, response: Response): Response {
  if (new URL(request.url).pathname !== "/_next/image") return response;
  if (response.status !== 200 || response.headers.has("Cache-Control")) return response;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", IMAGE_CACHE_CONTROL);
  return new Response(response.body, { status: response.status, headers });
}

/**
 * Runs the daily finance job by calling the CRON_SECRET-protected route through the Worker's own
 * service binding, so the request is placed next to the database like the old Vercel function.
 * Throwing makes Cloudflare record the cron run as failed. Never log the secret or the response
 * body: the body describes personal finances.
 */
export async function runDailyCron(env: CronEnv): Promise<void> {
  const secret = env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET is not set");

  const response = await env.WORKER_SELF_REFERENCE.fetch(DAILY_CRON_URL, {
    method: "GET",
    headers: { Authorization: `Bearer ${secret}` },
  });

  // Release the response body without reading it, so the request is not left hanging.
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Daily cron answered ${response.status}`);
}
