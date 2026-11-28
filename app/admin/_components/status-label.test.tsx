import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StatusButton, StatusIcon, StatusLabel, StatusLine } from "./status-label";

describe("one look per account state", () => {
  test("the words pick their tier: failure red, stale amber, fine muted", () => {
    expect(renderToStaticMarkup(<StatusLabel>Sync failed</StatusLabel>)).toContain("font-medium text-destructive");
    expect(renderToStaticMarkup(<StatusLabel>Statement due</StatusLabel>)).toContain("font-medium text-warning-text");
    expect(renderToStaticMarkup(<StatusLabel>Out of date</StatusLabel>)).toContain("text-warning-text");
    const fine = renderToStaticMarkup(<StatusLabel>Up to date</StatusLabel>);
    expect(fine).toContain("text-muted-foreground");
    expect(fine).not.toContain("font-medium");
  });

  test("an icon and words, never a filled pill", () => {
    const html = renderToStaticMarkup(<StatusLabel>Sync failed</StatusLabel>);
    expect(html).toContain("<svg");
    expect(html).toContain("Sync failed");
    expect(html).not.toMatch(/bg-(destructive|warning)/);
  });

  test("as a link it goes where the state is fixed, with a full-size touch area and a full name", () => {
    const html = renderToStaticMarkup(<StatusLabel href="/admin/connections" name="Binance: Sync failed. Open Accounts">Sync failed</StatusLabel>);
    expect(html).toContain('href="/admin/connections"');
    expect(html).toContain('aria-label="Binance: Sync failed. Open Accounts"');
    expect(html).toContain("after:-inset-y-3");
  });

  test("a status line keeps what qualifies it plain, and its dot goes with it when it wraps", () => {
    const html = renderToStaticMarkup(<StatusLine status="Sync failed">66 days</StatusLine>);
    expect(html).toContain("Sync failed");
    expect(html).toContain('data-slot="meta-list"');
    expect(html.match(/data-slot="meta-item"/g)?.length).toBe(2);
    expect(html).toMatch(/·<\/span><span class="text-muted-foreground">66 days/);
    expect(renderToStaticMarkup(<StatusLine status="Up to date" />).match(/data-slot="meta-item"/g)?.length).toBe(1);
  });

  test("as a button (a popover's trigger) it keeps the look, with a chevron down and a full-size touch area", () => {
    const html = renderToStaticMarkup(<StatusButton aria-expanded={false}>Statement due</StatusButton>);
    expect(html).toMatch(/^<button type="button"/);
    expect(html).toContain("text-warning-text");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("lucide-chevron-down");
    expect(html).toContain("after:-inset-y-3");
  });

  test("the icon alone is named", () => {
    expect(renderToStaticMarkup(<StatusIcon tier="stale" label="Out of date" />)).toContain('aria-label="Out of date"');
  });
});
