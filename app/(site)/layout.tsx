import type { Metadata, Viewport } from "next";
import { SITE } from "@/lib/constants";
import { DM_Sans, Jersey_10, Lobster } from "next/font/google";

const sans = DM_Sans({ subsets: ["latin"], variable: "--font-studio" });
const pixel = Jersey_10({ subsets: ["latin"], weight: "400", variable: "--font-pixel" });
const badge = Lobster({ subsets: ["latin"], weight: "400", variable: "--font-badge" });

export const metadata: Metadata = {
  icons: { icon: SITE.icon, apple: SITE.icon },
};

export const viewport: Viewport = { themeColor: SITE.themeColor };

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${sans.variable} ${pixel.variable} ${badge.variable}`}>
      <div className="portfolio" data-portfolio="">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
        >
          Skip to content
        </a>
        {children}
      </div>
    </div>
  );
}
