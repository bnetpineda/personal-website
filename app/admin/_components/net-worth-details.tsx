"use client";

import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RowButton } from "@/components/ui/row-link";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ASSET_CLASS_META, type AssetClass } from "@/lib/finance/constants";
import { dayRangeLabel } from "@/lib/finance/dates";
import { FormSheet } from "./form";
import { monthEnds } from "./month-ends";
import type { NetWorthPoint } from "./net-worth-history";
import { useAdminUi } from "./shell";
import { Money } from "./ui";


/**
 * A touch and keyboard alternative to the net worth chart, with privacy carried into the portalled sheet. Phones
 * get a row per month (the day and its net worth, then each asset class beneath) instead of a table wider than
 * the sheet, and "Details" in the text-link style, like the Overview's cash-flow Details (from sm a quiet text
 * button). `row`: the trigger is a full-width row instead ("Net worth by month ›", decision 3 of
 * .mobile-ux/R4-SPEC.md), ending the chart's card on a phone. The triggers are made here, on the client, like every
 * trigger handed to a sheet.
 */
export function NetWorthDetails({ points, classes, row = false }: { points: NetWorthPoint[]; classes: AssetClass[]; row?: boolean }) {
  const sheet = (trigger: ReactElement) => <MonthEnds points={points} classes={classes} trigger={trigger} />;
  if (row) return sheet(<RowButton divider>Net worth by month</RowButton>);
  return (
    <>
      <span className="contents max-sm:hidden">{sheet(<Button variant="ghost" size="sm" aria-label="View net worth details">Details</Button>)}</span>
      <span className="contents sm:hidden">{sheet(<Button variant="link" size="sm" aria-label="View net worth details">Details</Button>)}</span>
    </>
  );
}

function MonthEnds({ points, classes, trigger }: { points: NetWorthPoint[]; classes: AssetClass[]; trigger: ReactElement }) {
  const { privacy } = useAdminUi();
  const rows = monthEnds(points);
  return (
    <FormSheet
      wide
      title="Net worth by month"
      description="The last saved day of each month in the range on the chart. Asset classes are before debts."
      trigger={trigger}
    >
      <div data-private={privacy.hidden} className="group/shell">
        <ul aria-label="Net worth and what it was made of, one row per month" className="flex flex-col sm:hidden">
          {rows.map((p) => (
            <li key={p.date} className="border-b border-border/15 py-3 last:border-b-0">
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">{dayRangeLabel(p.date, p.date)}</span>
                <span className="font-mono font-semibold tabular-nums">
                  <Money value={p.netWorth} />
                </span>
              </p>
              <dl className="mt-1 flex flex-col gap-0.5 text-sm">
                {classes.map((c) => (
                  <div key={c} className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">{ASSET_CLASS_META[c].plural}</dt>
                    <dd className="font-mono tabular-nums">
                      <Money value={p.byClass[c] ?? 0} />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <Card className="gap-0 overflow-hidden py-0 max-sm:hidden">
          <Table>
            <TableCaption>Net worth and what it was made of, one row per month.</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Day</TableHead>
                <TableHead className="text-right">Net worth</TableHead>
                {classes.map((c) => <TableHead key={c} className="text-right">{ASSET_CLASS_META[c].plural}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.date}>
                  <TableCell>{dayRangeLabel(p.date, p.date)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums"><Money value={p.netWorth} /></TableCell>
                  {classes.map((c) => <TableCell key={c} className="text-right font-mono tabular-nums"><Money value={p.byClass[c] ?? 0} /></TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </FormSheet>
  );
}
