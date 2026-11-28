"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Calculator, Check, FileUp, History, ListFilter, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RowButton } from "@/components/ui/row-link";
import { DatePicker } from "@/components/ui/date-picker";
import { SearchFieldCount } from "@/components/ui/search-field";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { FormState } from "@/lib/finance/form-state";
import { dayLabel, dayRangeLabel } from "@/lib/finance/dates";
import { configureInvestmentHistory, continueInvestmentHistory, importInvestmentReport, prepareHoldingCosts, previewInvestmentReport, setHistoryEnabled, type HistoryPreview } from "../_actions/history";
import type { FilterLink } from "./filter-links";
import { FormField, FormFooter, FormSheet, FormSheetContent, notify, useFormAction } from "./form";
import { ImportAction, NativeAmount } from "./import-controls";

/**
 * Phones: a list's filters (History's account and type, Bank activity's bank and filing) in one bottom sheet, opened
 * by the filter icon beside the search field (inside its SearchField, so it is the field's height), with the number
 * that are on in its corner. The list starts on the first screen; picking a filter closes the sheet and loads it.
 */
export function FiltersSheet({ groups, active, children }: { groups: { label: string; links: FilterLink[] }[]; active: number; children?: ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" className="relative" aria-label={active ? `Filters, ${active} on` : "Filters"}>
          <ListFilter />
          <SearchFieldCount count={active} />
        </Button>
      </SheetTrigger>
      <SheetContent side="auto" aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>
        <SheetBody>
          <div className="flex flex-col gap-6">
            {groups.map((group) => (
              <nav key={group.label} aria-label={group.label} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">{group.label}</h3>
                <div className="flex flex-wrap gap-2">
                  {group.links.map((link) => (
                    <SheetClose key={link.key} asChild>
                      <Button asChild size="sm" variant="chip">
                        <Link href={link.href} aria-current={link.active ? "true" : undefined}>
                          {link.active && <Check aria-hidden />}
                          {link.label}
                        </Link>
                      </Button>
                    </SheetClose>
                  ))}
                </div>
              </nav>
            ))}
            {children}
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

/** One filter that's on, as a chip that takes it off. */
export interface ActiveFilter {
  key: string;
  label: ReactNode;
  /** The same list without this filter. */
  href: string;
  /** What taking it off does, for screen readers: "Show all accounts, not only Binance". */
  name: string;
}

/**
 * Phones: under the search row, while the list is narrowed (render it only then), the filters that are on as chips
 * that remove them (one row that scrolls sideways) and how many entries are left, on the right.
 */
export function ActiveFilters({ filters, count }: { filters: ActiveFilter[]; count: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center gap-3">
      {filters.length > 0 && (
        <nav aria-label="Filters on" className="-ml-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pl-4 scrollbar-none">
          {filters.map((filter) => (
            <Button key={filter.key} asChild size="sm" variant="chip">
              <Link href={filter.href} aria-label={filter.name}>
                {filter.label} <X aria-hidden />
              </Link>
            </Button>
          ))}
        </nav>
      )}
      <p className="ml-auto shrink-0 text-sm text-muted-foreground">{count}</p>
    </div>
  );
}

/**
 * From lg: History's header buttons, Cost estimates and Imports, each opening its sheet. The buttons are made here, on
 * the client: a button made on the server and handed to a sheet as its trigger can still be streaming in when the
 * sheet renders, and the trigger can't take hold of it (the whole view then failed to load).
 */
export function HistoryHeaderActions({ imports, costs }: { imports: ReactNode; costs: ReactNode | null }) {
  return (
    <>
      {costs && (
        <FormSheet wide title="Spot trade cost estimates" description="Estimates from imported trades, not a tax return." trigger={<Button variant="ghost" size="sm">Cost estimates</Button>}>
          {costs}
        </FormSheet>
      )}
      <FormSheet title="Imports" description="Load older activity and see how far imports have got." trigger={<Button variant="outline" size="sm">Imports</Button>}>
        {imports}
      </FormSheet>
    </>
  );
}

/**
 * Below lg: History's occasional tools (imports, Spot cost estimates) as rows at the end of the list, each opening the
 * same sheet the desktop header opens, rather than a second "…" under the app bar's own. Closing a sheet hands focus
 * back to its row.
 */
export function HistoryTools({ imports, costs }: { imports: ReactNode; costs: ReactNode | null }) {
  const [open, setOpen] = useState<"imports" | "costs" | null>(null);
  const importsRow = useRef<HTMLButtonElement>(null);
  const costsRow = useRef<HTMLButtonElement>(null);
  // Each sheet hands focus back to the row that opened it.
  const backToImports = (event: Event) => {
    event.preventDefault();
    importsRow.current?.focus();
  };
  const backToCosts = (event: Event) => {
    event.preventDefault();
    costsRow.current?.focus();
  };
  return (
    <nav aria-label="History tools" className="flex flex-col">
      <RowButton ref={importsRow} divider icon={<FileUp />} description="Load older activity and see how far imports have got" onClick={() => setOpen("imports")}>
        Imports
      </RowButton>
      {costs && (
        <RowButton ref={costsRow} divider icon={<Calculator />} description="What your Spot trades cost, first in, first out" onClick={() => setOpen("costs")}>
          Cost estimates
        </RowButton>
      )}
      <Sheet open={open === "imports"} onOpenChange={(next) => setOpen(next ? "imports" : null)}>
        <FormSheetContent title="Imports" description="Load older activity and see how far imports have got." onClose={() => setOpen(null)} onCloseAutoFocus={backToImports}>
          {imports}
        </FormSheetContent>
      </Sheet>
      {costs && (
        <Sheet open={open === "costs"} onOpenChange={(next) => setOpen(next ? "costs" : null)}>
          <FormSheetContent wide title="Spot trade cost estimates" description="Estimates from imported trades, not a tax return." onClose={() => setOpen(null)} onCloseAutoFocus={backToCosts}>
            {costs}
          </FormSheetContent>
        </Sheet>
      )}
    </nav>
  );
}

export function ConfigureHistoryButton({ yesterday }: { yesterday: string }) {
  return <FormSheet trigger={<Button variant="outline" size="sm"><History />Set up import</Button>} title="Load Binance history" description="Choose a start date for Earn and crypto transfers, and list every Spot pair you have traded."><ConfigureForm yesterday={yesterday} /></FormSheet>;
}
export function ImportHoldingCostsButton({ disabled }: { disabled: boolean }) {
  const [running, setRunning] = useState(false), [status, setStatus] = useState("");
  const stopped = useRef(false);
  useEffect(() => () => { stopped.current = true; }, []);
  const run = async () => {
    stopped.current = false; setRunning(true); setStatus("Finding USDT Spot pairs for your current coins…");
    try {
      const setup = await prepareHoldingCosts();
      if (!setup.ok || !setup.jobs) { setStatus(setup.message ?? "Could not start the import."); return; }
      let failed = 0;
      for (const job of setup.jobs) {
        let more = true;
        while (more && !stopped.current) {
          setStatus(`Importing ${job.scope.slice(5)} purchase and sale history…`);
          const result = await continueInvestmentHistory(job.id);
          if (!result.ok) {
            if (result.message?.includes("rate limit")) { setStatus(result.message); return; }
            failed++; break;
          }
          more = Boolean(result.more);
        }
        if (stopped.current) break;
      }
      setStatus(stopped.current ? "Stopped. Saved progress is ready to resume on History." :
        `Spot cost import finished.${failed ? ` ${failed} streams need attention on History.` : ""}${setup.skipped?.length ? ` Not imported automatically: ${setup.skipped.join(", ")}. Add their pairs on History.` : ""} Add any other pairs you traded there too.`);
    } catch { setStatus("Import interrupted. Resume on History; saved trades are kept."); }
    finally { setRunning(false); }
  };
  return <div className="flex flex-col gap-2"><div className="flex flex-wrap gap-2">
    <Button variant="outline" disabled={disabled || running} onClick={run}><History />{running ? "Importing Spot costs…" : "Import Spot costs"}</Button>
    {running && <Button variant="outline" onClick={() => { stopped.current = true; setStatus("Stopping after this batch…"); }}>Stop</Button>}
  </div>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</div>;
}
function ConfigureForm({ yesterday }: { yesterday: string }) {
  const { state, pending, onSubmit, formKey } = useFormAction(configureInvestmentHistory);
  return <form key={formKey} onSubmit={onSubmit} className="flex flex-col gap-6">
    <FormField id="history-from" label="Earn and transfers: start date" description={`Choose your first investment date, from July 14, 2017 through ${dayLabel(yesterday)}.`}><DatePicker id="history-from" name="from" today={yesterday} disabled={pending} /></FormField>
    <FormField id="history-pairs" label="Spot trading pairs" description="Up to 20 pairs, separated by commas. Include pairs you no longer hold. Leave empty to import Earn and transfers only."><Input id="history-pairs" name="pairs" placeholder="BTCUSDT, ETHUSDT, SOLUSDT" maxLength={600} disabled={pending} /></FormField>
    <p className="text-sm text-muted-foreground">Each pair starts at its earliest available trade and keeps syncing new fills. Earn and completed crypto transfers import through {dayLabel(yesterday)} (UTC), in 30-day batches. Progress survives closing this page. Provider retention limits, delisted pairs, Convert, fiat/P2P and other products can leave gaps.</p>
    <FormFooter state={state} pending={pending}>Save history streams</FormFooter>
  </form>;
}
export function ContinueHistoryButton({ jobs }: { jobs: { id: string; scope: string; enabled: boolean }[] }) {
  const [running, setRunning] = useState(false), [status, setStatus] = useState("");
  const stopped = useRef(false);
  useEffect(() => () => { stopped.current = true; }, []);
  const run = async () => {
    stopped.current = false; setRunning(true);
    try {
      for (const job of jobs.filter((j) => j.enabled)) {
        let more = true;
        while (more && !stopped.current) {
          setStatus(`Importing ${job.scope.replace("spot:", "")}… You can stop after the current batch.`);
          const result = await continueInvestmentHistory(job.id);
          if (!result.ok) { setStatus(result.message ?? "Import paused. Retry later."); notify(result); return; }
          more = Boolean(result.more);
        }
        if (stopped.current) break;
      }
      setStatus(stopped.current ? "Stopped. Saved progress is ready to resume." : "Configured streams are caught up to the available data.");
    } catch { setStatus("Connection interrupted. Resume to continue from saved progress."); }
    finally { setRunning(false); }
  };
  return <div className="flex flex-col gap-2"><div className="flex gap-2"><Button variant="outline" size="sm" disabled={running || !jobs.some((j) => j.enabled)} onClick={run}>Fetch new trades</Button>
    {running && <Button variant="outline" onClick={() => { stopped.current = true; setStatus("Stopping after the current batch…"); }}>Stop</Button>}</div>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</div>;
}
export function HistoryToggle({ id, enabled }: { id: string; enabled: boolean }) {
  return <ImportAction action={() => setHistoryEnabled(id, !enabled)}>{enabled ? "Pause" : "Resume"}</ImportAction>;
}
export function ImportInvestmentButton() {
  return <FormSheet trigger={<Button variant="outline"><FileUp />Import IBKR history</Button>} title="Import historical IBKR report"
    description="Add older Activity Flex XML reports. Repeated reports preserve reviews and skip matching transaction IDs."><ReportForm /></FormSheet>;
}
function ReportForm() {
  const ref = useRef<HTMLFormElement>(null), [pending, startTransition] = useTransition();
  const [preview, setPreview] = useState<HistoryPreview | null>(null), [result, setResult] = useState<FormState | null>(null);
  const run = (commit: boolean) => {
    if (!ref.current?.reportValidity()) return;
    const data = new FormData(ref.current);
    startTransition(async () => {
      try {
        if (commit) { const saved = await importInvestmentReport(data); setResult(saved); notify(saved); if (saved.ok) { setPreview(null); ref.current?.reset(); } }
        else { setResult(null); setPreview(await previewInvestmentReport(data)); }
      } catch { setResult({ ok: false, message: "The report could not be imported. Retry safely; matching IDs are skipped." }); }
    });
  };
  return <form ref={ref} onSubmit={(e) => { e.preventDefault(); run(false); }} onChange={() => { setPreview(null); setResult(null); }} className="flex flex-col gap-6">
    <p className="text-sm text-muted-foreground">In IBKR Reports → Flex Queries, run an Activity query for each historical date range. Include Cash Transactions (all fields) and Trades (Executions, all fields), then export XML. Add Net Asset Value (NAV) in Base to chart the account&apos;s earlier days on Portfolio. Use consistent dates across accounts. Up to 2.5 MB and 25,000 entries per file; no 30-day limit. Current balances are unchanged.</p>
    <FormField id="investment-report" label="Activity Flex XML"><Input id="investment-report" name="file" type="file" accept=".xml,text/xml,application/xml" required disabled={pending} /></FormField>
    {preview?.ok && <>
      <Alert variant={preview.conflicts ? "destructive" : "default"}><AlertTitle>History preview</AlertTitle><AlertDescription>
        {preview.coverage ? `${dayRangeLabel(preview.coverage.from, preview.coverage.to)} · ` : ""}{preview.accounts?.length} account(s) · {preview.total} entries · {preview.duplicates} already imported{preview.navDays ? ` · ${preview.navDays} days of NAV` : ""}.
        {preview.conflicts ? ` ${preview.conflicts} changed records must be checked before importing.` : " Old and overlapping reports can be imported safely."}
      </AlertDescription></Alert>
      <Table><TableHeader><TableRow><TableHead>Activity</TableHead><TableHead>Amount</TableHead></TableRow></TableHeader><TableBody>
        {preview.entries?.map((e) => <TableRow key={`${e.accountKey}:${e.externalId}`}><TableCell>{dayRangeLabel(e.occurredOn, e.occurredOn)}<br />{e.description}</TableCell><TableCell><NativeAmount value={e.amount} currency={e.currency} /></TableCell></TableRow>)}
      </TableBody></Table><p className="text-xs text-muted-foreground">Preview shows the first 10 entries. Imported report ranges are recorded on History.</p>
      <Button type="button" disabled={pending || Boolean(preview.conflicts)} onClick={() => run(true)}>Import full report</Button>
    </>}
    {(result?.message || preview?.message) && <p role="status" className="text-sm">{result?.message ?? preview?.message}</p>}
    <Button type="submit" variant="outline" disabled={pending}>Preview report</Button>
  </form>;
}
