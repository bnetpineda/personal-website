import type { Metadata, Viewport } from "next";
import { Archivo_Black, Work_Sans, Space_Mono } from "next/font/google";
import localFont from "next/font/local";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const archivoBlack = Archivo_Black({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-head",
  display: "swap",
});

const workSans = Work_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

/*
 * The peso sign alone (U+20B1), cut from Work Sans (SIL OFL). Space Mono's own ₱ is drawn at x-height and
 * Archivo Black has none (a light system glyph stood in), so amounts showed a small, faint sign beside full
 * digits. These faces come first in the mono and display stacks (globals.css) and cover only that character:
 * `pesoSign` follows the text's weight, `pesoSignHeavy` is a heavy cut that matches Archivo Black's digits.
 */
const pesoSign = localFont({
  src: "./fonts/peso-sign.woff2",
  weight: "100 900",
  variable: "--font-peso",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+20B1" }],
});

const pesoSignHeavy = localFont({
  src: "./fonts/peso-sign-heavy.woff2",
  weight: "100 900",
  variable: "--font-peso-heavy",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+20B1" }],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://bnetpineda.dev";

const description =
  "Full-Stack Developer in Angeles City, Pampanga, PH — React, Next.js, Node, TypeScript, React Native. Building clean, performant code that endures.";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2EFE4" },
    { media: "(prefers-color-scheme: dark)", color: "#17160f" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Mark Bennett Pineda | Full Stack Developer",
    template: "%s | Mark Bennett Pineda",
  },
  description,
  alternates: {
    canonical: "/",
  },
  keywords: [
    "Mark Bennett Pineda",
    "bnetpineda",
    "Full-Stack Developer",
    "Full-Stack Developer Philippines",
    "React Developer",
    "Next.js Developer",
    "Node.js Developer",
    "React Native",
    "TypeScript",
    "Supabase",
    "Web Developer",
    "Angeles City",
    "Pampanga",
    "Philippines",
  ],
  authors: [{ name: "Mark Bennett Pineda", url: siteUrl }],
  creator: "Mark Bennett Pineda",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteUrl,
    siteName: "Mark Bennett Pineda | Full Stack Developer",
    title: "Mark Bennett Pineda | Full Stack Developer",
    description,
  },
  twitter: {
    card: "summary_large_image",
    title: "Mark Bennett Pineda | Full Stack Developer",
    description,
    creator: "@its_pandesal",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: "/icon.svg",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Mark Bennett Pineda",
  alternateName: "bnetpineda",
  url: siteUrl,
  image: `${siteUrl}/opengraph-image`,
  email: "mailto:markbennettpineda@gmail.com",
  jobTitle: "Full-Stack Developer",
  description,
  sameAs: [
    "https://github.com/bnetpineda",
    "https://www.linkedin.com/in/mark-bennett-pineda-2b413927b/",
    "https://twitter.com/its_pandesal",
  ],
  knowsAbout: [
    "React",
    "Next.js",
    "Node.js",
    "TypeScript",
    "JavaScript",
    "React Native",
    "Supabase",
    "PostgreSQL",
    "AWS",
    "Tailwind CSS",
    "Web Development",
  ],
  alumniOf: {
    "@type": "CollegeOrUniversity",
    name: "City College of Angeles",
  },
  address: {
    "@type": "PostalAddress",
    addressLocality: "Angeles City",
    addressRegion: "Pampanga",
    addressCountry: "PH",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className={`${archivoBlack.variable} ${workSans.variable} ${spaceMono.variable} ${pesoSign.variable} ${pesoSignHeavy.variable}`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
