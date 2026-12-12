import type { Project } from "@/lib/types";

export const LIGHTPHRASE = {
  title: "LightPhrase",
  num: "01",
  role: "Desktop & Web",
  year: "2026",
  type: "AI · Productivity",
  description:
    "Desktop app that rewrites, translates, replies, and explains selected text in place across any app via a radial shortcut wheel.",
  tech: ["Electron", "React 19", "TypeScript", "Cloudflare Workers", "Cerebras"],
  image: "/lightphrase-images/rewrite-in-place.webp",
  isMobile: false,
  gallery: [
    "/lightphrase-images/rewrite-in-place.webp",
    "/lightphrase-images/site-home.webp",
    "/lightphrase-images/hero.webp",
    "/lightphrase-images/actions.webp",
    "/lightphrase-images/tones.webp",
    "/lightphrase-images/shortcut.webp",
  ],
  demo: "https://lightphrase.com",
} satisfies Project;

export const PROJECTS: readonly Project[] = [
  LIGHTPHRASE,
  {
    title: "Mason",
    num: "02",
    role: "Full-stack · Web",
    year: "2026",
    type: "CRM · AI",
    description:
      "Agency CRM covering the lead-to-client pipeline, AI proposal generation with branded PDFs, and automated cold outreach.",
    tech: ["TanStack Start", "React", "PostgreSQL", "Better Auth", "Tailwind CSS"],
    image: "/mason-images/crm-dashboard.webp",
    isMobile: false,
    gallery: [
      "/mason-images/crm-dashboard.webp",
      "/mason-images/crm-proposals.webp",
      "/mason-images/crm-proposal-new.webp",
      "/mason-images/crm-cold-emails.webp",
      "/mason-images/crm-cold-email-new.webp",
      "/mason-images/crm-cold-email-detail.webp",
      "/mason-images/crm-leads.webp",
      "/mason-images/crm-prospects.webp",
      "/mason-images/crm-clients.webp",
    ],
    demo: "https://mason.ph",
  },
  {
    title: "PawScan",
    num: "03",
    role: "Solo · Mobile",
    year: "2025",
    type: "AI · Health",
    description:
      "Mobile app that scans pet skin conditions with AI confidence scoring and connects owners with licensed vets.",
    tech: ["React Native", "Expo", "Supabase", "OpenAI", "NativeWind"],
    image: "/pawscan-images/Screenshot_20260102_021810_com_markbennettpineda_PawScan_MainActivity.webp",
    coverAlt: "/pawscan-images/Screenshot_20260102_021827_com_markbennettpineda_PawScan_MainActivity.webp",
    isMobile: true,
    gallery: [
      "/pawscan-images/Screenshot_20260102_021810_com_markbennettpineda_PawScan_MainActivity.webp",
      "/pawscan-images/Screenshot_20260102_021820_com_markbennettpineda_PawScan_MainActivity.webp",
      "/pawscan-images/Screenshot_20260102_021827_com_markbennettpineda_PawScan_MainActivity.webp",
      "/pawscan-images/Screenshot_20260102_021833_com_markbennettpineda_PawScan_MainActivity.webp",
      "/pawscan-images/Screenshot_20260102_021916_com_markbennettpineda_PawScan_MainActivity.webp",
      "/pawscan-images/Screenshot_20260102_021957_com_markbennettpineda_PawScan_MainActivity.webp",
      "/pawscan-images/Screenshot_20260102_022008_com_markbennettpineda_PawScan_MainActivity.webp",
      "/pawscan-images/Screenshot_20260102_022017_com_markbennettpineda_PawScan_MainActivity.webp",
    ],
    github: "https://github.com/bnetpineda/PawScan",
  },
] as const;
