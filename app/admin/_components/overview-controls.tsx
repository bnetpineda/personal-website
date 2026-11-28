"use client";

import type { ComponentProps, ReactNode } from "react";
import { Bell, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CountButton } from "@/components/ui/count-button";
import { InfoPopover } from "@/components/ui/info-popover";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { PROVIDER_META } from "@/lib/finance/connections/meta";
import { monthLabel } from "@/lib/finance/dates";
import type { StatementProvider } from "@/lib/finance/imports/coverage";
import { FormSheet } from "./form";
import { ImportGoTymeButton, ImportMariBankButton, ImportWiseButton } from "./import-controls";
import { StatusButton } from "./status-label";
import { InfoNote } from "./ui";

/*
 * The Overview's controls that open something (a popover or a sheet), made here, on the client. The server parts
 * (the page, dashboard.tsx) render them with plain data: a button made on the server and handed to a trigger can
 * still be streaming in when the trigger renders, and the trigger can't take hold of it (the view then fails to load).
 */

/** The ⓘ beside a figure's label: InfoNote's icon (a 44px target and a bottom sheet on phones), made on the client. */
export function FigureInfo({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <InfoNote variant="icon" label={label} title={title}>
      {children}
    </InfoNote>
  );
}

/** The upload button for one statement bank, in the dashboard's small size (Needs you: the size of its other fixes). */
export function ImportStatementButton({ provider, size = "xs" }: { provider: StatementProvider; size?: "sm" | "xs" }) {
  if (provider === "wise") return <ImportWiseButton size={size} />;
  if (provider === "maribank") return <ImportMariBankButton size={size} />;
  return <ImportGoTymeButton size={size} />;
}

function StatementUploads({ providers }: { providers: StatementProvider[] }) {
  return (
    <div className="flex flex-col gap-2">
      {providers.map((provider) => (
        <div key={provider} className="flex items-center justify-between gap-3 text-sm">
          {PROVIDER_META[provider].name}
          <ImportStatementButton provider={provider} />
        </div>
      ))}
    </div>
  );
}

/**
 * The month's one coverage marker: which banks' statements don't reach it yet, with their upload buttons. Missing
 * records must not read as a genuine zero month. `badge` (from lg, beside the month): the small "Statement due" pill
 * and its popover. `status` (phones, in the month card's Net row, where the missing statement changes the answer):
 * the same marker in the look every page gives an account's state, worded for that place (`label`: "🕑 Needs the
 * MariBank statement ▾", StatusButton), opening a bottom sheet.
 */
export function CoverageBadge({ missing, month, current, look = "badge", label = "Statement due" }: { missing: StatementProvider[]; month: string; current: string; look?: "badge" | "status"; label?: string }) {
  if (!missing.length) return null;
  const names = missing.map((p) => PROVIDER_META[p].name).join(" and ");
  const future = month > current;
  const explanation = `${names} ${missing.length === 1 ? "statement doesn't" : "statements don't"} cover this month yet. Amounts shown count only recorded entries, so they can still grow; net, savings rate and comparisons wait for every statement. Missing data is never a zero.`;
  if (look === "status") {
    return (
      <InfoPopover
        title={`${monthLabel(month)} · incomplete records`}
        align="end"
        // 44px tall to the thumb, without making its row taller.
        trigger={<StatusButton tier={future ? "idle" : "stale"} className="-my-3 min-h-11">{label}</StatusButton>}
      >
        <p>{explanation}</p>
        <StatementUploads providers={missing} />
      </InfoPopover>
    );
  }
  return (
    <Popover>
      {/* A small marker, not a button-sized pill; on touchscreens the badge's own hit area is 44px tall. */}
      <Badge asChild variant={future ? "outline" : "warning"}>
        {/* One name for one condition: Accounts and the account rows say "Statement due" too. */}
        <PopoverTrigger>
          Statement due
          <ChevronDown aria-hidden className="lg:hidden" />
        </PopoverTrigger>
      </Badge>
      <PopoverContent aria-label={`Statement coverage for ${monthLabel(month)}`} align="start" className="w-80">
        <PopoverHeader>
          <PopoverTitle>{monthLabel(month)} · incomplete records</PopoverTitle>
          <PopoverDescription>{explanation}</PopoverDescription>
        </PopoverHeader>
        <StatementUploads providers={missing} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * The bell that opens Needs you, the same on every page: a 44px icon with the count (inboxCount: alerts and items to
 * confirm) in its corner on phones, a labelled button from lg. Named "Needs you: <count>" for screen readers; with
 * nothing counted it is just "Needs you" (payees to sort may still be waiting inside).
 */
export function NeedsYouBell({ count, urgent = false, pending = false, ...props }: Omit<ComponentProps<typeof CountButton>, "count" | "label" | "children"> & { count: number; urgent?: boolean; pending?: boolean }) {
  return (
    <CountButton count={count} urgent={urgent} label="Needs you" aria-label={count ? `Needs you: ${count}` : "Needs you"} {...props}>
      {pending ? <Spinner /> : <Bell />}
    </CountButton>
  );
}

/** Needs you's sheet and the bell that opens it (NeedsYou in dashboard.tsx fills it). */
export function NeedsYouSheet({ count, urgent, description, defaultOpen, onClosed, children }: {
  count: number;
  urgent: boolean;
  description: string;
  defaultOpen?: boolean;
  onClosed?: () => void;
  children: ReactNode;
}) {
  return (
    <FormSheet defaultOpen={defaultOpen} onClosed={onClosed} title="Needs you" description={description} trigger={<NeedsYouBell count={count} urgent={urgent} />}>
      {children}
    </FormSheet>
  );
}
