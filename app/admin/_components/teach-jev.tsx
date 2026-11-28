"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type { CashFlowKind } from "@/lib/finance/constants";
import { dayLabel, todayManila } from "@/lib/finance/dates";
import type { AutoTaughtRow, TeachGroup } from "@/lib/finance/imports/teach";
import { teachPayee, undoAutoTaughtPayee } from "../_actions/imports";
import type { FormCategory } from "./cash-flow-form";
import { FlowAmount } from "./day-header";
import { displayTitle } from "./display-title";
import { notify } from "./form";
import { inboxChanged } from "./notification-controls";

const SHOWN = 6;

/**
 * Payees the model was not sure about, one row per payee. Choosing a category once files every past
 * payment, saves a rule for the next import, and becomes an example the model learns from.
 */
export function TeachList({ groups, categories }: { groups: TeachGroup[]; categories: Record<CashFlowKind, FormCategory[]> }) {
  const [expanded, setExpanded] = useState(false);
  const more = groups.length - SHOWN;
  return (
    <>
      <ItemGroup>
        {(expanded ? groups : groups.slice(0, SHOWN)).map((group) => <TeachRow key={group.key} group={group} categories={categories[group.kind]} />)}
      </ItemGroup>
      {more > 0 && (
        <Button variant="subtle" size="xs" className="mt-2" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : `Show ${more} more`}
        </Button>
      )}
    </>
  );
}

function TeachRow({ group, categories }: { group: TeachGroup; categories: FormCategory[] }) {
  const options = categories.filter((c) => !c.archived);
  const guess = options.find((c) => c.name === group.guess);
  const [choice, setChoice] = useState(guess ? String(guess.id) : "");
  const [pending, startTransition] = useTransition();
  // The payee as the lists name it (the bank's capitals and codes cleaned up); teaching still uses the payee itself.
  const name = displayTitle(group.payee).title;
  const save = () => startTransition(async () => {
    try {
      const result = await teachPayee(group.payee, group.kind, Number(choice));
      notify(result);
      // Payees to sort aren't in the bell's count, so an open sheet away from the Overview is told to reload.
      if (result.ok) inboxChanged();
    } catch { notify({ ok: false, message: "Couldn't save that. Try again." }); }
  });
  const total = <FlowAmount value={group.kind === "income" ? group.totalPhp : -group.totalPhp} />;
  const payments = `${group.count} ${group.count === 1 ? "payment" : "payments"}`;
  return (
    <Item size="xs">
      {/* Phones: like every list's row, the payee with the total on its line, at the right edge; the rest under it. */}
      <ItemContent>
        <span className="contents max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-3">
          <ItemTitle>{name}</ItemTitle>
          <span className="shrink-0 font-mono text-sm sm:hidden max-lg:type-amount">{total}</span>
        </span>
        <ItemDescription clamp="none">
          <span className="sm:hidden">
            <MetaList items={[payments, `last ${dayLabel(group.lastOn)}`, group.guess && `AI's guess: ${group.guess}`]} />
          </span>
          <span className="max-sm:hidden">
            {payments} · {total} · last {dayLabel(group.lastOn)}
            {group.guess && ` · AI's guess: ${group.guess}`}
          </span>
        </ItemDescription>
      </ItemContent>
      {/* Phones: the picker and Save get a line of their own under the payee, the picker as wide as it can be. */}
      <ItemActions className="max-sm:basis-full">
        <Select value={choice} onValueChange={setChoice} disabled={pending}>
          <SelectTrigger size="sm" className="max-sm:flex-1" aria-label={`Category for ${name}`}><SelectValue placeholder="Category" /></SelectTrigger>
          <SelectContent>{options.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" disabled={!choice || pending} onClick={save} aria-label={`Save category for ${name}`}>{pending && <Spinner />}Save</Button>
      </ItemActions>
    </Item>
  );
}

/** Payees the daily job sorted on its own, each with Undo. */
export function AutoTaughtList({ rows }: { rows: AutoTaughtRow[] }) {
  return <ItemGroup>{rows.map((row) => <AutoTaughtItem key={row.id} row={row} />)}</ItemGroup>;
}

function AutoTaughtItem({ row }: { row: AutoTaughtRow }) {
  const [pending, startTransition] = useTransition();
  const undo = () => startTransition(async () => {
    try {
      const result = await undoAutoTaughtPayee(row.id);
      notify(result);
      if (result.ok) inboxChanged();
    } catch { notify({ ok: false, message: "Couldn't undo that. Try again." }); }
  });
  return (
    <Item size="xs">
      <ItemContent>
        <ItemTitle>{displayTitle(row.payee).title} → {row.category}</ItemTitle>
        <ItemDescription>
          {row.entries} past {row.entries === 1 ? "payment" : "payments"} moved · {dayLabel(todayManila(new Date(row.createdAt)))}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button size="sm" variant="outline" disabled={pending} onClick={undo} aria-label={`Undo sorting ${displayTitle(row.payee).title} as ${row.category}`}>{pending && <Spinner />}Undo</Button>
      </ItemActions>
    </Item>
  );
}
