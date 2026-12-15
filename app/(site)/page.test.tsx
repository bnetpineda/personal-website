import { describe, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { SITE, SOCIAL_LINKS } from "@/lib/constants";
import { ABOUT_SLIDES } from "@/lib/data/about";
import { LIGHTPHRASE, PROJECTS } from "@/lib/data/projects";
import { buildUsageSnapshot } from "@/lib/usage/collect";
import manifest from "../manifest";
import * as usage from "./_components/usage";
import Home from "./page";

const now = Date.parse("2026-12-12T02:00:00Z");
const snapshot = buildUsageSnapshot({
  records: [], rates: {}, machineId: "test", machineLabel: "Test machine", timezone: "Asia/Manila", nowMs: now,
});
snapshot.windows["30d"].totals.processedTokens = 12_345_678_901;
snapshot.windows["30d"].totalCost = 4321.09;
snapshot.windows.all.totals.processedTokens = 30_000_000_000;
snapshot.windows.all.totalCost = 12345.67;

// The greeting's second line as read aloud, without its colour spans.
const roleLine = (html: string) => html.match(/<p class="tv-role">(.*?)<\/p>/)?.[1].replace(/<[^>]+>/g, "");

async function render(summary: usage.UsageSummary | null) {
  const loader = spyOn(usage, "getPortfolioUsage").mockResolvedValue(summary);
  try {
    return renderToStaticMarkup(await Home());
  } finally {
    loader.mockRestore();
  }
}

describe("public portfolio", () => {
  const summary = usage.summarizeUsage(snapshot, now);

  test("the Sunny logo doubles as the replay button and the app icon", async () => {
    const html = await render(summary);
    const header = html.match(/<header[^>]*>(.*?)<\/header>/)?.[1];
    expect(header).toContain('aria-label="Replay intro"');
    expect(header).toContain(`src="${SITE.icon}"`);
    expect(manifest().icons).toContainEqual({ src: SITE.icon, sizes: "192x192", type: "image/png" });
  });

  test("the clay animation is opt-in through the browser's motion preference", async () => {
    const html = await render(summary);
    const picture = html.match(/<picture[^>]*>(.*?)<\/picture>/)?.[1];
    expect(picture).toContain('media="(prefers-reduced-motion: no-preference)"');
    expect(picture).toContain('srcSet="/tv/sunny-wave.webp"');
    expect(picture).toContain('src="/tv/sunny.webp"');
  });

  test("the clay name has an accessible heading and a still before animation loads", async () => {
    const html = await render(summary);
    const heading = html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1];
    expect(heading).toContain(SITE.name);
    expect(heading).toContain('src="/tv/clay-name.webp"');
    expect(heading).toContain('aria-hidden="true"');
    expect(html).not.toContain("clay-name-motion.webp");
  });

  test("Home shows all-time tokens and the full estimated API cost in the initial HTML", async () => {
    const html = await render(summary);
    expect(roleLine(html)).toBe(`Ahhh yess, a ${SITE.role}`);
    expect(html).toContain("<h3>All time</h3>");
    expect(html).toContain("30B");
    expect(html).toContain("30,000,000,000 tokens processed");
    expect(html).toContain("Est. API cost");
    expect(html).toContain("$12,345.67");
    expect(html).not.toContain("$4,321.09");
    expect(html).toContain("Show usage for last 30 days");
    expect(html).toContain("Show usage for last 7 days");
    expect(html).not.toContain("Test machine");
  });

  test("the summaries keep token count and API cost paired, including real zero usage", () => {
    expect(summary.map(({ period, tokens, cost }) => [period, tokens, cost])).toEqual([
      ["All time", "30B", "$12,345.67"],
      ["Last 7 days", "0", "$0.00"],
      ["Last 30 days", "12.35B", "$4,321.09"],
    ]);
    expect(usage.summarizeUsage(snapshot, now + 172_800_000)[0].period).toBe("All through Dec 12");
  });

  test("a missing snapshot leaves the original greeting without suggesting zero spend", async () => {
    const html = await render(null);
    expect(html).toContain("Hello, world!");
    expect(roleLine(html)).toBe(`Ahhh yess, a ${SITE.role}`);
    expect(html).not.toContain("Est. API cost");
    expect(html).not.toContain("$0.00");
  });

  test("the recipe book includes each period's models, including unpriced tokens, without private metadata", async () => {
    const sample = structuredClone(snapshot);
    sample.windows.all.models = [
      { model: "claude-opus-5-5", provider: "claude", tokens: 1_234_567, cost: 3210.12, sessions: 47, share: 100 },
      { model: "gemini-pro-orchestrator-neon", provider: "antigravity", tokens: 735, cost: 0, sessions: 12, share: 0 },
    ];
    sample.windows["7d"].models = [
      { model: "gpt-6.3-astra", provider: "codex", tokens: 1090, cost: 2, sessions: 2, share: 100 },
      { model: "claude-fable-5-2", provider: "claude", tokens: 99, cost: 0.11, sessions: 1, share: 5 },
    ];
    const periods = usage.summarizeUsage(sample, now);
    expect(periods[0].models).toEqual([
      { model: "claude-opus-5-5", name: "Claude Opus 5.5", provider: "claude", tokens: "1.23M", exactTokens: "1,234,567", cost: "$3,210.12" },
      { model: "gemini-pro-orchestrator-neon", name: "Gemini Pro Orchestrator Neon", provider: "antigravity", tokens: "735", exactTokens: "735", cost: "$0.00" },
    ]);
    expect(periods[1].models.map((model) => model.name)).toEqual(["GPT-6.3 Astra", "Claude Fable 5.2"]);
    expect(periods[2].models).toEqual([]);
    expect(JSON.stringify(periods)).not.toMatch(/machine|sessions|daily/i);
    const html = await render(periods);
    expect(html).toContain("2 AI models");
    expect(html).toContain('data-variant="recipes"');
    expect(html).not.toMatch(/\/tv\/(chef-|cookbook-|clay-alphabet)/);
    expect(await render(summary)).not.toContain('data-variant="recipes"');
  });

  test("the channel keys share the moving TV face with the screen and power switch", async () => {
    const html = await render(summary);
    const face = html.split('class="tv-face"')[1]?.split('class="tv-badge"')[0];
    expect(face).toContain('aria-label="TV channels"');
    expect(face).toContain('class="tv-glass"');
    expect(face).toContain('aria-label="Turn TV off"');
    expect(face?.match(/role="tab"/g)).toHaveLength(4);
    expect(html.match(/role="tablist"/g)).toHaveLength(1);
  });

  test("the four channels expose just one project and no stack section", async () => {
    const html = await render(summary);
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html.match(/role="tabpanel"/g)).toHaveLength(4);
    expect(html).toContain(`href="${LIGHTPHRASE.demo}"`);
    for (const project of PROJECTS) {
      if (project !== LIGHTPHRASE) expect(html).not.toContain(project.title);
    }
    expect(html).not.toMatch(/id="(?:skills|stack)"|Tech stack/i);
  });

  test("the channel keys are direct links when scripts are disabled", async () => {
    const html = await render(summary);
    expect(html).toContain(`href="${SITE.resume}"`);
    expect(html).toContain('aria-label="Turn TV off"');
    const fallback = html.match(/<noscript>(.*?)<\/noscript>/)?.[1];
    expect(fallback).toContain('aria-label="TV links"');
    expect(fallback?.match(/<a /g)).toHaveLength(4);
    expect(fallback).toContain(`href="${LIGHTPHRASE.demo}"`);
    expect(fallback).toContain(`href="mailto:${SITE.email}"`);
    const linkedin = SOCIAL_LINKS.find(({ platform }) => platform === "linkedin");
    expect(fallback).toContain(`href="${linkedin?.href}"`);
  });

  test("About brings back the personal photos and clips, loading only the one on screen", async () => {
    const html = await render(summary);
    const start = html.search(/id="[^"]*-content-about"/);
    const about = html.slice(start, html.indexOf('role="tabpanel"', start));
    expect(about).toContain("When I’m AFK");
    const [first] = ABOUT_SLIDES;
    expect(about).toContain(`alt="${first.alt}"`);
    expect(about).toContain(encodeURIComponent(first.image));
    expect(about).toContain('loading="lazy"');
    expect(about).toContain(first.title);
    expect(about).toContain(`1 / ${ABOUT_SLIDES.length}`);
    expect(about).toContain('aria-label="Next photo"');
    // Clips start from their posters once the channel is open, never with the page.
    expect(html).not.toMatch(/<video|\.webm/);
    for (const slide of ABOUT_SLIDES) {
      expect(existsSync(`public${slide.image}`)).toBe(true);
      if (slide.video) expect(existsSync(`public${slide.video}`)).toBe(true);
    }
    expect(ABOUT_SLIDES.filter((slide) => slide.video)).toHaveLength(2);
  });
});
