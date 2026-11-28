import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Info, Link2, ListTodo, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import type { RecurringRow } from "@/lib/dal";
import type { CashFlowKind } from "@/lib/finance/constants";
import { monthLabel } from "@/lib/finance/dates";
import type { SyncProvider } from "@/lib/finance/connections/meta";
import { isStatementProvider, type StatementProvider } from "@/lib/finance/imports/coverage";
import type { AutoTaughtRow, TeachGroup } from "@/lib/finance/imports/teach";
import type { AlertGroup, NotificationType } from "@/lib/finance/notifications";
import type { Occurrence } from "@/lib/finance/recurrence";
import { statusTier } from "./account-tiers";
import type { FormCategory } from "./cash-flow-form";
import { ConnectAccountButton, SyncConnectionsButton, SyncNowButton } from "./connection-controls";
import { AlertContext, DismissNotificationButton } from "./notification-controls";
import { FigureInfo, ImportStatementButton, NeedsYouSheet } from "./overview-controls";
import { DueList, PostAllDue } from "./recurring";
import { StatusLine, TIER_ICON } from "./status-label";
import { AutoTaughtList, TeachList } from "./teach-jev";
import { TERMS } from "./labels";
import { EmptyState, Money, Panel, Pct } from "./ui";

/* Server-safe pieces of the one-screen dashboard (app/admin/(dashboard)/(overview)/page.tsx). */

// Made on the client (their triggers open sheets and popovers); kept importable from here.
export { CoverageBadge, NeedsYouBell } from "./overview-controls";

export interface Kpi {
  label: string;
  shortLabel?: string;
  /** Phones: the label without its qualifier ("Net worth", where wide screens say "Net worth · latest"). */
  compactLabel?: string;
  value: ReactNode;
  hint?: ReactNode;
  /** Phones: the one muted line under the figure's label in the month's card (the estimate: its sentence). */
  compactHint?: ReactNode;
  /** Phones: the small print behind the ⓘ when it says more than `detail` (the estimate's range in figures). */
  compactDetail?: ReactNode;
  /** Phones: the income estimate's line goes under this row (recorded income, then what a month usually brings). */
  withEstimate?: boolean;
  /** Phones: what the figure's place says, in words, while it is unknown ("No data", "Not yet"), not a dash. */
  missing?: string;
  /**
   * Phones: in place of `missing`, the same words as a control that explains and fixes it (the month's net: "Needs
   * the MariBank statement ▾", opening which statements are missing, with their upload buttons).
   */
  missingAction?: ReactNode;
  unknown?: boolean;
  /** Built from incomplete records: a figure, but quieter than one you can rely on. */
  provisional?: boolean;
  /** A mini chart under the numbers (MiniBars). */
  chart?: ReactNode;
  historyLabel?: string;
  detail?: ReactNode;
}

/**
 * The headline numbers. Net worth leads (lime, with its trend line); the month's money in and out
 * follow, each with a mini chart of its months. Phones keep the two frames apart (decision 8 of
 * .mobile-ux/R5-SPEC.md): the net worth hero, labelled as today's (the figure, its change, what in it is out of
 * date), then the month's own card, headed by the month as the button that opens the months with ‹ › beside it (why
 * it isn't this month, when it isn't, in one line under that), with what was recorded (ink figures, "so far" while a
 * statement is missing, a line of context under each, unknowns said in words, the net's as the control that fixes it)
 * and the income estimate as a line under recorded income, rounded and marked as the estimate it is, so the two read
 * as one story (what came in, what a month usually brings); then, when the page opened on an earlier month, the way to
 * this one. The decorative mini histories and the trend line stay on larger screens. `className` places the strip
 * (a search hides it on phones).
 */
export function KpiStrip({ netWorth, trend, estimate, period, month, items, className }: {
  netWorth: Kpi;
  trend?: ReactNode;
  estimate: Kpi;
  period: string;
  /**
   * Phones: the month card's header (`MonthNav layout="card"`), why the page shows this month when it isn't this one
   * (one line under it), and the row that goes to this month.
   */
  month: { header: ReactNode; note?: ReactNode; current?: ReactNode };
  items: Kpi[];
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 max-lg:gap-4 md:grid-cols-4 xl:grid-cols-6", className)}>
      <div className="col-span-2 md:col-span-4 xl:col-span-2">
        <Card size="sm" variant="primary" className="h-full">
          <CardContent className="flex h-full flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <KpiText kpi={netWorth} lead />
            {trend && <div className="hidden min-w-0 sm:block sm:w-1/3 sm:shrink-0">{trend}</div>}
          </CardContent>
        </Card>
      </div>
      {/* Phones: one quiet card for the month, so the hero above is the only loud surface. */}
      <div className="col-span-2 sm:hidden">
        <Card size="sm" variant="quiet" role="group" aria-label={`Recorded totals for ${period}`}>
          <CardHeader>
            {month.header}
            {month.note != null && <CardDescription variant="meta">{month.note}</CardDescription>}
          </CardHeader>
          <CardContent>
            <dl className="flex flex-col divide-y divide-border/15">
              {items.map((kpi) => (
                <div key={kpi.label} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 first:pt-0 last:pb-0">
                  <dt className="text-sm font-semibold">{kpi.shortLabel ?? kpi.label}</dt>
                  <dd className="font-display text-xl tabular-nums">
                    {!kpi.unknown ? kpi.value : kpi.missingAction != null ? <span className="flex font-sans">{kpi.missingAction}</span> : <span className="font-sans text-sm font-semibold text-muted-foreground">{kpi.missing ?? TERMS.noData}</span>}
                  </dd>
                  {kpi.compactHint != null && <dd className="basis-full text-sm text-muted-foreground">{kpi.compactHint}</dd>}
                  {kpi.withEstimate && <EstimateLine estimate={estimate} />}
                </div>
              ))}
            </dl>
            {month.current}
          </CardContent>
        </Card>
      </div>
      <div className="hidden sm:col-span-1 sm:block">
        <Card size="sm" className="h-full">
          <CardContent className="flex h-full flex-col justify-between gap-2">
            <KpiText kpi={estimate} />
            {estimate.chart && <div className="hidden sm:block" title={estimate.historyLabel}>{estimate.chart}</div>}
          </CardContent>
        </Card>
      </div>
      {items.map((kpi) => (
        <div key={kpi.label} className="hidden sm:block">
          <Card size="sm" className="h-full">
            <CardContent className="flex h-full flex-col justify-between gap-2">
              <KpiText kpi={kpi} />
              {kpi.chart && <div title={kpi.historyLabel}>{kpi.chart}</div>}
            </CardContent>
          </Card>
        </div>
      ))}
    </div>
  );
}

/**
 * `lead`: the net worth figure, a size up from the rest (on phones nearly twice the month's figures, so it
 * clearly leads; its ⓘ sits on the label's line there, leaving the figure the card's full width).
 */
function KpiText({ kpi, lead = false }: { kpi: Kpi; lead?: boolean }) {
  return (
    <div className={cn("relative flex min-w-0 flex-col gap-1", lead && kpi.detail && "sm:pr-12")}>
      <div className="flex items-start justify-between gap-1">
        <p className="font-mono text-xs tracking-wider uppercase opacity-70 max-lg:type-eyebrow max-lg:opacity-100">
          {kpi.compactLabel ? (
            <>
              <span className="sm:hidden">{kpi.compactLabel}</span>
              <span className="max-sm:hidden">{kpi.label}</span>
            </>
          ) : (
            kpi.label
          )}
        </p>
        {!lead && <KpiInfo kpi={kpi} />}
        {/* Phones: the ⓘ's 44px target overlaps the card's padding, so the label's line keeps its height. */}
        {lead && <span className="-mb-1.5 flex sm:hidden"><KpiInfo kpi={kpi} /></span>}
      </div>
      {lead && <div className="absolute top-0 right-0 max-sm:hidden"><KpiInfo kpi={kpi} /></div>}
      <p className={cn("font-display whitespace-nowrap tabular-nums", lead ? "text-2xl max-sm:text-4xl 2xl:text-3xl" : "text-base sm:text-xl 2xl:text-2xl", kpi.provisional && "text-muted-foreground")}>{kpi.value}</p>
      {kpi.hint != null && (
        <div className={cn("flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground group-data-[variant=primary]/card:text-primary-foreground/80", lead && "max-sm:gap-1 max-sm:text-sm")}>{kpi.hint}</div>
      )}
    </div>
  );
}

/** A figure's small print behind an ⓘ beside its label (a popover from sm, a bottom sheet on phones). */
function KpiInfo({ kpi }: { kpi: Kpi }) {
  if (!kpi.detail) return null;
  return (
    <FigureInfo label={`About ${kpi.label.toLowerCase()}`} title={kpi.label}>
      {kpi.detail}
    </FigureInfo>
  );
}

/**
 * Phones: the income estimate as a line under recorded income ("Typically ≈ ₱1,235 a month"): what a month
 * usually brings, beside what this one has brought so far, in the same rounded form as on Recurring; how it is
 * made and its range are behind the ⓘ.
 */
function EstimateLine({ estimate }: { estimate: Kpi }) {
  return (
    <dd className="flex basis-full items-start justify-between gap-2 text-sm text-muted-foreground">
      <span>{estimate.compactHint ?? estimate.hint}</span>
      {estimate.detail != null && (
        <span className="mt-0.5 flex shrink-0">
          <FigureInfo label={`About ${estimate.label.toLowerCase()}`} title={estimate.label}>
            {estimate.compactDetail ?? estimate.detail}
          </FigureInfo>
        </span>
      )}
    </dd>
  );
}

/** How much an alert matters, most first: something broken, data out of date, something to do. */
type AlertTier = "failure" | "stale" | "todo";

/**
 * Broken and out of date in the same icon and colour as an account's status everywhere else (StatusLabel), and in a
 * word too (decision 9 of .mobile-ux/R5-SPEC.md): the sheet's sections are named by it, so severity isn't only an
 * icon's colour.
 */
const ALERT_TIERS: Record<AlertTier, { icon: LucideIcon; label: string; tone: string }> = {
  failure: { icon: TIER_ICON.failure, label: "Broken", tone: "text-destructive" },
  stale: { icon: TIER_ICON.stale, label: "Out of date", tone: "text-warning-text" },
  todo: { icon: ListTodo, label: "To do", tone: "text-foreground" },
};
const TIER_ORDER: AlertTier[] = ["failure", "stale", "todo"];

/** What fixes an alert in place, in one button style for every alert. */
type SyncedProvider = "binance" | "ibkr" | "hyperliquid";
type AlertFix = { kind: "sync-all" } | { kind: "sync"; provider: SyncedProvider } | { kind: "reconnect"; provider: SyncedProvider } | { kind: "upload"; provider: StatementProvider };

/** One problem in Needs you: one alert, one fix. An account with two problems is two of these. */
export interface InboxAlert {
  key: string;
  /** "<Account>: <problem>", or the problem itself for an alert about the whole app. */
  title: string;
  /** What it means, in a sentence or two. */
  context: string | null;
  /** The technical part (an error as a provider sent it, where to look), behind "Details". */
  details: string | null;
  tier: AlertTier;
  fix: AlertFix | null;
  /** Notification keys that dismiss it. */
  keys: string[];
  href: string;
}

const SYNCED = new Set(["binance", "ibkr", "hyperliquid"]);
const MONTHS = /^(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/;

/**
 * A text's first sentence and the rest ("" when it is one sentence). A full stop after an initial ("M.") or a
 * common abbreviation doesn't end one.
 */
export function firstSentence(text: string): [string, string] {
  const t = text.trim();
  const end = /[.!?](?=\s+[A-Z₱"“(])/g;
  for (let m = end.exec(t); m; m = end.exec(t)) {
    const before = t.slice(0, m.index);
    if (/(?:^|[\s.])[A-Z]$/.test(before) || /\b(?:Inc|Ltd|Co|Corp|St|Mr|Ms|Mrs|Dr|Jr|Sr|vs|No)$/i.test(before)) continue;
    return [t.slice(0, m.index + 1), t.slice(m.index + 1).trim()];
  }
  return [t, ""];
}

/** A line's own kind of problem, from its notification key ("sync:binance:…", "statement-gap:wise:…"). */
function lineType(key: string): NotificationType | "daily-sync" | "daily-job" | null {
  const prefix = key.split(":")[0];
  if (prefix === "daily-sync" || prefix === "daily-job") return prefix;
  if (prefix === "statement-gap" || prefix === "statement-start") return "statement";
  return (["sync", "history", "expiry", "budget", "bill", "statement", "ai", "debt", "spending"] as const).find((t) => t === prefix) ?? null;
}

/**
 * One bank's statement alerts as one alert (decision 9 of .mobile-ux/R5-SPEC.md): what isn't uploaded, in a sentence
 * ("October 2026 and the months back to February 2026 aren't uploaded yet."), one upload button, one Dismiss for all of
 * them; what the importer saw (how far imports run, where the bank starts) behind Details.
 */
function statementAlert(g: AlertGroup, provider: StatementProvider, lines: AlertGroup["lines"]): InboxAlert {
  const parts = lines.flatMap((line) => {
    const [prefix, , value = ""] = line.key.split(":");
    if (prefix === "statement" && /^\d{4}-\d{2}$/.test(value)) return [monthLabel(value)];
    if (prefix === "statement-gap") return [monthRun(value.split(",").filter((m) => /^\d{4}-\d{2}$/.test(m)))];
    if (prefix === "statement-start" && /^\d{4}-\d{2}$/.test(value)) return [`the months back to ${monthLabel(value)}`];
    return [];
  }).filter(Boolean);
  return {
    key: lines[0].key,
    title: `${g.title}: statements not uploaded`,
    // A part that is itself a list ("Jun and Jul 2026") is kept apart with semicolons, so the sentence still parses.
    context: parts.length ? `Not uploaded yet: ${parts.some((part) => part.includes(" and ")) ? parts.join("; ") : names(parts)}.` : null,
    details: lines.map((line) => firstSentence(line.detail)[0]).filter(Boolean).join(" ") || null,
    tier: "stale",
    fix: { kind: "upload", provider },
    keys: lines.map((line) => line.key),
    href: g.href,
  };
}

/**
 * Needs you's alerts, one problem each, in the order to deal with them: broken first, then out of date, then the rest
 * (stable within a tier). An account's alerts arrive grouped (groupAlerts): each becomes its own alert again, titled
 * "<Account>: <problem>", with its own fix and Dismiss, except a bank's statements, which are one problem with one fix
 * (statementAlert); the accounts that are only out of date because the daily sync stopped stay inside the daily sync's
 * alert (foldAlerts).
 */
export function inboxAlerts(groups: AlertGroup[]): InboxAlert[] {
  const alerts = foldAlerts(groups).flatMap((g): InboxAlert[] => {
    if (g.key.startsWith("daily-sync:")) {
      // Its own text is about the hosting's scheduled job: in plain words here, the original under Details.
      const accounts = g.lines.find((line) => line.key.endsWith(":accounts"))?.detail;
      return [{
        key: g.key, title: g.title, tier: "failure", fix: { kind: "sync-all" }, keys: g.keys, href: g.href,
        context: `Accounts aren't updating on their own, so ${accounts ? `${accounts} ${accounts.includes(" and ") ? "are" : "is"}` : "their balances go"} out of date.`,
        details: g.lines[0]?.detail ?? null,
      }];
    }
    const statements = g.provider && isStatementProvider(g.provider) ? g.lines.filter((line) => lineType(line.key) === "statement") : [];
    const merged = statements.length >= 2 && g.provider && isStatementProvider(g.provider) ? [statementAlert(g, g.provider, statements)] : [];
    const single = merged.length ? g.lines.filter((line) => !statements.includes(line)) : g.lines;
    return [...merged, ...single.map((line): InboxAlert => {
      const type = lineType(line.key);
      const failed = Boolean(line.label && /failed|expired/i.test(line.label)) || /failed|expired/i.test(g.title) || type === "daily-job";
      const tier: AlertTier = failed || (type === "expiry" && g.reconnect) ? "failure" : type === "sync" || type === "history" || type === "statement" || type === "expiry" ? "stale" : "todo";
      const provider = g.provider;
      let fix: AlertFix | null = null;
      if (provider && SYNCED.has(provider)) {
        const synced = provider as SyncedProvider;
        if (type === "expiry" || (type === "sync" && line.label === "Sync failed" && g.reconnect)) fix = { kind: "reconnect", provider: synced };
        else if (type === "sync") fix = { kind: "sync", provider: synced };
      } else if (provider && type === "statement" && isStatementProvider(provider)) fix = { kind: "upload", provider };
      const [context, rest] = type === "history" ? ["Older activity couldn't be loaded.", line.detail] : firstSentence(line.detail);
      // With a fix in place, what's left of the text is the advice the button already gives; otherwise it's detail.
      const details = rest && (!fix || type === "history") ? rest : null;
      const label = line.label ?? "";
      const title = provider && label ? `${g.title}: ${MONTHS.test(label) ? label : label[0].toLowerCase() + label.slice(1)}` : g.title;
      return { key: line.key, title, context: context || null, details, tier, fix, keys: g.lines.length > 1 ? [line.key] : g.keys, href: g.href };
    })];
  });
  return alerts
    .map((alert, index) => ({ alert, index }))
    .sort((a, b) => TIER_ORDER.indexOf(a.alert.tier) - TIER_ORDER.indexOf(b.alert.tier) || a.index - b.index)
    .map(({ alert }) => alert);
}

/**
 * When the daily sync isn't running, the accounts that are merely out of date because of it are its symptoms:
 * they fold into its alert (named there, dismissed with it) instead of each counting as one more alert.
 */
export function foldAlerts(groups: AlertGroup[]): AlertGroup[] {
  const cause = groups.find((g) => g.key.startsWith("daily-sync:"));
  if (!cause) return groups;
  const symptoms = groups.filter((g) => g !== cause && g.provider && !g.reconnect && g.types.every((type) => type === "sync") && g.lines.every((line) => line.label === "Out of date"));
  if (!symptoms.length) return groups;
  const folded: AlertGroup = {
    ...cause,
    keys: [...cause.keys, ...symptoms.flatMap((g) => g.keys)],
    lines: [...cause.lines, { key: `${cause.key}:accounts`, label: "Out of date", detail: names(symptoms.map((g) => g.title)) }],
  };
  return groups.filter((g) => !symptoms.includes(g)).map((g) => (g === cause ? folded : g));
}

/** Months a statement gap leaves out, the year said once when they share it: "Jun 2026", "Jun and Jul 2026". */
function monthRun(months: string[]) {
  const years = new Set(months.map((m) => m.slice(0, 4)));
  if (years.size !== 1) return names(months.map((m) => monthLabel(m, "short")));
  return `${names(months.map((m) => monthLabel(m, "short").split(" ")[0]))} ${[...years][0]}`;
}

/** "A", "A and B", "A, B and C". */
function names(list: string[]) {
  return list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/** An alert's fix, in place: the same outline button size for every alert (a reconnect isn't lime beside a sync). */
function AlertFixButton({ fix }: { fix: AlertFix }) {
  if (fix.kind === "sync-all") return <SyncConnectionsButton />;
  if (fix.kind === "reconnect") return <ConnectAccountButton provider={fix.provider} connected />;
  if (fix.kind === "sync") return <SyncConnectionsButton provider={fix.provider} />;
  return <ImportStatementButton provider={fix.provider} size="sm" />;
}

/**
 * One alert: its tier's icon in a column of its own, then everything lined up on the title (no hanging indent): the
 * title (a link to its page), a sentence or two of what it means ending in "Details" when there's a technical part
 * (it opens under the sentence, not on a row of its own), then one action row. Phones: "Dismiss" as a quiet text
 * button on the left, the fix on the right, under the thumb. From sm the fix leads the row and Dismiss is a 44px ✕ in
 * its own column, as on the desktop.
 */
function AlertRow({ alert: a }: { alert: InboxAlert }) {
  const { icon: Icon, label, tone } = ALERT_TIERS[a.tier];
  return (
    <Item size="row" variant="interactive">
      <ItemMedia>
        <Icon aria-label={label} className={cn("size-5", tone)} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>
          <Link href={a.href} className="outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">
            {a.title}
          </Link>
        </ItemTitle>
        <AlertContext context={a.context} details={a.details} />
        <div className={cn("relative z-10 mt-1 flex items-center gap-2 max-sm:justify-between", !a.fix && "sm:hidden")}>
          <span className="-ml-2.5 sm:hidden">
            <DismissNotificationButton keys={a.keys} title={a.title} text />
          </span>
          {a.fix && <AlertFixButton fix={a.fix} />}
        </div>
      </ItemContent>
      <ItemActions className="max-sm:hidden">
        <DismissNotificationButton keys={a.keys} title={a.title} />
      </ItemActions>
    </Item>
  );
}

/**
 * A section of the sheet. Counts are in the sheet's subtitle, said once, so a section's title is only what it holds:
 * the alerts' severity in words ("Broken", "Out of date", "To do", in its colour; each alert under it keeps the icon),
 * or "To confirm", "Sort these".
 */
function InboxSection({ title, tier, action, children }: { title: string; tier?: AlertTier; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 className={cn("font-mono text-xs font-bold tracking-wider uppercase max-lg:type-eyebrow", tier ? ALERT_TIERS[tier].tone : "text-muted-foreground")}>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export interface InboxProps {
  /** Alerts, one group per account (see groupAlerts). */
  groups: AlertGroup[];
  missingFx: string[];
  due: Occurrence<RecurringRow>[];
  teach: TeachGroup[];
  /** Payees the daily job sorted on its own lately; shown with Undo, not counted as needing you. */
  autoTaught: AutoTaughtRow[];
  today: string;
  categories: Record<CashFlowKind, FormCategory[]>;
  accounts: string[];
}

/**
 * What the bell counts, the same on every page (the layout counts it the same way for the other pages): what is
 * wrong or waiting on you, so the badge still means something needs you. That's alerts (one per problem, as the sheet
 * lists them; the daily sync's symptoms folded into it) and items to confirm. Payees to sort are routine filing: the
 * sheet lists them with their own count, but they don't raise the badge. Notices without a fix (a missing exchange
 * rate) are listed but not counted.
 */
export function inboxCount({ groups, due }: Pick<InboxProps, "groups" | "due"> & Partial<Pick<InboxProps, "missingFx" | "teach">>) {
  return inboxAlerts(groups).length + due.length;
}

/**
 * The sheet's header, saying what each count is: "3 alerts · 2 to confirm" (together, the bell's number), then the
 * filing backlog, which the bell leaves out: "· 8 payees to sort". The sections under it don't repeat their counts.
 */
export function inboxSummary(alerts: number, due: number, teach: number) {
  const parts = [
    alerts ? `${alerts} ${alerts === 1 ? "alert" : "alerts"}` : "",
    due ? `${due} to confirm` : "",
    teach ? `${teach} ${teach === 1 ? "payee" : "payees"} to sort` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Nothing needs you right now.";
}

/**
 * "Needs you" on demand: a bell in the header with the count, opening a sheet with the alerts (each with its fix:
 * Reconnect, Sync, Upload), recurring items to confirm and payees to sort.
 */
export function NeedsYou({ defaultOpen, onClosed, ...props }: InboxProps & { defaultOpen?: boolean; onClosed?: () => void }) {
  const { groups, missingFx, due, teach, autoTaught, today, categories, accounts } = props;
  const alerts = inboxAlerts(groups);
  const count = alerts.length + due.length;
  const urgent = groups.some((g) => g.severity === "destructive");
  return (
    <NeedsYouSheet defaultOpen={defaultOpen} onClosed={onClosed} count={count} urgent={urgent} description={inboxSummary(alerts.length, due.length, teach.length)}>
      {count === 0 && !teach.length && !missingFx.length ? (
        <div className="flex flex-col gap-4">
          <EmptyState size="sm" title="All caught up">
            Syncs, statements and recurring items are up to date.
          </EmptyState>
          <AutoTaughtSection rows={autoTaught} />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {/* One section per severity, named by it; a hairline between alerts, so each reads as one item with its own fix. */}
          {TIER_ORDER.map((tier) => {
            const mine = alerts.filter((alert) => alert.tier === tier);
            if (!mine.length) return null;
            return (
              <InboxSection key={tier} title={ALERT_TIERS[tier].label} tier={tier}>
                <div role="list" className="flex flex-col">
                  {mine.map((alert) => (
                    <div key={alert.key} role="listitem" className="border-b border-border/15 last:border-b-0">
                      <AlertRow alert={alert} />
                    </div>
                  ))}
                </div>
              </InboxSection>
            );
          })}
          {missingFx.length > 0 && (
            <InboxSection title="Notices">
              <Item size="row">
                <ItemMedia>
                  <Info aria-label="Notice" className="size-5 text-muted-foreground" />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>Missing exchange rates</ItemTitle>
                  <ItemDescription>No rate yet for {missingFx.join(", ")}: those amounts are left out of the PHP totals.</ItemDescription>
                </ItemContent>
              </Item>
            </InboxSection>
          )}
          {due.length > 0 && (
            <InboxSection title="To confirm" action={due.length > 1 ? <PostAllDue due={due} /> : undefined}>
              <DueList due={due} today={today} categories={categories} accounts={accounts} size="xs" />
            </InboxSection>
          )}
          {teach.length > 0 && (
            <InboxSection title="Sort these">
              <p className="text-sm text-muted-foreground">AI wasn&apos;t sure, so these sit in Other. Pick a category once: past and future payments follow.</p>
              <TeachList groups={teach} categories={categories} />
            </InboxSection>
          )}
          <AutoTaughtSection rows={autoTaught} />
        </div>
      )}
    </NeedsYouSheet>
  );
}

/** What the daily job sorted on its own, so nothing it decided goes unseen. */
function AutoTaughtSection({ rows }: { rows: AutoTaughtRow[] }) {
  if (!rows.length) return null;
  return (
    <InboxSection title={`Sorted for you · ${rows.length}`}>
      <p className="text-sm text-muted-foreground">AI kept making the same guess, so these were filed with a rule. Undo puts one back in Sort these.</p>
      <AutoTaughtList rows={rows} />
    </InboxSection>
  );
}

/** One account on the dashboard: a synced connection or a bank's latest statement balance. */
export interface AccountRow {
  key: string;
  name: string;
  href: string;
  description: string;
  /** Inclusion is shown separately from sync status, so it cannot be hidden by truncation. */
  inNetWorth: boolean;
  /** Failing, out of date or an old statement: the row carries a marker. */
  attention?: boolean;
  /**
   * The row's state in the shared words ("Sync failed", "Statement due"…; see statusTier), shown in its StatusLabel look
   * on phones with `description` after it. Left out: taken from the start of `description` ("Sync failed · 66 d").
   */
  status?: string;
  /** PHP; null when it isn't known yet. */
  value: number | null;
  /** Investment accounts: profit/loss on known cost. */
  pnlPct: number | null;
  /** Synced accounts get a sync button on their row. */
  sync?: { provider: SyncProvider; disabled: boolean };
}

/**
 * Phones: a row's status in the look it has on Accounts and Portfolio (StatusLabel: "⛔ Sync failed · 66 d"), when its
 * description leads with one of the shared status words; any other description as it is.
 */
function RowStatus({ row }: { row: AccountRow }) {
  const [first, ...rest] = row.description.split(" · ");
  const status = row.status ?? first;
  if (!statusTier(status)) return <>{row.description}</>;
  const after = row.status ? row.description : rest.join(" · ");
  return <StatusLine status={status}>{after || undefined}</StatusLine>;
}

export function AccountsPanel({ rows, className }: { rows: AccountRow[]; className?: string }) {
  const syncable = rows.some((row) => row.sync);
  return (
    // Below lg (tablets; phones leave accounts to their tab) an open section, like the rest under the month.
    <Panel
      fill
      flat
      className={className}
      title={<>Accounts {rows.length > 0 && <span className="font-mono text-xs text-muted-foreground">· {rows.length}</span>}</>}
      action={
        rows.length > 0 ? (
          <>
            <Button asChild variant="ghost" size="sm" className="max-sm:hidden">
              <Link href="/admin/connections">
                All <ArrowRight />
              </Link>
            </Button>
            {/* Phones: a text link in the one link style, named for where it goes. */}
            <Button asChild variant="link" size="sm" className="sm:hidden">
              <Link href="/admin/connections">
                All accounts <ChevronRight />
              </Link>
            </Button>
          </>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/connections">
              <Link2 /> Connect
            </Link>
          </Button>
        )
      }
    >
      {rows.length === 0 ? (
        <EmptyState size="sm" title="No accounts connected">
          Connect Binance, IBKR or Hyperliquid once and balances update by themselves every day. Wise, MariBank and GoTyme come in as statements.
        </EmptyState>
      ) : (
        <ItemGroup>
          {rows.map((row) => (
            // Phones: compact rows: the name and balance on one line, its state in the shared words under it, and
            // no per-row Sync or P/L (Accounts, Needs you and Portfolio have them), so balances line up on the card's edge.
            <Item key={row.key} size="2xs" variant="interactive" className="flex-nowrap">
              <ItemContent className="min-w-0 max-sm:my-1">
                <ItemTitle>
                  <Link href={row.href} className="outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">
                    {row.name}
                  </Link>
                  {/* Wide screens mark a row that needs a look; phones say its status in words under the name instead. */}
                  {row.attention && <TriangleAlert aria-label="Needs attention" className="size-3 text-warning-text max-sm:hidden" />}
                  {!row.inNetWorth && (
                    <span className="text-xs font-normal text-muted-foreground max-lg:type-meta" title="Not counted in net worth">
                      <span className="max-sm:hidden">Excluded</span>
                      <span className="sm:hidden">Not in net worth</span>
                    </span>
                  )}
                </ItemTitle>
                {/* Two lines, so a statement's date isn't cut off beside a long balance. */}
                <ItemDescription clamp={2} title={row.description}>
                  <span className="max-sm:hidden">{row.description}</span>
                  <span className="sm:hidden">
                    <RowStatus row={row} />
                  </span>
                </ItemDescription>
              </ItemContent>
              <ItemActions className="max-sm:pointer-events-none max-sm:my-1 max-sm:self-start">
                {/* Clicks on the amount fall through to the row's link. */}
                <span className="pointer-events-none flex flex-col items-end font-mono text-sm max-lg:type-amount">
                  {row.value == null ? <span className="text-muted-foreground max-sm:font-sans">{TERMS.noData}</span> : <Money value={row.value} />}
                  {row.pnlPct != null && (
                    <span className="text-xs max-sm:hidden">
                      <Pct value={row.pnlPct} tone /> P/L
                    </span>
                  )}
                </span>
                {row.sync ? (
                  <span className="contents max-sm:hidden">
                    <SyncNowButton provider={row.sync.provider} disabled={row.sync.disabled} />
                  </span>
                ) : (
                  syncable && <span aria-hidden className="size-8 max-sm:hidden" />
                )}
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
    </Panel>
  );
}
