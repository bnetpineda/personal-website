/** Cookie holding the privacy-blur preference; read on the server so there's no flash of numbers. */
export const PRIVACY_COOKIE = "adm_private";

/**
 * The admin's main destinations, always visible (side rail on wide screens, bottom bar below that, with
 * Add raised in its middle). Categories is reached from the Overview's By category panel, ⌘K and More
 * (the app bar's ⋯ on phones); backup and sign-in from the account menu (More on phones).
 */
export const NAV_DESTINATIONS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/holdings", label: "Portfolio" },
  { href: "/admin/recurring", label: "Recurring" },
  { href: "/admin/connections", label: "Accounts" },
] as const;

/** Pages needed a few times a year, so they sit in the account menu (the phone's More) and ⌘K, not the bar. */
export const SECONDARY_DESTINATIONS = [
  { href: "/admin/tax", label: "Tax estimate" },
] as const;

export const PORTFOLIO_SECTIONS = [
  { href: "/admin/holdings", label: "Holdings" },
  { href: "/admin/earnings", label: "Earnings" },
  { href: "/admin/history", label: "History" },
  { href: "/admin/goals", label: "Goals" },
] as const;

/**
 * Every page has a parent among the four (decision 4 of .mobile-ux/R5-SPEC.md), lit on the phone's bar and the desktop
 * rail alike: Earnings, History and Goals are part of Portfolio; Categories is opened from the Overview (its By
 * category, managed); Tax from Recurring (its Income card leads there); Bank activity sits under Accounts. `exact`
 * asks whether the destination is the page itself (aria-current="page"); a parent is lit with aria-current="true".
 */
export function isNavActive(href: (typeof NAV_DESTINATIONS)[number]["href"], pathname: string, { exact = false } = {}) {
  if (exact) return pathname === href;
  if (href === "/admin") return pathname === "/admin" || pathname === "/admin/categories";
  if (href === "/admin/holdings") return PORTFOLIO_SECTIONS.some((section) => section.href === pathname);
  if (href === "/admin/recurring") return pathname === href || pathname.startsWith(`${href}/`) || pathname === "/admin/tax";
  // Bank activity sits under Accounts.
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The phone's bottom bar, the same as the rail: whichever way a page without a tab was opened (More opens from every
 * tab), it lights its parent, where its back arrow goes, so "you are here" is never missing: Tax lights Recurring,
 * Categories the Overview, Bank activity Accounts.
 */
export function isBarActive(href: (typeof NAV_DESTINATIONS)[number]["href"], pathname: string) {
  return isNavActive(href, pathname);
}

/** What the phone's app bar says about a page: its title and, for a page under another, the way back up. */
export interface PageFrame {
  title: string;
  /** The page this one is opened from; the app bar leads with a back arrow to it. */
  parent?: { href: string; label: string };
}

const PAGE_FRAMES: Record<string, PageFrame> = {
  "/admin/holdings": { title: "Portfolio" },
  "/admin/earnings": { title: "Portfolio" },
  "/admin/history": { title: "Portfolio" },
  "/admin/goals": { title: "Portfolio" },
  "/admin/recurring": { title: "Recurring" },
  "/admin/connections": { title: "Accounts" },
  "/admin/connections/activity": { title: "Bank activity", parent: { href: "/admin/connections", label: "Accounts" } },
  "/admin/categories": { title: "Categories", parent: { href: "/admin", label: "Overview" } },
  "/admin/tax": { title: "Tax estimate", parent: { href: "/admin/recurring", label: "Recurring" } },
};

/**
 * The app bar's title and back arrow for a page (below lg the page title lives there, in place of the
 * wordmark). Null for the Overview and anything unlisted: those keep the wordmark.
 */
export function pageFrame(pathname: string): PageFrame | null {
  return PAGE_FRAMES[pathname] ?? null;
}

/**
 * The month after `month`, or null when that would be after this month: nothing is recorded in
 * the future, so stepping there only shows an empty month (the month grid stops at this month too).
 */
export function nextMonthWithin(month: string, current: string): string | null {
  if (month >= current) return null;
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return next <= current ? next : null;
}

export type DashboardParams = {
  kind?: string | null;
  month?: string | null;
  category?: number | string | null;
  q?: string | null;
  add?: string | null;
  /** Search filters (see lib/finance/entry-filters.ts): dates, PHP amounts and an account. */
  from?: string | null;
  to?: string | null;
  min?: number | string | null;
  max?: number | string | null;
  account?: string | null;
  /** How many pages of an all-time search are on show. */
  page?: number | string | null;
};

/** Everything that makes the list a search across all months, cleared. */
export const NO_SEARCH = { q: null, from: null, to: null, min: null, max: null, account: null, page: null } as const satisfies DashboardParams;

/**
 * Choosing a month leaves all-time search, but keeps the selected type and category. The month stays
 * in the URL even for this month: a bare /admin opens on the latest month with records.
 */
export function dashboardMonthHref(params: DashboardParams, month: string) {
  return dashboardHref({ ...params, month, ...NO_SEARCH });
}

/**
 * The CSV export of what the Activity panel lists: the month, or the search across all months, and
 * the type and category filters on top.
 */
export function exportCsvHref(params: DashboardParams) {
  const q = new URLSearchParams();
  for (const key of ["kind", "category", "month", "q", "from", "to", "min", "max", "account"] as const) {
    const value = params[key];
    if (value != null && value !== "") q.set(key, String(value));
  }
  const s = q.toString();
  return s ? `/admin/export/csv?${s}` : "/admin/export/csv";
}

/** Selecting a category leaves the type filter alone (a category implies its type), so clearing it restores what was on before. */
export function dashboardCategoryFilter(current: number | null, category: { id: number }) {
  return { category: current === category.id ? null : category.id };
}

/** The one-screen dashboard with its Activity filters in the URL (blank values are left out). */
export function dashboardHref(params: DashboardParams) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value != null && value !== "") q.set(key, String(value));
  const s = q.toString();
  return s ? `/admin?${s}` : "/admin";
}

/**
 * Where a bare /admin should open: the latest month with both income and spending, or failing that
 * any records. Statements arrive after a month closes, so this month usually holds only a few synced
 * fees, and a screen of dashes answers nothing. Returns null to stay on this month.
 */
export function openingMonth(recorded: { month: string; kind: "income" | "expense" }[], current: string) {
  const months = recorded.filter((r) => r.month <= current);
  const kinds = (month: string) => new Set(months.filter((r) => r.month === month).map((r) => r.kind)).size;
  const sorted = [...new Set(months.map((r) => r.month))].sort().reverse();
  const opening = sorted.find((month) => kinds(month) === 2) ?? sorted[0];
  return opening && opening !== current ? opening : null;
}
