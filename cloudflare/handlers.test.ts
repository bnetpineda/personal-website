import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { canonicalRedirect, parseRange, runDailyCron, serveMedia, withImageCaching, type AssetsBinding, type CronEnv } from "./handlers";

const SECRET = "test-cron-secret";

function mockEnv(respond: () => Promise<Response>, secret: string | undefined) {
  const calls: { input: string | Request; init: RequestInit | undefined }[] = [];
  const env: CronEnv = {
    CRON_SECRET: secret,
    WORKER_SELF_REFERENCE: {
      fetch(input, init) {
        calls.push({ input, init });
        return respond();
      },
    },
  };
  return { env, calls };
}

async function failure(env: CronEnv): Promise<Error> {
  try {
    await runDailyCron(env);
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected runDailyCron to throw");
}

describe("canonicalRedirect", () => {
  test("sends the apex to www with the same path and query, keeping 307 for GET and POST", () => {
    for (const method of ["GET", "POST"]) {
      const response = canonicalRedirect(new Request("https://bnetpineda.dev/admin/login?next=%2Fadmin&x=1", { method }));
      expect(response?.status).toBe(307);
      expect(response?.headers.get("location")).toBe("https://www.bnetpineda.dev/admin/login?next=%2Fadmin&x=1");
    }
  });

  test("leaves www, workers.dev and localhost alone", () => {
    for (const url of [
      "https://www.bnetpineda.dev/admin",
      "https://personal-website.example.workers.dev/",
      "http://localhost:8791/api/cron/daily",
      "http://127.0.0.1:8791/admin/login",
    ]) {
      expect(canonicalRedirect(new Request(url))).toBeNull();
    }
  });

  test("sends plain HTTP to HTTPS with a 308, keeping the host, path and query", () => {
    for (const method of ["GET", "POST"]) {
      const response = canonicalRedirect(new Request("http://personal-website.example.workers.dev/admin/login?next=%2Fadmin", { method }));
      expect(response?.status).toBe(308);
      expect(response?.headers.get("location")).toBe("https://personal-website.example.workers.dev/admin/login?next=%2Fadmin");
    }
    expect(canonicalRedirect(new Request("http://www.bnetpineda.dev/"))?.headers.get("location")).toBe("https://www.bnetpineda.dev/");
  });

  test("sends the apex over plain HTTP straight to HTTPS www", () => {
    const response = canonicalRedirect(new Request("http://bnetpineda.dev/resume.pdf"));
    expect(response?.status).toBe(307);
    expect(response?.headers.get("location")).toBe("https://www.bnetpineda.dev/resume.pdf");
  });
});

describe("parseRange", () => {
  test("reads the three forms a browser sends", () => {
    expect(parseRange("bytes=0-1", 1000)).toEqual({ start: 0, end: 1 });
    expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
    expect(parseRange("bytes=-200", 1000)).toEqual({ start: 800, end: 999 });
  });

  test("stops at the end of the file", () => {
    expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-5000", 1000)).toEqual({ start: 0, end: 999 });
  });

  test("says when the range starts past the end or asks for nothing", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=-0", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-", 0)).toBe("unsatisfiable");
  });

  test("means the whole file for no header, another unit, several ranges or nonsense", () => {
    for (const header of [null, "", "items=0-1", "bytes=0-1,5-9", "bytes=-", "bytes=5-2", "bytes=a-b"]) {
      expect(parseRange(header, 1000)).toBeNull();
    }
  });
});

describe("serveMedia", () => {
  const FILE = new Uint8Array(1000).map((_, i) => i % 251);
  const ETAG = '"abc123"';
  const videoUrl = "https://www.bnetpineda.dev/about-me/myweightlifting.webm";

  function assets(respond?: (request: Request) => Response) {
    const seen: Request[] = [];
    const binding: AssetsBinding = {
      async fetch(input) {
        const request = input as Request;
        seen.push(request);
        if (respond) return respond(request);
        return new Response(FILE, { headers: { "Content-Type": "video/webm", "Content-Length": String(FILE.length), ETag: ETAG, "X-Content-Type-Options": "nosniff" } });
      },
    };
    return { binding, seen };
  }

  const bytesOf = async (response: Response) => Array.from(new Uint8Array(await response.arrayBuffer()));

  test("sends the part a browser asks for with a 206", async () => {
    const { binding, seen } = assets();
    const response = await serveMedia(new Request(videoUrl, { headers: { Range: "bytes=100-199" } }), binding);
    expect(response?.status).toBe(206);
    expect(response?.headers.get("content-range")).toBe("bytes 100-199/1000");
    expect(response?.headers.get("content-length")).toBe("100");
    expect(response?.headers.get("accept-ranges")).toBe("bytes");
    expect(response?.headers.get("content-type")).toBe("video/webm");
    expect(response?.headers.get("etag")).toBe(ETAG);
    expect(response?.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await bytesOf(response!)).toEqual(Array.from(FILE.slice(100, 200)));
    // The file itself is always asked for whole.
    expect(seen).toHaveLength(1);
    expect(seen[0].headers.has("range")).toBe(false);
    expect(seen[0].method).toBe("GET");
  });

  test("answers Safari's first two-byte probe", async () => {
    const response = await serveMedia(new Request(videoUrl, { headers: { Range: "bytes=0-1" } }), assets().binding);
    expect(response?.status).toBe(206);
    expect(response?.headers.get("content-range")).toBe("bytes 0-1/1000");
    expect(await bytesOf(response!)).toEqual([0, 1]);
  });

  test("sends the whole file, marked as rangeable, when no part is asked for", async () => {
    const response = await serveMedia(new Request(videoUrl), assets().binding);
    expect(response?.status).toBe(200);
    expect(response?.headers.get("accept-ranges")).toBe("bytes");
    expect(response?.headers.has("content-range")).toBe(false);
    expect((await bytesOf(response!)).length).toBe(1000);
  });

  test("answers 416 for a range past the end", async () => {
    const response = await serveMedia(new Request(videoUrl, { headers: { Range: "bytes=5000-" } }), assets().binding);
    expect(response?.status).toBe(416);
    expect(response?.headers.get("content-range")).toBe("bytes */1000");
  });

  test("sends the whole file when If-Range names an older copy, and the part when it names this one", async () => {
    const stale = await serveMedia(new Request(videoUrl, { headers: { Range: "bytes=0-9", "If-Range": '"older"' } }), assets().binding);
    expect(stale?.status).toBe(200);
    expect((await bytesOf(stale!)).length).toBe(1000);

    const current = await serveMedia(new Request(videoUrl, { headers: { Range: "bytes=0-9", "If-Range": ETAG } }), assets().binding);
    expect(current?.status).toBe(206);
    expect((await bytesOf(current!)).length).toBe(10);

    // Cloudflare's files have no Last-Modified, so a date cannot be shown to name this copy.
    const dated = await serveMedia(new Request(videoUrl, { headers: { Range: "bytes=0-9", "If-Range": "Wed, 16 Dec 2026 00:00:00 GMT" } }), assets().binding);
    expect(dated?.status).toBe(200);
    expect((await bytesOf(dated!)).length).toBe(1000);
  });

  test("answers HEAD with the headers and no body", async () => {
    const response = await serveMedia(new Request(videoUrl, { method: "HEAD", headers: { Range: "bytes=0-99" } }), assets().binding);
    expect(response?.status).toBe(206);
    expect(response?.headers.get("content-range")).toBe("bytes 0-99/1000");
    expect((await bytesOf(response!)).length).toBe(0);
  });

  test("passes a 304 through and leaves a missing file to the site", async () => {
    const notModified = assets(() => new Response(null, { status: 304, headers: { ETag: ETAG } }));
    const response = await serveMedia(new Request(videoUrl, { headers: { "If-None-Match": ETAG, Range: "bytes=0-9" } }), notModified.binding);
    expect(response?.status).toBe(304);
    expect(notModified.seen[0].headers.get("if-none-match")).toBe(ETAG);

    const missing = assets(() => new Response("not found", { status: 404 }));
    expect(await serveMedia(new Request("https://www.bnetpineda.dev/about-me/gone.webm"), missing.binding)).toBeNull();
  });

  test("ignores other paths and other methods without touching the files", async () => {
    const { binding, seen } = assets();
    expect(await serveMedia(new Request("https://www.bnetpineda.dev/resume.pdf", { headers: { Range: "bytes=0-9" } }), binding)).toBeNull();
    expect(await serveMedia(new Request("https://www.bnetpineda.dev/admin"), binding)).toBeNull();
    expect(await serveMedia(new Request(videoUrl, { method: "POST" }), binding)).toBeNull();
    expect(seen).toHaveLength(0);
  });
});

describe("audio and video files in public/", () => {
  const root = path.join(import.meta.dir, "..");
  const config = Bun.JSONC.parse(fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8")) as { assets: { run_worker_first: string[] } };
  // Cloudflare reads a pattern as written, capitals included, and lets `*` cross "/".
  const literal = (text: string) => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const toRegExp = (glob: string) => new RegExp("^" + glob.split("*").map(literal).join(".*") + "$");
  const patterns = config.assets.run_worker_first;
  const workerFirst = patterns.filter((pattern) => !pattern.startsWith("!")).map(toRegExp);
  const assetsFirst = patterns.filter((pattern) => pattern.startsWith("!")).map((pattern) => toRegExp(pattern.slice(1)));
  const MEDIA = /\.(webm|mp4|m4v|mov|ogv|mp3|m4a|aac|ogg|oga|wav|flac)$/i;
  const files = (fs.readdirSync(path.join(root, "public"), { recursive: true }) as string[])
    .map((file) => `/${file.split(path.sep).join("/")}`)
    .filter((file) => MEDIA.test(file));

  test("every one goes to the Worker first and comes back in parts", async () => {
    expect(files.length).toBeGreaterThan(0);
    const sentWhole: string[] = [];
    for (const file of files) {
      const routed = workerFirst.some((pattern) => pattern.test(file)) && !assetsFirst.some((pattern) => pattern.test(file));
      const binding: AssetsBinding = { fetch: async () => new Response(new Uint8Array(10)) };
      const request = new Request(`https://www.bnetpineda.dev${encodeURI(file)}`, { headers: { Range: "bytes=0-1" } });
      const response = routed ? await serveMedia(request, binding) : null;
      if (response?.status !== 206) sentWhole.push(file);
    }
    // A file named here would be sent whole, and Safari would not play it. Give it a lower-case extension that
    // `assets.run_worker_first` in wrangler.jsonc and MEDIA_PATH in handlers.ts both list.
    expect(sentWhole).toEqual([]);
  });

  test("the check itself catches a capital extension and a kind the Worker does not answer", () => {
    expect(workerFirst.some((pattern) => pattern.test("/about-me/clip.webm"))).toBe(true);
    expect(workerFirst.some((pattern) => pattern.test("/about-me/CLIP.WEBM"))).toBe(false);
    expect(workerFirst.some((pattern) => pattern.test("/sounds/intro.mp3"))).toBe(false);
    expect(MEDIA.test("/about-me/CLIP.WEBM") && MEDIA.test("/sounds/intro.mp3")).toBe(true);
  });
});

describe("withImageCaching", () => {
  const imageUrl = "https://www.bnetpineda.dev/_next/image?url=%2Ftv%2Fchef-still.webp&w=640&q=75";
  const image = (init?: ResponseInit) => new Response("bytes", { headers: { "Content-Type": "image/webp", Vary: "Accept" }, ...init });

  test("gives a resized image without a cache header four hours in the browser, keeping its other headers and body", async () => {
    const response = withImageCaching(new Request(imageUrl), image());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=14400, must-revalidate");
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("vary")).toBe("Accept");
    expect(await response.text()).toBe("bytes");
  });

  test("keeps the cache header a build-hashed image already has", () => {
    const immutable = "public, max-age=315360000, immutable";
    const original = image({ headers: { "Content-Type": "image/webp", "Cache-Control": immutable } });
    const response = withImageCaching(new Request(imageUrl), original);
    expect(response).toBe(original);
    expect(response.headers.get("cache-control")).toBe(immutable);
  });

  test("leaves a failed image request and every other path as they are", () => {
    const failed = new Response('"url" parameter is not allowed', { status: 400 });
    expect(withImageCaching(new Request(imageUrl), failed)).toBe(failed);
    expect(failed.headers.has("cache-control")).toBe(false);

    for (const url of ["https://www.bnetpineda.dev/admin", "https://www.bnetpineda.dev/_next/image/extra", "https://www.bnetpineda.dev/"]) {
      const page = new Response("<html>");
      expect(withImageCaching(new Request(url), page)).toBe(page);
      expect(page.headers.has("cache-control")).toBe(false);
    }
  });
});

describe("runDailyCron", () => {
  test("calls the daily route through the service binding with the bearer secret", async () => {
    const { env, calls } = mockEnv(() => Promise.resolve(Response.json({ at: "now", steps: [] })), SECRET);
    await runDailyCron(env);
    expect(calls).toHaveLength(1);
    expect(calls[0].input).toBe("https://www.bnetpineda.dev/api/cron/daily");
    expect(calls[0].init?.method).toBe("GET");
    expect(new Headers(calls[0].init?.headers).get("authorization")).toBe(`Bearer ${SECRET}`);
  });

  test("throws without a secret and never calls fetch", async () => {
    for (const secret of [undefined, ""]) {
      const { env, calls } = mockEnv(() => Promise.resolve(new Response("ok")), secret);
      const error = await failure(env);
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toContain("CRON_SECRET");
      expect(calls).toHaveLength(0);
    }
  });

  test("throws with the status only on 401 and 500, never the secret or the body", async () => {
    for (const status of [401, 500]) {
      const body = "net worth 987654.32 at account 1234";
      const { env } = mockEnv(() => Promise.resolve(new Response(body, { status })), SECRET);
      const error = await failure(env);
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toBe(`Daily cron answered ${status}`);
      expect(error.message).not.toContain(SECRET);
      expect(error.message).not.toContain(body);
      expect(error.message).not.toContain("987654");
    }
  });

  test("resolves on a 200 and releases the response body", async () => {
    let cancelled = false;
    const body = new ReadableStream({
      pull(controller) {
        controller.enqueue(new TextEncoder().encode('{"steps":[]}'));
      },
      cancel() {
        cancelled = true;
      },
    });
    const { env } = mockEnv(() => Promise.resolve(new Response(body, { status: 200 })), SECRET);
    await runDailyCron(env);
    expect(cancelled).toBe(true);
  });
});
