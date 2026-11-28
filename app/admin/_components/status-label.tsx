import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ChevronDown, ChevronRight, CircleCheck, CirclePause, Clock, OctagonAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { MetaItem, MetaList } from "@/components/ui/meta-list";
import { statusTier, type Tier } from "./account-tiers";

/*
 * An account's state, one look on every page (Accounts, Portfolio, the Overview's accounts, Needs you): the tier's
 * icon and the shared words (account-tiers.ts), coloured by how much it matters. Failure red, stale amber, fine and
 * idle muted. Text and an icon, never a filled pill, so it reads as a label and not as a button. On phones it is the
 * meta size (13px), like the line of context it usually sits in. Server-safe.
 */

export const TIER_ICON: Record<Tier, LucideIcon> = {
  failure: OctagonAlert,
  stale: Clock,
  ok: CircleCheck,
  idle: CirclePause,
};

/** The tier's colour (and weight: what needs you is a step heavier than what's fine). */
export const TIER_TONE: Record<Tier, string> = {
  failure: "font-medium text-destructive",
  stale: "font-medium text-warning-text",
  ok: "text-muted-foreground",
  idle: "text-muted-foreground",
};

/**
 * "⛔ Sync failed", "🕑 Statement due", "✓ Up to date". `tier` defaults to the words' own (statusTier). With `href` it
 * is a link (a chevron after it, a 44px touch area) to where the state is fixed; `name` is its full accessible name.
 */
export function StatusLabel({ children, tier, href, name, className }: {
  children: string;
  tier?: Tier;
  href?: string;
  name?: string;
  className?: string;
}) {
  const level = tier ?? statusTier(children) ?? "idle";
  const Icon = TIER_ICON[level];
  const look = cn("inline-flex min-w-0 items-center gap-1.5 text-sm max-lg:text-meta", TIER_TONE[level], className);
  if (href) {
    return (
      <Link
        href={href}
        aria-label={name}
        className={cn(look, "relative rounded-sm underline-offset-4 outline-none after:absolute after:inset-x-0 after:-inset-y-3 hover:underline focus-visible:ring-2 focus-visible:ring-ring")}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{children}</span>
        <ChevronRight aria-hidden className="-ml-0.5 size-4 shrink-0" />
      </Link>
    );
  }
  return (
    <span className={look}>
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  );
}

/**
 * The same label as a button that opens more (a popover or menu: `<PopoverTrigger asChild><StatusButton>Statement
 * due</StatusButton></PopoverTrigger>`), with a chevron down and a 44px touch area. Props (and a ref) reach the button.
 */
export function StatusButton({ children, tier, className, ...props }: Omit<ComponentProps<"button">, "children"> & { children: string; tier?: Tier }) {
  const level = tier ?? statusTier(children) ?? "idle";
  const Icon = TIER_ICON[level];
  return (
    <button
      type="button"
      className={cn(
        "relative inline-flex min-w-0 items-center gap-1.5 rounded-sm text-sm underline-offset-4 outline-none after:absolute after:inset-x-0 after:-inset-y-3 hover:underline focus-visible:ring-2 focus-visible:ring-ring max-lg:text-meta",
        TIER_TONE[level],
        className
      )}
      {...props}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{children}</span>
      <ChevronDown aria-hidden className="-ml-0.5 size-4 shrink-0" />
    </button>
  );
}

/** The tier's icon alone, for a row's leading slot (`label` names it for screen readers). */
export function StatusIcon({ tier, label, className }: { tier: Tier; label: string; className?: string }) {
  const Icon = TIER_ICON[tier];
  return <Icon aria-label={label} className={cn("size-5 shrink-0", TIER_TONE[tier], className)} />;
}

/**
 * A status word followed by what qualifies it ("Sync failed · 66 days"): the word in its look, the rest plain, as a
 * `MetaList`, so a qualifier that wraps takes its dot with it instead of leaving "Sync failed ·" at a line's end.
 */
export function StatusLine({ status, children }: { status: string; children?: ReactNode }) {
  return (
    <MetaList>
      <MetaItem>
        <StatusLabel>{status}</StatusLabel>
      </MetaItem>
      {children != null && (
        <MetaItem>
          <span className="text-muted-foreground">{children}</span>
        </MetaItem>
      )}
    </MetaList>
  );
}
