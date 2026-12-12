import type { MetadataRoute } from "next";
import { SITE } from "@/lib/constants";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE.name} — ${SITE.role}`,
    short_name: "Mark Pineda",
    description: SITE.description,
    start_url: "/",
    display: "standalone",
    background_color: SITE.themeColor,
    theme_color: SITE.themeColor,
    icons: [
      { src: SITE.icon, sizes: "192x192", type: "image/png" },
      { src: "/tv/sunny-logo-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
