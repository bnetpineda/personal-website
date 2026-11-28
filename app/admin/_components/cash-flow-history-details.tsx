"use client";

import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RowButton } from "@/components/ui/row-link";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { dashboardMonth } from "@/lib/finance/dashboard";
import { monthLabel } from "@/lib/finance/dates";
import { FormSheet } from "./form";
import { useAdminUi } from "./shell";
import { TERMS } from "./labels";
import { Money } from "./ui";

/**
 * A touch/keyboard alternative to chart hover, with privacy bridged into the portalled sheet. Phones get a row
 * per month (the month, then income, spending and net in three columns) instead of a table wider than the sheet.
 * Its opener: `row`, a full-width row with a chevron that ends the phone's cash-flow card (decision 3 of
 * .mobile-ux/R4-SPEC.md: a route is a row, not a small text link); otherwise the header's quiet "Details" button.
 */
export function CashFlowHistoryDetails({ points, month, row = false }: { points: ReturnType<typeof dashboardMonth>[]; month: string; row?: boolean }) {
  const sheet = (trigger: ReactElement) => <MonthlyTotals points={points} month={month} trigger={trigger} />;
  if (row) return sheet(<RowButton divider>Monthly totals</RowButton>);
  return (
    <>
      <span className="contents max-sm:hidden">
        {sheet(<Button variant="ghost" size="sm" touch aria-label="View monthly cash-flow details">Details</Button>)}
      </span>
      <span className="contents sm:hidden">
        {sheet(<Button variant="link" size="sm" aria-label="View monthly cash-flow details">Details</Button>)}
      </span>
    </>
  );
}

function MonthlyTotals({ points, month, trigger }: { points: ReturnType<typeof dashboardMonth>[]; month: string; trigger: ReactElement }) {
  const { privacy } = useAdminUi();
  const amount = (value: number | null) => value == null ? <span className="text-muted-foreground">{TERMS.noData}</span> : <Money value={value} />;
  const rows = [...points].reverse();
  const status = (p: (typeof rows)[number]) => (p.income != null || p.expense != null ? (p.incomplete ? "Incomplete" : "Recorded") : null);
  return (
    <FormSheet wide title="Monthly recorded totals" description="Recorded entries, each converted once at the rate when it was recorded, so these totals don't move. Missing data is never treated as zero."
      trigger={trigger}>
      <div data-private={privacy.hidden} className="group/shell">
        <ul aria-label="Income, spending and net across the 12 months on the chart" className="flex flex-col sm:hidden">
          {rows.map((p) => (
            <li key={p.month} aria-current={p.month === month ? "date" : undefined} className="border-b border-border/15 py-3 last:border-b-0">
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">
                  {monthLabel(p.month, "short")}
                  {p.month === month && <span className="font-normal text-muted-foreground"> · on screen</span>}
                </span>
                {status(p) && <span className="text-xs text-muted-foreground">{status(p)}</span>}
              </p>
              <dl className="mt-1 grid grid-cols-3 gap-2">
                {([[TERMS.income, p.income], ["Spent", p.expense], [TERMS.net, p.net]] as const).map(([label, value]) => (
                  <div key={label} className="flex flex-col">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="font-mono text-sm tabular-nums max-lg:type-amount">{amount(value)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <Card className="gap-0 overflow-hidden py-0 max-sm:hidden">
          <Table>
            <TableCaption>Income, spending and net across the 12 months on the chart.</TableCaption>
            <TableHeader><TableRow><TableHead>Month</TableHead><TableHead>Income</TableHead><TableHead>Spent</TableHead><TableHead>Net</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.month} data-state={p.month === month ? "selected" : undefined}>
                  <TableCell>{monthLabel(p.month, "short")}{status(p) && <span className="block text-xs text-muted-foreground">{status(p)}</span>}</TableCell>
                  <TableCell className="font-mono tabular-nums">{amount(p.income)}</TableCell>
                  <TableCell className="font-mono tabular-nums">{amount(p.expense)}</TableCell>
                  <TableCell className="font-mono tabular-nums">{amount(p.net)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </FormSheet>
  );
}
