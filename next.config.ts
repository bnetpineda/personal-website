import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { SITE_SECURITY_HEADERS } from "./lib/auth/csp";

const projectRoot = dirname(fileURLToPath(import.meta.url));
initOpenNextCloudflareForDev({ remoteBindings: false });

const nextConfig: NextConfig = {
  // Cloudflare runs several isolates of the server, and one does not hear what an admin changed through another.
  // So none of them keeps pages in its memory: a page that is made again comes from the shared R2 cache and database.
  cacheMaxMemorySize: 0,
  experimental: {
    serverActions: { bodySizeLimit: "3mb" },
    /*
     * Build from source every time. Next caches Turbopack's build work in .next/cache by default, and a restored
     * cache once shipped the previous app/globals.css with new code (its tokens and utilities were missing in
     * production). Builds start cold instead, so a stale cache can't do that again.
     */
    turbopackFileSystemCacheForBuild: false,
  },
  /* Pin the Turbopack workspace root to this project so CSS/module
     resolution doesn't walk up to the parent directory. */
  turbopack: {
    root: projectRoot,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "placehold.co",
      },
    ],
  },
  /* The private finance dashboard must never be framed, indexed, or leak its URL. */
  async headers() {
    return [
      // The admin's Content-Security-Policy is per request (a nonce), so proxy.ts sets it.
      { source: "/:path*", headers: SITE_SECURITY_HEADERS },
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
