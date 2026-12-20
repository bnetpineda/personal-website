import { chromium, type BrowserContext, type Locator, type Page } from "playwright-core";
import { getPlatformProxy } from "wrangler";
import { SignJWT } from "jose";
import { DEVICE, MOBILE_PAGES, mobileSourceHash, type MobileMeasurement, type MobilePage, type MobileTask, type PhonePage, type SheetMetrics } from "./mobile-ux";

/*
 * Pixel 10 probe for scripts/mobile-ux.ts. Drives the real admin in an emulated Pixel 10 (412x915 CSS px,
 * 2.625 DPR, touch, Chrome on Android) and records raw numbers plus screenshots for the judge panel.
 *
 *   bun --env-file=.env.local scripts/mobile-ux-probe.ts --base=http://127.0.0.1:3000
 *     --pages=overview,portfolio   only these pages, light mode, no tasks; prints them, writes nothing scored
 *     --out=.mobile-ux/mine        where screenshots (and a partial run's JSON) go
 *     --no-dark --no-flows --desktop (also 1440x900 screenshots, to check desktop didn't change)
 *
 * Sign-in: ADMIN_SESSION_TOKEN if set, otherwise a 2-hour session signed with ADMIN_SESSION_SECRET (the epoch is
 * read from the database, read only). Use it against your own local server.
 *
 * It never finishes a write: tasks open sheets and menus, type into a field and discard, follow links and
 * press Back. press() refuses any control whose name could save, sync, delete or upload. Screenshots show
 * real figures, so they stay out of git (.mobile-ux/) and out of anything shared.
 */

const args = new Map(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, "").split("="); return [k, v.join("=") || "true"] as const; }));
const BASE = (args.get("base") ?? process.env.MOBILE_UX_BASE ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const ROOT = new URL("../", import.meta.url);
const ONLY = args.get("pages")?.split(",").filter(Boolean) as MobilePage[] | undefined;
const FULL = !ONLY;
const OUT = args.get("out") ?? (FULL ? ".mobile-ux/shots" : `.mobile-ux/partial-${Date.now()}`);
const OUT_DIR = Bun.fileURLToPath(new URL(OUT.replace(/\/?$/, "/"), ROOT));
const WITH_DARK = !args.has("no-dark") && FULL;
const WITH_FLOWS = !args.has("no-flows") && FULL;
const SCREENS_SHOT = Number(args.get("screens") ?? 3);
const UA = "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
/** Names that could change data. The probe opens, types and discards; it never presses these. */
const WRITES = /\b(sync|delete|dismiss|disconnect|post|save|import|resume|pause|reconnect|submit|upload|restore|log ?out|sign out|refresh|skip|undo|confirm|apply|mark|pay|add expense|add income|add another|export|fetch)\b/i;

if (ONLY) for (const id of ONLY) if (!(id in MOBILE_PAGES)) throw new Error(`Unknown page "${id}". Pages: ${Object.keys(MOBILE_PAGES).join(", ")}`);

async function sessionToken() {
  if (process.env.ADMIN_SESSION_TOKEN) return process.env.ADMIN_SESSION_TOKEN.trim();
  const secret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (!secret || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(BASE).hostname)) {
    throw new Error("Set ADMIN_SESSION_TOKEN, or use --env-file=.env.local with a local server.");
  }
  const proxy = await getPlatformProxy<CloudflareEnv>({ remoteBindings: false, envFiles: [] });
  let epoch: number | null;
  try {
    epoch = await proxy.env.FINANCE_DB.prepare("select session_epoch from admin_state where id = 1")
      .first<number>("session_epoch");
  } finally {
    await proxy.dispose();
  }
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role: "admin", epoch: epoch ?? 0, auth_time: now })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("admin")
    .setIssuedAt(now)
    .setExpirationTime(now + 2 * 60 * 60)
    .sign(new TextEncoder().encode(secret));
}

const HIDE_DEV = "nextjs-portal{display:none!important}";

async function phoneContext(browser: Awaited<ReturnType<typeof chromium.launch>>, scheme: "light" | "dark", token: string) {
  const context = await browser.newContext({
    viewport: { width: DEVICE.width, height: DEVICE.height },
    screen: { width: DEVICE.width, height: DEVICE.screenHeight },
    deviceScaleFactor: DEVICE.dpr,
    isMobile: true,
    hasTouch: true,
    colorScheme: scheme,
    reducedMotion: "reduce",
    userAgent: UA,
    locale: "en-PH",
    timezoneId: "Asia/Manila",
  });
  await prepare(context, token);
  return context;
}

async function prepare(context: BrowserContext, token: string) {
  const host = new URL(BASE).hostname;
  await context.addCookies([{ name: "adm_session", value: token, domain: host, path: "/admin", httpOnly: true, sameSite: "Lax" }]);
  await context.addInitScript(() => {
    const w = window as unknown as { __mux: { cls: number } };
    w.__mux = { cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!entry.hadRecentInput) w.__mux.cls += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
  });
}

async function open(page: Page, path: string) {
  await page.goto(BASE + path, { waitUntil: "load", timeout: 120_000 });
  await page.locator("h1").first().waitFor({ state: "attached", timeout: 60_000 });
  await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(400);
}

/* ---------------------------------------------------------------- in-page measurement ---------------------------------------------------------------- */

/** Runs inside the page. Self-contained: no outer variables. */
function measureInPage() {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const sy = window.scrollY;
  const styleOf = new Map<Element, CSSStyleDeclaration>();
  const cs = (el: Element) => {
    let s = styleOf.get(el);
    if (!s) styleOf.set(el, (s = getComputedStyle(el)));
    return s;
  };
  const hiddenOf = new Map<Element, boolean>();
  const hidden = (el: Element | null): boolean => {
    if (!el) return false;
    const known = hiddenOf.get(el);
    if (known != null) return known;
    const s = cs(el);
    // sr-only text is clipped away (clip-path: inset(50%) or clip: rect(0 0 0 0)) until it gets focus.
    const clippedAway = s.clipPath === "inset(50%)" || /rect\(0px,? 0px,? 0px,? 0px\)/.test(s.clip);
    const result = s.display === "none" || s.visibility === "hidden" || s.opacity === "0" || clippedAway || hidden(el.parentElement);
    hiddenOf.set(el, result);
    return result;
  };
  const fixedOf = new Map<Element, boolean>();
  const inFixed = (el: Element | null): boolean => {
    if (!el || el === document.body) return false;
    const known = fixedOf.get(el);
    if (known != null) return known;
    const p = cs(el).position;
    const result = p === "fixed" || p === "sticky" || inFixed(el.parentElement);
    fixedOf.set(el, result);
    return result;
  };
  type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number; raw: DOMRect; clipped: boolean };
  const boxOf = new Map<Element, Box | null>();
  /** The part of an element left showing after ancestors that hide overflow, or null. */
  const visible = (el: Element): Box | null => {
    if (boxOf.has(el)) return boxOf.get(el)!;
    let result: Box | null = null;
    if (!hidden(el)) {
      const raw = el.getBoundingClientRect();
      if (raw.width >= 2 || raw.height >= 2) {
        let { left, top, right, bottom } = raw;
        for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
          const s = cs(e);
          if (s.overflowX !== "visible" || s.overflowY !== "visible") {
            const c = e.getBoundingClientRect();
            if (s.overflowX !== "visible") { left = Math.max(left, c.left); right = Math.min(right, c.right); }
            if (s.overflowY !== "visible") { top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom); }
          }
          if (s.position === "fixed") break;
        }
        if (right - left >= 1 && bottom - top >= 1)
          result = { left, top, right, bottom, width: right - left, height: bottom - top, raw, clipped: left > raw.left + 0.5 || right < raw.right - 0.5 || top > raw.top + 0.5 || bottom < raw.bottom - 0.5 };
      }
    }
    boxOf.set(el, result);
    return result;
  };

  // Colours, normalised through a canvas so color(), oklch() and color-mix() results all compare.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const colours = new Map<string, number[]>();
  const rgba = (css: string) => {
    let c = colours.get(css);
    if (!c) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0,0,0,0)";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      c = [d[0], d[1], d[2], d[3] / 255];
      colours.set(css, c);
    }
    return c;
  };
  const backgroundOf = new Map<Element, number[] | null>();
  const background = (el: Element): number[] | null => {
    if (backgroundOf.has(el)) return backgroundOf.get(el)!;
    const layers: number[][] = [];
    let unknown = false;
    for (let e: Element | null = el; e; e = e.parentElement) {
      const s = cs(e);
      if (s.backgroundImage && s.backgroundImage !== "none") { unknown = true; break; }
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] >= 0.999) break; }
    }
    let out: number[] | null = null;
    if (!unknown) {
      out = [255, 255, 255];
      for (let i = layers.length - 1; i >= 0; i--) {
        const [r, g, b, a] = layers[i];
        out = [r * a + out[0] * (1 - a), g * a + out[1] * (1 - a), b * a + out[2] * (1 - a)];
      }
    }
    backgroundOf.set(el, out);
    return out;
  };
  const opacity = (el: Element) => { let o = 1; for (let e: Element | null = el; e; e = e.parentElement) o *= Number(cs(e).opacity); return o; };
  const luminance = ([r, g, b]: number[]) => {
    const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrastOf = (el: Element) => {
    const bg = background(el);
    if (!bg) return null;
    const [r, g, b, a0] = rgba(cs(el).color);
    const a = a0 * opacity(el);
    const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
    const [l1, l2] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };

  const isBlock = (el: Element) => { const d = cs(el).display; return d !== "inline" && d !== "contents"; };
  const blockOf = (el: Element) => { let e: Element = el; while (e.parentElement && !isBlock(e)) e = e.parentElement; return e; };
  const name = (el: Element) => (el.getAttribute("aria-label") ?? (el as HTMLElement).innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ");
  /** For --verbose only (never saved: it can quote what's on screen). */
  const why: Record<string, string[]> = { clippedTables: [], wrappedGroups: [], wrappedControls: [], cutText: [], offscreen: [], overlaps: [], lowContrast: [], monoProse: [], longProse: [], squeezed: [], orphans: [] };
  const describe = (el: Element) => {
    const slot = el.getAttribute("data-slot");
    const label = name(el).slice(0, 28);
    const rect = el.getBoundingClientRect();
    return `${el.tagName.toLowerCase()}${slot ? `[${slot}]` : ""}${el.getAttribute("role") ? `(${el.getAttribute("role")})` : ""} "${label}" @${Math.round(rect.top + window.scrollY)}`;
  };

  /* ---- text: sizes, contrast, mono prose, long prose, squeezed columns ---- */
  const range = document.createRange();
  let textChars = 0, tinyChars = 0, contrastChars = 0, lowContrastChars = 0;
  const sizes = new Set<number>();
  const words = new Map<Element, number>();
  const monoWords = new Map<Element, number>();
  const lineTops = new Map<Element, Set<number>>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.nodeValue ?? "").trim();
    if (!text) continue;
    const el = n.parentElement;
    if (!el || el.closest("script,style,noscript,template,nextjs-portal,title")) continue;
    const box = visible(el);
    if (!box) continue;
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) continue;
    const s = cs(el);
    const size = parseFloat(s.fontSize);
    const chars = text.replace(/\s+/g, "").length;
    textChars += chars;
    sizes.add(Math.round(size * 2) / 2);
    if (size < 11.75) tinyChars += chars;
    if (!el.closest(":disabled,[aria-disabled=true],[data-disabled]")) {
      const ratio = contrastOf(el);
      if (ratio != null) {
        contrastChars += chars;
        const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5) - 0.02) { lowContrastChars += chars; why.lowContrast.push(`${describe(el)} ${ratio.toFixed(2)}:1`); }
      }
    }
    const count = (text.match(/[A-Za-z]{2,}/g) ?? []).length;
    const block = blockOf(el);
    words.set(block, (words.get(block) ?? 0) + count);
    if (/mono/i.test(s.fontFamily)) monoWords.set(block, (monoWords.get(block) ?? 0) + count);
    const tops = lineTops.get(block) ?? new Set<number>();
    for (const r of rects) tops.add(Math.round((r.top + sy) / (size * 0.6)));
    lineTops.set(block, tops);
  }
  let monoProse = 0, longProse = 0, squeezedText = 0;
  for (const [block, count] of monoWords) if (count > 8 && !block.closest("svg")) { monoProse++; why.monoProse.push(describe(block)); }
  for (const [block, count] of words) if (count > 40) { longProse++; why.longProse.push(describe(block)); }
  for (const [block, tops] of lineTops) {
    const box = visible(block);
    if (box && box.raw.width < 150 && tops.size >= 4 && (words.get(block) ?? 0) >= 6) { squeezedText++; why.squeezed.push(describe(block)); }
  }

  /* ---- tap targets ---- */
  const TARGET = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=checkbox], [role=switch], [role=radio], [role=menuitem], [role=option], [role=combobox], [role=slider], [tabindex]:not([tabindex="-1"])';
  type Target = { el: Element; box: Box; size: number; fixed: boolean };
  const targets: Target[] = [];
  for (const el of document.body.querySelectorAll(TARGET)) {
    if (el.matches(":disabled,[aria-disabled=true],[data-slot=scroll-area-viewport],[role=region],[role=tabpanel],[role=dialog],main") || el.closest("[inert],nextjs-portal")) continue;
    const box = visible(el);
    if (!box || (box.raw.width < 2 && box.raw.height < 2)) continue;
    // A link inside a sentence is exempt (WCAG 2.5.8): it can't grow without breaking the text.
    if (el.tagName === "A" && cs(el).display === "inline" && [...(el.parentElement?.childNodes ?? [])].some((c) => c !== el && c.nodeType === 3 && (c.nodeValue ?? "").trim())) continue;
    let { width, height } = box.raw;
    // A row whose button covers it with an ::after overlay is as big as the row.
    const after = getComputedStyle(el, "::after");
    if (after.content !== "none" && after.content !== "normal" && after.position === "absolute") {
      let holder: Element | null = el;
      while (holder && cs(holder).position === "static") holder = holder.parentElement;
      if (holder) {
        const c = holder.getBoundingClientRect();
        const px = (v: string) => (v === "auto" ? null : parseFloat(v));
        const [t, l, r, b] = [px(after.top), px(after.left), px(after.right), px(after.bottom)];
        if (t != null && l != null && r != null && b != null) {
          width = Math.max(width, c.width - l - r);
          height = Math.max(height, c.height - t - b);
        }
      }
    }
    targets.push({ el, box, size: Math.min(width, height), fixed: inFixed(el) });
  }
  let crowded = 0, overlaps = 0;
  for (let i = 0; i < targets.length; i++) {
    const a = targets[i];
    let near = false;
    for (let j = 0; j < targets.length; j++) {
      if (i === j) continue;
      const b = targets[j];
      if (a.el.contains(b.el) || b.el.contains(a.el) || a.fixed !== b.fixed) continue;
      const ix = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const iy = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (j > i && ix > 2 && iy > 2 && ix * iy > 16 && ix * iy > 0.1 * Math.min(a.box.width * a.box.height, b.box.width * b.box.height)) { overlaps++; why.overlaps.push(`${describe(a.el)} × ${describe(b.el)}`); }
      if (a.size < 43.5 && ix > -8 && iy > -8) near = true;
    }
    if (near) crowded++;
  }

  /* ---- layout integrity ---- */
  const overflowX = document.documentElement.scrollWidth > vw + 1;
  let offscreen = 0, cutText = 0, truncated = 0, wrappedControls = 0, wrappedGroups = 0, orphanCells = 0;
  const leaves = document.body.querySelectorAll("*");
  for (const el of leaves) {
    if (el.closest("nextjs-portal,svg")) continue;
    const hasText = [...el.childNodes].some((c) => c.nodeType === 3 && (c.nodeValue ?? "").trim());
    const box = hasText || el.matches(TARGET) || el.tagName === "IMG" ? visible(el) : null;
    if (!box) continue;
    if (!box.clipped && !inFixed(el) && (box.raw.right > vw + 1 || box.raw.left < -1)) { offscreen++; why.offscreen.push(describe(el)); }
    if (hasText && !el.matches("input,textarea,select")) {
      const s = cs(el);
      const he = el as HTMLElement;
      const clipsX = s.overflowX === "hidden" || s.overflowX === "clip";
      const clipsY = s.overflowY === "hidden" || s.overflowY === "clip";
      const cut = () => { cutText++; why.cutText.push(describe(el)); };
      if (clipsX && he.scrollWidth > he.clientWidth + 1 && box.raw.width > 2) {
        if (s.textOverflow === "ellipsis") truncated++;
        else cut();
      } else if (clipsY && he.scrollHeight > he.clientHeight + 1 && box.raw.height > 2) {
        if (s.webkitLineClamp && s.webkitLineClamp !== "none") truncated++;
        else cut();
      }
    }
  }
  // A short label (one text run) broken over two lines; separate lines stacked on purpose don't count.
  for (const el of document.body.querySelectorAll('button, a[data-slot=button], [role=tab], [data-slot=badge], [role=menuitem], [data-slot=toggle-group-item]')) {
    const box = visible(el);
    const label = name(el);
    if (!box || !label || label.split(" ").length > 4) continue;
    let wrapped = false;
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = texts.nextNode(); t && !wrapped; t = texts.nextNode()) {
      if (!(t.nodeValue ?? "").trim() || !t.parentElement || !visible(t.parentElement)) continue;
      range.selectNodeContents(t);
      const size = parseFloat(cs(t.parentElement).fontSize);
      const tops = new Set<number>();
      for (const r of range.getClientRects()) if (r.width > 0.5) tops.add(Math.round(r.top / (size * 0.8)));
      wrapped = tops.size > 1;
    }
    if (wrapped) { wrappedControls++; why.wrappedControls.push(describe(el)); }
  }
  const rows = (items: Element[]) => {
    const tops: number[] = [];
    for (const item of items) { const b = visible(item); if (b) tops.push(b.raw.top); }
    tops.sort((x, y) => x - y);
    let count = tops.length ? 1 : 0;
    for (let i = 1; i < tops.length; i++) if (tops[i] - tops[i - 1] > 6) count++;
    return count;
  };
  // Tab rows, segmented controls, button groups and short toolbars should stay on one row (or scroll sideways).
  for (const group of document.body.querySelectorAll("*")) {
    const s = cs(group);
    if (!s.display.includes("flex") || s.flexDirection.startsWith("column") || !visible(group)) continue;
    const kids = [...group.children].filter((k) => visible(k));
    if (kids.length < 2) continue;
    const named = group.matches('[role=tablist], [data-slot=toggle-group], [data-slot=button-group], [data-slot=tabs-list], nav');
    // A list row (Item) may wrap its parts by design; squeezed text catches the bad cases.
    const toolbar = s.flexWrap === "wrap" && !group.matches("[data-slot=item]") && kids.length <= 5 && kids.every((k) => k.matches(TARGET) || k.querySelector(TARGET));
    if ((named || toolbar) && rows(kids) > 1) { wrappedGroups++; why.wrappedGroups.push(describe(group)); }
  }
  for (const grid of document.body.querySelectorAll("*")) {
    const s = cs(grid);
    if (!s.display.includes("grid") || grid.matches("[role=grid], table") || !visible(grid)) continue;
    const kids = [...grid.children].filter((k) => visible(k));
    const cols = s.gridTemplateColumns.split(" ").filter((c) => /px$/.test(c)).length;
    if (cols < 2 || kids.length < 2 || kids.length % cols === 0) continue;
    if (kids.some((k) => cs(k).gridColumnEnd !== "auto" || cs(k).gridColumnStart !== "auto")) continue;
    const boxed = kids.filter((k) => parseFloat(cs(k).borderTopWidth) >= 1.5 || cs(k).boxShadow !== "none").length;
    if (boxed >= 2) { orphanCells++; why.orphans.push(describe(grid)); }
  }

  // A table wider than the card it sits in, cut at the edge (a phone should get a list instead).
  let clippedTables = 0;
  for (const table of document.body.querySelectorAll("table")) {
    if (!visible(table)) continue;
    const width = table.getBoundingClientRect().width;
    for (let e = table.parentElement; e && e !== document.body; e = e.parentElement) {
      if (cs(e).overflowX === "visible") continue;
      if (width > e.clientWidth + 2) { clippedTables++; why.clippedTables.push(describe(table)); }
      break;
    }
  }

  /* ---- visual calm: heavy boxes per screen of scrolling ---- */
  const splitShadows = (v: string) => { const out: string[] = []; let depth = 0, cur = ""; for (const ch of v) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch; } if (cur.trim()) out.push(cur); return out; };
  const hardShadow = (v: string) =>
    v !== "none" &&
    splitShadows(v).some((sh) => {
      if (/inset/.test(sh)) return false;
      const colour = sh.match(/(rgba?|color|oklch|oklab|lab|lch|hsla?)\([^)]*\)|#[0-9a-f]{3,8}/i)?.[0];
      if (colour && rgba(colour)[3] < 0.1) return false;
      const n = (sh.replace(colour ?? "", "").match(/-?[\d.]+px/g) ?? []).map(parseFloat);
      return n.length >= 2 && (n[2] ?? 0) <= 0.5 && (Math.abs(n[0]) >= 1 || Math.abs(n[1]) >= 1);
    });
  const sideOn = (s: CSSStyleDeclaration, side: "Top" | "Right" | "Bottom" | "Left") =>
    parseFloat(s[`border${side}Width`]) >= 1.5 && s[`border${side}Style`] !== "none" && rgba(s[`border${side}Color`])[3] > 0.25;
  const boxedOf = new Map<Element, boolean>();
  const boxed = (el: Element) => {
    let v = boxedOf.get(el);
    if (v == null) { const s = cs(el); v = (["Top", "Right", "Bottom", "Left"] as const).filter((side) => sideOn(s, side)).length >= 3; boxedOf.set(el, v); }
    return v;
  };
  const screens = Math.max(1, Math.min(12, Math.ceil(docH / vh - 0.05)));
  const shadowCounts = new Array(screens).fill(0);
  const boxCounts = new Array(screens).fill(0);
  let deepNesting = 0;
  for (const el of document.body.querySelectorAll("*")) {
    if (el.closest("nextjs-portal")) continue;
    const s = cs(el);
    const hard = hardShadow(s.boxShadow);
    const isBox = boxed(el);
    if (!hard && !isBox) continue;
    const box = visible(el);
    if (!box || box.width < 8 || box.height < 8) continue;
    const fixed = inFixed(el);
    for (let k = 0; k < screens; k++) {
      const inScreen = fixed || (box.bottom + sy > k * vh && box.top + sy < (k + 1) * vh);
      if (!inScreen) continue;
      if (hard) shadowCounts[k]++;
      if (isBox) boxCounts[k]++;
    }
    if (isBox) {
      let depth = 0;
      for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) if (boxed(e) && visible(e)) depth++;
      if (depth >= 2) deepNesting++;
    }
  }
  const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

  /* ---- hierarchy: where content starts, what the bars take ---- */
  const main = document.querySelector("main") ?? document.body;
  let firstContentY = docH;
  for (const el of main.querySelectorAll('[data-slot=card], [data-slot=item], table, [data-slot=empty], [data-slot=alert], [data-slot=chart], figure, ul, ol, [role=list], dl, form, [data-slot=field-group], [role=status]')) {
    if (el.closest("nav, header, [role=tablist], [role=dialog]") || inFixed(el)) continue;
    const box = visible(el);
    if (!box || box.height < 12) continue;
    firstContentY = Math.min(firstContentY, box.raw.top + sy);
  }

  const nav = [...document.querySelectorAll('nav[aria-label="Main"]')].find((n) => visible(n));
  const navBox = nav ? visible(nav) : null;
  const navLinks = nav ? [...nav.querySelectorAll("a[href]")].filter((a) => visible(a) && (a as HTMLElement).innerText.trim()) : [];
  const navVisible = Boolean(navBox && navBox.raw.bottom >= vh - 2 && navLinks.length >= 4);
  const currentMarked = Boolean(nav?.querySelector("[aria-current]"));
  const addVisible = targets.some((t) => /^\+?\s*add\b/i.test(name(t.el)) && (t.fixed || (t.box.raw.top + sy < vh && t.box.raw.bottom > 0)));

  return {
    screens: Math.round((docH / vh) * 10) / 10,
    overflowX, offscreen, cutText, truncated, wrappedControls, wrappedGroups, overlaps, squeezedText, orphanCells, clippedTables,
    targets: targets.length,
    targets44: targets.filter((t) => t.size >= 43.5).length,
    targets48: targets.filter((t) => t.size >= 47.5).length,
    targetsTiny: targets.filter((t) => t.size < 23.5).length,
    crowded, textChars, tinyChars, monoProse, longProse, fontSizes: sizes.size, contrastChars, lowContrastChars,
    shadowsPerScreen: Math.round(avg(shadowCounts) * 10) / 10,
    boxesPerScreen: Math.round(avg(boxCounts) * 10) / 10,
    deepNesting, firstContentY: Math.round(firstContentY), navVisible, currentMarked, addVisible,
    cls: Math.round(((window as unknown as { __mux?: { cls: number } }).__mux?.cls ?? 0) * 1000) / 1000,
    smallTargets: targets.filter((t) => t.size < 43.5).slice(0, 12).map((t) => `${describe(t.el)} ${Math.round(t.box.raw.width)}x${Math.round(t.box.raw.height)}`),
    why,
  };
}

/** Share of the screen taken by bars that stay put, measured after scrolling a little. */
function chromeInPage() {
  const vw = document.documentElement.clientWidth, vh = innerHeight;
  let top = 0, bottom = 0;
  for (const el of document.body.querySelectorAll("*")) {
    const s = getComputedStyle(el);
    if (s.position !== "fixed" && s.position !== "sticky") continue;
    if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") continue;
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.9 || r.height < 8 || r.height > vh / 2) continue;
    if (r.top <= 1 && r.bottom > 0) top = Math.max(top, r.bottom);
    if (r.bottom >= vh - 1 && r.top < vh) bottom = Math.max(bottom, vh - r.top);
  }
  return Math.round(((top + bottom) / vh) * 1000) / 1000;
}

/** At the very bottom: does the last thing on the page sit under the bottom bar? */
function hiddenByBarInPage() {
  const vh = innerHeight;
  const nav = [...document.querySelectorAll('nav[aria-label="Main"]')].find((n) => (n as HTMLElement).offsetParent !== null || getComputedStyle(n).position === "fixed");
  if (!nav) return false;
  const barTop = nav.getBoundingClientRect().top;
  if (barTop >= vh - 1) return false;
  const main = document.querySelector("main") ?? document.body;
  let lowest = 0;
  for (const el of main.querySelectorAll("*")) {
    const hasText = [...el.childNodes].some((c) => c.nodeType === 3 && (c.nodeValue ?? "").trim());
    if (!hasText && !el.matches("a[href],button,input,img,svg,canvas")) continue;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none" || s.position === "fixed") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    lowest = Math.max(lowest, r.bottom);
  }
  return lowest > barTop + 2;
}

/* ---------------------------------------------------------------- pages ---------------------------------------------------------------- */

type Detail = { smallTargets: string[]; why: Record<string, string[]> };
async function measurePage(page: Page, id: MobilePage, shots: boolean): Promise<PhonePage & Detail> {
  const path = MOBILE_PAGES[id];
  try {
    await open(page, path);
  } catch (error) {
    console.log(`  ${id}: didn't load (${(error as Error).message.split("\n")[0]})`);
    return { path, ok: false, smallTargets: [], why: {} } as unknown as PhonePage & Detail;
  }
  const metrics = await page.evaluate(measureInPage);
  const step = Math.round(DEVICE.height * 0.85);
  if (shots) {
    for (let k = 0; k < SCREENS_SHOT; k++) {
      const y = k * step;
      if (k > 0 && y >= metrics.screens * DEVICE.height - DEVICE.height * 0.5) break;
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT_DIR}/${id}-light-${k + 1}.png`, scale: "css" });
    }
  }
  await page.evaluate((top) => window.scrollTo(0, top), Math.min(400, Math.max(0, metrics.screens * DEVICE.height - DEVICE.height)));
  await page.waitForTimeout(200);
  const chromeRatio = await page.evaluate(chromeInPage);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(250);
  const hiddenByBar = await page.evaluate(hiddenByBarInPage);
  await page.evaluate(() => window.scrollTo(0, 0));
  return { path, ok: true, ...metrics, chromeRatio, hiddenByBar, darkContrastChars: 0, darkLowContrastChars: 0 };
}

/* ---------------------------------------------------------------- tasks ---------------------------------------------------------------- */

async function inView(locator: Locator) {
  const box = await locator.boundingBox().catch(() => null);
  return Boolean(box && box.width > 0 && box.y < DEVICE.height && box.y + box.height > 0);
}

async function press(locator: Locator) {
  const label = ((await locator.getAttribute("aria-label").catch(() => null)) ?? (await locator.innerText().catch(() => ""))).trim();
  if (WRITES.test(label)) throw new Error(`refusing to press a control that could write ("${label.slice(0, 40)}")`);
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  try {
    await locator.tap({ timeout: 5_000 });
  } catch {
    await locator.click({ timeout: 5_000 });
  }
}

const dialog = (page: Page) => page.locator('[role=dialog]:visible, [role=alertdialog]:visible').last();
const firstVisible = async (locator: Locator) => {
  for (const item of await locator.all()) if (await item.isVisible().catch(() => false)) return item;
  return null;
};

async function sheetMetrics(page: Page, label: string): Promise<SheetMetrics | null> {
  return page.evaluate((label) => {
    const vw = document.documentElement.clientWidth, vh = innerHeight;
    const open = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].filter((d) => { const r = d.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(d).visibility !== "hidden"; });
    const d = open[open.length - 1];
    if (!d) return null;
    const r = d.getBoundingClientRect();
    const submit = d.querySelector("button[type=submit]");
    let primaryVisible: boolean | null = null;
    if (submit) { const s = submit.getBoundingClientRect(); primaryVisible = s.width > 0 && s.top >= Math.max(0, r.top) - 1 && s.bottom <= Math.min(vh, r.bottom) + 1; }
    const shown = (f: Element) => {
      for (let e: Element | null = f; e && e !== d; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0" || s.clipPath === "inset(50%)" || /rect\(0px,? 0px,? 0px,? 0px\)/.test(s.clip)) return false;
      }
      return true;
    };
    const fields = [...d.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea, [role=combobox], select")].filter((f) => {
      const b = f.getBoundingClientRect();
      return b.width > 2 && b.height > 2 && f.getAttribute("aria-hidden") !== "true" && shown(f);
    });
    const inputsOk = fields.filter((f) => f.getBoundingClientRect().height >= 43.5 && parseFloat(getComputedStyle(f).fontSize) >= 15.5).length;
    const close = [...d.querySelectorAll("button")].find((b) => /^close$/i.test((b.getAttribute("aria-label") ?? b.textContent ?? "").trim()));
    const cb = close?.getBoundingClientRect();
    const titleId = d.getAttribute("aria-labelledby");
    const title = titleId ? document.getElementById(titleId) : null;
    return {
      name: label,
      fullWidth: r.width >= vw * 0.95,
      bottomAnchored: Math.abs(r.bottom - vh) <= 2,
      fits: r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1,
      primaryVisible,
      inputs: fields.length,
      inputsOk,
      closeOk: cb ? Math.min(cb.width, cb.height) >= 43.5 : null,
      titled: Boolean((title && (title.textContent ?? "").trim() && title.getBoundingClientRect().height > 2) || d.getAttribute("aria-label")),
    };
  }, label);
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${OUT_DIR}/flow-${name}.png`, scale: "css" });
}

async function runTasks(page: Page) {
  const tasks: MobileMeasurement["tasks"] = {};
  const sheets: SheetMetrics[] = [];
  const checks: MobileMeasurement["checks"] = {};
  const task = async (id: MobileTask, run: () => Promise<number>) => {
    try {
      tasks[id] = { actions: await run() };
    } catch (error) {
      tasks[id] = { actions: null, error: (error as Error).message.split("\n")[0].slice(0, 160) };
    }
    console.log(`  task ${id}: ${tasks[id]?.actions ?? `failed (${tasks[id]?.error})`}`);
  };
  const navLink = (label: string) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label, exact: true });
  const go = async (from: string, label: string, to: string) => {
    await open(page, from);
    const link = await firstVisible(navLink(label));
    if (!link || !(await inView(link))) throw new Error(`no ${label} in the bottom bar`);
    await press(link);
    await page.waitForURL((u) => u.pathname === to, { timeout: 60_000 });
    return 1;
  };

  await task("see-month", async () => {
    await open(page, "/admin");
    const seen = await page.evaluate(() => {
      const nav = [...document.querySelectorAll('nav[aria-label="Main"]')].map((n) => n.getBoundingClientRect()).find((r) => r.height > 0);
      const limit = nav ? nav.top : innerHeight;
      const seenText: string[] = [];
      const all: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = (n.nodeValue ?? "").trim();
        const r = n.parentElement?.getBoundingClientRect();
        if (!t || !r || r.width === 0) continue;
        all.push(t);
        if (r.top >= 0 && r.bottom <= limit) seenText.push(t);
      }
      const ok = (texts: string[]) => /\bspen(t|ding)\b/i.test(texts.join(" | ")) && /\bincome\b/i.test(texts.join(" | "));
      return ok(seenText) ? 0 : ok(all) ? 1 : -1;
    });
    if (seen < 0) throw new Error("no spending and income on the Overview");
    return seen;
  });
  await task("go-portfolio", () => go("/admin/recurring", "Portfolio", "/admin/holdings"));
  await task("go-recurring", () => go("/admin/holdings", "Recurring", "/admin/recurring"));
  await task("go-accounts", () => go("/admin/recurring", "Accounts", "/admin/connections"));
  await task("go-overview", () => go("/admin/connections", "Overview", "/admin"));

  await task("portfolio-section", async () => {
    await open(page, "/admin/holdings");
    const candidates = page.locator("main, header").getByRole("link", { name: "Earnings", exact: true }).or(page.getByRole("tab", { name: "Earnings", exact: true }));
    const link = await firstVisible(candidates);
    if (!link) throw new Error("no Earnings link on Portfolio");
    await press(link);
    await page.waitForURL((u) => u.pathname === "/admin/earnings", { timeout: 60_000 });
    return 1;
  });

  await task("add-anywhere", async () => {
    await open(page, "/admin");
    await open(page, "/admin/recurring");
    const add = await firstVisible(page.getByRole("button", { name: /^\+?\s*add(\s+entry)?$/i }));
    if (!add || !(await inView(add))) throw new Error("no Add on the first screen of Recurring");
    await press(add);
    const sheet = dialog(page);
    await sheet.waitFor({ timeout: 30_000 });
    await sheet.getByRole("textbox").or(sheet.getByRole("spinbutton")).first().waitFor({ timeout: 30_000 });
    await shot(page, "add");
    const metrics = await sheetMetrics(page, "Add entry");
    if (metrics) sheets.push(metrics);

    // Half-filled, then a tap outside: the sheet should still be there with what was typed.
    const amount = (await firstVisible(sheet.getByLabel(/amount/i))) ?? (await firstVisible(sheet.getByRole("textbox")));
    if (amount) {
      await amount.fill("12.34");
      const box = await sheet.boundingBox();
      if (box && (box.y > 40 || box.x > 40)) {
        await page.touchscreen.tap(box.y > 40 ? DEVICE.width / 2 : box.x / 2, box.y > 40 ? box.y / 2 : DEVICE.height / 2);
        await page.waitForTimeout(500);
        checks.dirtyKept = (await dialog(page).isVisible()) && (await amount.inputValue().catch(() => "")) === "12.34";
      } else checks.dirtyKept = true; // a full-screen sheet has no outside to tap
      if ((await dialog(page).getAttribute("role")) === "alertdialog") await press(dialog(page).getByRole("button", { name: /keep|cancel|back/i }).first());
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      if ((await dialog(page).getAttribute("role").catch(() => null)) === "alertdialog") {
        await shot(page, "add-discard");
        await press(dialog(page).getByRole("button", { name: /discard/i }).first());
      }
    } else {
      await page.keyboard.press("Escape");
    }
    await page.waitForTimeout(500);
    checks.escReturnsFocus = await add.evaluate((el) => document.activeElement === el || el.contains(document.activeElement)).catch(() => false);

    // Android's back gesture is history back: it should close the sheet, not leave the page.
    await press(add);
    await dialog(page).waitFor({ timeout: 30_000 });
    await page.goBack({ timeout: 30_000 }).catch(() => {});
    await page.waitForURL((u) => u.pathname !== "/admin/recurring", { timeout: 4_000 }).catch(() => {});
    await page.waitForTimeout(500);
    const stayed = new URL(page.url()).pathname === "/admin/recurring";
    checks.backClosesSheet = stayed && !(await dialog(page).isVisible().catch(() => false));
    if (!stayed) await open(page, "/admin/recurring");
    return 1;
  });

  await task("explain-alert", async () => {
    await open(page, "/admin");
    const bell = await firstVisible(page.getByRole("button", { name: /^needs you/i }));
    if (!bell || !(await inView(bell))) throw new Error("no Needs you on the first screen");
    await press(bell);
    await dialog(page).waitFor({ timeout: 30_000 });
    await shot(page, "needs-you");
    const metrics = await sheetMetrics(page, "Needs you");
    if (metrics) sheets.push(metrics);
    await page.keyboard.press("Escape");
    return 1;
  });

  await task("search-entry", async () => {
    await open(page, "/admin");
    let actions = 0;
    let box = await firstVisible(page.getByRole("searchbox").or(page.getByRole("textbox", { name: /search/i })));
    if (!box) {
      const opener = await firstVisible(page.getByRole("button", { name: /^search( entries)?$/i }));
      if (!opener) throw new Error("no search on the Overview");
      await press(opener);
      actions++;
      box = await firstVisible(page.getByRole("searchbox").or(page.getByRole("textbox", { name: /search/i })));
      if (!box) throw new Error("search didn't open a field");
    }
    await box.scrollIntoViewIfNeeded();
    // A search button that opens the field already focuses it: tapping the field again isn't a step.
    const focused = actions > 0 && (await box.evaluate((el) => el === document.activeElement).catch(() => false));
    if (!focused) {
      await box.tap().catch(() => box.click());
      actions++;
    }
    await box.fill("payment");
    await box.press("Enter");
    actions += 2;
    await page.waitForURL((u) => u.searchParams.get("q") === "payment", { timeout: 60_000 });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
    await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
    // Show the query and its results, wherever the page put them.
    const field = await firstVisible(page.getByRole("searchbox").or(page.getByRole("textbox", { name: /search/i })));
    await field?.evaluate((el) => {
      const sticky = [...document.querySelectorAll("header")].reduce((h, e) => (getComputedStyle(e).position === "sticky" || getComputedStyle(e).position === "fixed" ? Math.max(h, e.getBoundingClientRect().height) : h), 0);
      window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - sticky - 16));
    });
    await shot(page, "search");
    return actions;
  });

  await task("jump-month", async () => {
    await open(page, "/admin");
    const picker = await firstVisible(page.getByRole("button", { name: /^choose month/i }));
    if (!picker) throw new Error("no month picker on the Overview");
    const current = ((await picker.getAttribute("aria-label")) ?? "").replace(/^choose month:?\s*/i, "");
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const [monthName, year] = current.split(" ");
    const index = Number(year) * 12 + months.indexOf(monthName) - 6;
    const target = `${months[index % 12]} ${Math.floor(index / 12)}`;
    const value = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
    await press(picker);
    await page.waitForTimeout(400);
    await shot(page, "month");
    const link = await firstVisible(page.getByRole("link", { name: target, exact: true }));
    if (!link) throw new Error(`no ${target} in the month picker`);
    await press(link);
    await page.waitForURL((u) => u.searchParams.get("month") === value, { timeout: 60_000 });
    return 2;
  });

  await task("filter-category", async () => {
    await open(page, "/admin");
    const region = page.getByRole("region", { name: /by category/i }).first();
    const row = await firstVisible(region.locator("button[aria-pressed]"));
    if (!row) throw new Error("no category to pick");
    await press(row);
    await page.waitForURL((u) => u.searchParams.has("category"), { timeout: 30_000 });
    await page.waitForTimeout(400);
    await shot(page, "category");
    const clear = await firstVisible(page.getByRole("button", { name: /^show all categories/i }).or(region.locator("button[aria-pressed=true]")));
    if (!clear) throw new Error("no way to clear the category");
    await press(clear);
    await page.waitForURL((u) => !u.searchParams.has("category"), { timeout: 30_000 });
    return 2;
  });

  await task("open-entry", async () => {
    await open(page, "/admin");
    const row = await firstVisible(page.getByRole("button", { name: /^edit\b/i }));
    if (!row) throw new Error("no entry to open");
    await press(row);
    await dialog(page).waitFor({ timeout: 30_000 });
    await shot(page, "entry");
    const metrics = await sheetMetrics(page, "Edit entry");
    if (metrics) sheets.push(metrics);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    return 1;
  });

  await task("hide-amounts", async () => {
    await open(page, "/admin/recurring");
    const hiddenNow = () => page.evaluate(() => Boolean(document.querySelector("[data-private=true]")));
    const toggle = await firstVisible(page.getByRole("button", { name: /^hide amounts$/i }).or(page.getByRole("switch", { name: /hide amounts/i })));
    if (toggle && (await inView(toggle))) {
      await press(toggle);
      await page.waitForTimeout(300);
      if (!(await hiddenNow())) throw new Error("Hide amounts didn't hide them");
      await press(toggle);
      return 1;
    }
    const more = await firstVisible(page.getByRole("button", { name: /^more/i }));
    if (!more) throw new Error("no Hide amounts and no More");
    await press(more);
    const item = await firstVisible(page.getByRole("menuitem", { name: /hide amounts/i }).or(page.getByRole("menuitemcheckbox", { name: /hide amounts/i })));
    if (!item) throw new Error("no Hide amounts in More");
    await press(item);
    await page.waitForTimeout(300);
    if (!(await hiddenNow())) throw new Error("Hide amounts didn't hide them");
    await page.evaluate(() => { document.cookie = "adm_private=0; path=/admin"; });
    return 2;
  });

  const viaMore = async (pattern: RegExp, to: string, screenshotName?: string) => {
    await open(page, "/admin/recurring");
    const direct = await firstVisible(page.getByRole("link", { name: pattern }));
    if (direct && (await inView(direct))) {
      await press(direct);
      await page.waitForURL((u) => u.pathname === to, { timeout: 60_000 });
      return 1;
    }
    const more = await firstVisible(page.getByRole("button", { name: /^more/i }));
    if (!more) throw new Error("no More menu");
    await press(more);
    await page.waitForTimeout(400);
    if (screenshotName) await shot(page, screenshotName);
    const item = await firstVisible(page.getByRole("menuitem", { name: pattern }).or(page.getByRole("link", { name: pattern })));
    if (!item) throw new Error(`nothing matching ${pattern} in More`);
    await press(item);
    await page.waitForURL((u) => u.pathname === to, { timeout: 60_000 });
    return 2;
  };
  await task("reach-categories", () => viaMore(/categor/i, "/admin/categories", "more"));
  await task("reach-tax", () => viaMore(/tax/i, "/admin/tax"));

  checks.sheetsTitled = sheets.length > 0 && sheets.every((s) => s.titled);
  return { tasks, sheets, checks };
}

async function navTimes(page: Page) {
  const times: number[] = [];
  for (const [from, label, to] of [["/admin", "Portfolio", "/admin/holdings"], ["/admin/holdings", "Recurring", "/admin/recurring"], ["/admin/recurring", "Accounts", "/admin/connections"], ["/admin/connections", "Overview", "/admin"]] as const) {
    try {
      await open(page, from);
      const link = await firstVisible(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label, exact: true }));
      if (!link) continue;
      const start = Date.now();
      await press(link);
      await page.waitForURL((u) => u.pathname === to, { timeout: 60_000 });
      await page.locator("h1").first().waitFor({ timeout: 60_000 });
      times.push(Date.now() - start);
    } catch {}
  }
  return times;
}

/* ---------------------------------------------------------------- run ---------------------------------------------------------------- */

const token = await sessionToken();
await Bun.$`rm -rf ${OUT_DIR} && mkdir -p ${OUT_DIR}`.quiet();
const browser = await chromium.launch();
const ids = ONLY ?? (Object.keys(MOBILE_PAGES) as MobilePage[]);
const pages: Partial<Record<MobilePage, PhonePage>> = {};
let production = false;
try {
  const light = await phoneContext(browser, "light", token);
  const page = await light.newPage();
  for (const id of ids) {
    const metrics = await measurePage(page, id, true);
    if (id === ids[0]) production = metrics.ok && !(await page.evaluate(() => Boolean(document.querySelector("nextjs-portal"))));
    const { smallTargets, why, ...rest } = metrics;
    pages[id] = rest;
    if (metrics.ok)
      console.log(
        `  ${id.padEnd(13)} ${metrics.screens} screens · targets ${metrics.targets44}/${metrics.targets} ≥44 · tiny text ${metrics.tinyChars}/${metrics.textChars} · shadows/screen ${metrics.shadowsPerScreen} · boxes/screen ${metrics.boxesPerScreen} · content at ${metrics.firstContentY}px · chrome ${Math.round(metrics.chromeRatio * 100)}%` +
          `${metrics.overflowX ? " · SCROLLS SIDEWAYS" : ""} · clipped tables ${metrics.clippedTables} · wrapped ${metrics.wrappedControls}/${metrics.wrappedGroups} · cut ${metrics.cutText} · offscreen ${metrics.offscreen} · overlaps ${metrics.overlaps} · mono prose ${metrics.monoProse} · long prose ${metrics.longProse} · sizes ${metrics.fontSizes} · low contrast ${metrics.lowContrastChars}` +
          (args.has("verbose") && smallTargets?.length ? `\n      small targets: ${smallTargets.join("; ")}` : "") +
          (args.has("verbose") ? Object.entries(why ?? {}).filter(([, list]) => list.length).map(([key, list]) => `\n      ${key}: ${list.slice(0, 10).join("; ")}`).join("") : "")
      );
  }

  let flows: Awaited<ReturnType<typeof runTasks>> = { tasks: {}, sheets: [], checks: {} };
  let navMs: number[] = [];
  if (WITH_FLOWS) {
    flows = await runTasks(page);
    navMs = await navTimes(page);
  }
  const measured = ids.filter((id) => pages[id]?.ok);
  flows.checks.navEverywhere = measured.length > 0 && measured.every((id) => pages[id]!.navVisible);
  // Tax lives in More, not the bar, so the bar has nothing to mark there.
  flows.checks.currentMarked = measured.length > 0 && measured.filter((id) => id !== "tax").every((id) => pages[id]!.currentMarked);
  flows.checks.addEverywhere = measured.length > 0 && measured.every((id) => pages[id]!.addVisible);
  await light.close();

  if (WITH_DARK) {
    const dark = await phoneContext(browser, "dark", token);
    const darkPage = await dark.newPage();
    for (const id of ids) {
      if (!pages[id]?.ok) continue;
      try {
        await open(darkPage, MOBILE_PAGES[id]);
        const metrics = await darkPage.evaluate(measureInPage);
        pages[id]!.darkContrastChars = metrics.contrastChars;
        pages[id]!.darkLowContrastChars = metrics.lowContrastChars;
        await darkPage.screenshot({ path: `${OUT_DIR}/${id}-dark-1.png`, scale: "css" });
      } catch (error) {
        console.log(`  ${id} (dark): ${(error as Error).message.split("\n")[0]}`);
      }
    }
    await dark.close();
  }

  if (args.has("desktop")) {
    const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
    await prepare(desk, token);
    const deskPage = await desk.newPage();
    for (const id of ids) {
      try {
        await open(deskPage, MOBILE_PAGES[id]);
        await deskPage.screenshot({ path: `${OUT_DIR}/${id}-desktop.png` });
      } catch {}
    }
    await desk.close();
  }

  const buildIdFile = Bun.file(new URL(".next/BUILD_ID", ROOT));
  const measurement: MobileMeasurement = {
    measuredAt: new Date().toISOString(),
    sourceHash: await mobileSourceHash(ROOT),
    production,
    buildId: production && (await buildIdFile.exists()) ? (await buildIdFile.text()).trim() : null,
    device: DEVICE,
    pages,
    tasks: flows.tasks,
    sheets: flows.sheets,
    checks: flows.checks,
    navMs,
    screenshots: OUT,
  };
  if (FULL && WITH_FLOWS && WITH_DARK) {
    await Bun.write(new URL("mobile-ux.json", ROOT), JSON.stringify(measurement, null, 2) + "\n");
    console.log(`\nWrote mobile-ux.json (${production ? "production" : "dev server"}); screenshots in ${OUT}. Score it: bun run ux:mobile`);
  } else {
    await Bun.write(`${OUT_DIR}/measurement.json`, JSON.stringify(measurement, null, 2) + "\n");
    console.log(`\nPartial run: ${OUT}/measurement.json and screenshots in ${OUT} (mobile-ux.json untouched).`);
  }
} finally {
  await browser.close();
}
