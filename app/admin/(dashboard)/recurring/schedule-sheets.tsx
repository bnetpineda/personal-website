"use client";

import type { ReactNode } from "react";
import { CalendarPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CashFlowKind } from "@/lib/finance/constants";
import type { FormCategory } from "../../_components/cash-flow-form";
import { FormSheet } from "../../_components/form";
import { RecurringForm, type RecurringDTO } from "../../_components/recurring-form";

/*
 * Recurring's sheet triggers, made here on the client: a trigger made on the server and handed to a sheet can still be
 * streaming in when the sheet renders, and the sheet then can't take hold of it (the view fails to load). What goes
 * inside a trigger (a row's content) can come from the server.
 */

/**
 * "Schedule income" / "Schedule expense", named for what it adds: an outline button (a secondary action), in the page
 * header from lg and, `size="sm"`, in its list's header on phones.
 */
export function ScheduleButton({ kind, categories, accounts, size }: { kind: CashFlowKind; categories: FormCategory[]; accounts: string[]; size?: "sm" }) {
  return (
    <FormSheet
      title={kind === "expense" ? "New recurring expense" : "New recurring income"}
      description={kind === "expense" ? "Rent, bills, subscriptions, loan payments…" : "Salary, allowance, rent you collect…"}
      trigger={
        <Button variant="outline" size={size}>
          <Plus /> Schedule {kind === "expense" ? "expense" : "income"}
        </Button>
      }
    >
      <RecurringForm kind={kind} categories={categories} accounts={accounts} />
    </FormSheet>
  );
}

type ChargeSheet = { name: string; defaults: Omit<RecurringDTO, "id">; categories: FormCategory[]; accounts: string[] };

function ChargeForm({ defaults, categories, accounts }: Omit<ChargeSheet, "name">) {
  return <RecurringForm kind="expense" categories={categories} accounts={accounts} defaults={defaults} />;
}

const CHARGE_SHEET = {
  title: "Schedule this charge",
  description: "Set to ask before adding each charge: skip it when your statement import already has it.",
};

/** Phones: a charge seen every month as a list row (`children`, made on the server) that opens "Schedule this charge". */
export function ScheduleChargeRow({ name, defaults, categories, accounts, children }: ChargeSheet & { children: ReactNode }) {
  return (
    <FormSheet
      {...CHARGE_SHEET}
      trigger={
        <button type="button" aria-label={`Make ${name} a schedule`} className="flex min-w-0 flex-1 items-start gap-3 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">
          {children}
        </button>
      }
    >
      <ChargeForm defaults={defaults} categories={categories} accounts={accounts} />
    </FormSheet>
  );
}

/** From lg: the same sheet from an icon button at the end of the charge's row. */
export function ScheduleChargeButton({ name, defaults, categories, accounts }: ChargeSheet) {
  return (
    <FormSheet
      {...CHARGE_SHEET}
      trigger={
        <Button variant="outline" size="icon-sm" aria-label={`Make ${name} a schedule`}>
          <CalendarPlus />
        </Button>
      }
    >
      <ChargeForm defaults={defaults} categories={categories} accounts={accounts} />
    </FormSheet>
  );
}
