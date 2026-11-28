import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Coins, Gift, Landmark, Percent, Receipt, Search, Shapes, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { SearchField, SearchFieldInput, SearchFieldSubmit } from "@/components/ui/search-field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getConnections, getFx } from "@/lib/dal";
import { fxToPhp } from "@/lib/finance/calc";
import { PROVIDER_META, SYNC_PROVIDERS, plainSyncError, type SyncProvider } from "@/lib/finance/connections/meta";
import { dayLabel, dayRangeLabel, todayManila } from "@/lib/finance/dates";
import { getInvestmentHistory } from "@/lib/finance/imports/dal";
import { utcYesterday } from "@/lib/finance/imports/history-service";
import type { EntryKind } from "@/lib/finance/imports/types";
import { amountInUsd, unitPricesUsd } from "@/lib/finance/returns";
import { PortfolioSections } from "../../_components/admin-nav";
import { DayHeader, FlowAmount, ListCard, RowAmount } from "../../_components/day-header";
import { FilterLinks } from "../../_components/filter-links";
import { ActiveFilters, ConfigureHistoryButton, ContinueHistoryButton, FiltersSheet, HistoryHeaderActions, HistoryToggle, HistoryTools, ImportHoldingCostsButton, ImportInvestmentButton } from "../../_components/history-controls";
import { NativeAmount } from "../../_components/import-controls";
import { entryKindLabel, entryStatusLabel } from "../../_components/labels";
import { dayHeading, foldFees, historyMeta, historyTitle, smallLabel, splitSmall, statementTitle } from "../../_components/portfolio-format";
import { Recorded, Worth, WorthAmount, type RowTone } from "../../_components/portfolio-rows";
import { SmallAmounts } from "../../_components/small-amounts";
import { recordedPesos } from "../../_components/recorded-pesos";
import { EmptyState, InfoNote, Money, PageHeader, PrivateFigure, formatWhole } from "../../_components/ui";

export const metadata: Metadata = { title: "History" };
export const maxDuration = 120;

const providerName = (provider: string) => PROVIDER_META[provider as SyncProvider]?.name ?? provider;

/** The types people look for, grouped; anything else still shows under All. */
const TYPES: readonly { value: string; label: string; kinds: readonly EntryKind[] }[] = [
  { value: "trade", label: "Trades", kinds: ["trade"] },
  { value: "income", label: "Dividends & interest", kinds: ["dividend", "interest"] },
  { value: "reward", label: "Rewards", kinds: ["reward"] },
  { value: "fee", label: "Fees", kinds: ["fee", "tax"] },
  { value: "transfer", label: "Transfers", kinds: ["transfer"] },
];

/** What was earned: green when it comes in. Everything else only moved money (a trade, a transfer, a fee): ink. */
const EARNED_KINDS: ReadonlySet<string> = new Set(["reward", "dividend", "interest"]);

/** A row's leading icon, so a long list can be scanned by what happened. */
function kindIcon(kind: string, amount: number): LucideIcon {
  switch (kind) {
    case "trade": return ArrowLeftRight;
    case "reward": return Gift;
    case "dividend": return Coins;
    case "interest": return Percent;
    case "fee": return Receipt;
    case "tax": return Landmark;
    case "transfer": return amount < 0 ? ArrowUpRight : ArrowDownLeft;
    default: return Shapes;
  }
}

export default async function InvestmentHistoryPage({ searchParams }: { searchParams: Promise<{ provider?: string; page?: string; q?: string; type?: string }> }) {
  const params = await searchParams, provider = params.provider === "ibkr" || params.provider === "binance" || params.provider === "hyperliquid" ? params.provider : "all";
  const page = /^\d{1,5}$/.test(params.page ?? "") ? Number(params.page) : 0;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const type = TYPES.find((t) => t.value === params.type) ?? null;
  const [data, connections, fx] = await Promise.all([getInvestmentHistory(provider, page, q, type?.kinds), getConnections(), getFx()]);
  const href = (next: { provider?: string; type?: string | null; page?: number; q?: string } = {}) => {
    const query = new URLSearchParams({ provider: next.provider ?? provider, page: String(next.page ?? 0) });
    const nextType = next.type === undefined ? type?.value : next.type;
    if (nextType) query.set("type", nextType);
    const nextQ = next.q ?? q;
    if (nextQ) query.set("q", nextQ);
    return `/admin/history?${query}`;
  };
  // A failing connection can't fetch anything new, so it can't honestly call itself caught up.
  const binanceFailing = Boolean(connections.find((c) => c.provider === "binance")?.error);
  // A zero-amount row is a broker's empty twin of the real charge beside it, and only reads as a duplicate.
  const entries = data.entries.filter((e) => e.provider !== "ibkr" || Math.abs(Number(e.amount)) >= 0.005);
  const anyTrade = entries.some((e) => e.trade);

  // Phones lead with pesos: an entry posted to the Overview (a dividend, its tax, a commission) as it was recorded there, to
  // the centavo, so it reads the same as on the Overview; the rest at today's prices (from your own balances) and rates.
  const recorded = await recordedPesos(entries.filter((e) => e.status === "posted").map((e) => e.id));
  const prices = unitPricesUsd(connections.flatMap((c) => c.snapshot?.positions ?? []), fx);
  const usdRate = fxToPhp(fx, "USD");
  const base = usdRate == null ? "USD" : "PHP";
  const worth = (amount: number, currency: string) => {
    const usd = amountInUsd(amount, currency, prices, fx);
    return usd == null ? null : usdRate == null ? usd : usd * usdRate;
  };
  const today = todayManila();
  // Phones: each fill's fee rides on the fill's own row ("… · fee ₱26") instead of a row of its own after it.
  const { rows: listed, fees } = foldFees(entries);
  const byDay = new Map<string, typeof entries>();
  for (const e of listed) byDay.set(e.occurredOn, [...(byDay.get(e.occurredOn) ?? []), e]);
  // A folded fee in the list's terms: its worth at today's prices, or, without a price, the coin amount itself.
  const feeText = (list: typeof entries) => {
    const values = list.map((f) => worth(Math.abs(f.amount), f.currency));
    if (values.every((v) => v != null)) {
      const total = values.reduce<number>((sum, v) => sum + v!, 0);
      return total < 1 ? <PrivateFigure>{`< ${formatWhole(1, base)}`}</PrivateFigure> : <Money value={total} currency={base} whole />;
    }
    return list.map((f, i) => <span key={f.id}>{i > 0 && " + "}<Recorded value={Math.abs(f.amount)} currency={f.currency} signed={false} /></span>);
  };

  const accountLinks = ["all", ...SYNC_PROVIDERS].map((p) => ({ key: p, label: p === "all" ? "All accounts" : providerName(p), href: href({ provider: p }), active: provider === p }));
  const typeLinks = [{ key: "all", label: "All types", href: href({ type: null }), active: !type }, ...TYPES.map((t) => ({ key: t.value, label: t.label, href: href({ type: t.value }), active: type?.value === t.value }))];
  // Functions, not shared elements: the desktop header and the phone's sheets each get their own copy.
  const statuses = () => (
    <>
      <p><strong>Posted</strong>: on your Overview as income or spending, in pesos as recorded there.</p>
      <p><strong>Reviewed</strong>: filed as investment activity, not spending.</p>
      <p><strong>Transfer</strong>: money moved between your own accounts.</p>
      <p><strong>Pending</strong>: waiting for AI to file it.</p>
      <p><strong>Ignored</strong>: left out of every total.</p>
    </>
  );

  // The same two sheets open from the header's buttons on a desktop and from the "…" on a phone.
  const costs = () => (
    <div className="flex flex-col gap-4">
      <InfoNote label="About estimates" title="How these are estimated">
        <p>First in, first out within each account and pair, in the coin it was bought with. These are estimates from imported trades, not a portfolio or tax return.</p>
        <p>Transfers, rewards, Convert and trades in other pairs can change the real cost. Fees paid in a third coin are shown separately in the activity.</p>
      </InfoNote>
      <Table><TableHeader><TableRow><TableHead>Pair</TableHead><TableHead className="text-right">Unsold from these buys</TableHead><TableHead className="text-right">Their cost</TableHead><TableHead className="text-right">Realized estimate</TableHead></TableRow></TableHeader><TableBody>
        {data.fifo.map((f) => <TableRow key={`${f.accountKey}:${f.symbol}`}><TableCell>{f.symbol}<br />{(f.unmatched > 0 || f.externalFees > 0) && <span className="text-xs text-warning-text">{[f.unmatched > 0 && `${f.unmatched} ${f.unmatched === 1 ? "sale" : "sales"} with no matching buy`, f.externalFees > 0 && `${f.externalFees} ${f.externalFees === 1 ? "fee" : "fees"} in another coin`].filter(Boolean).join(" · ")}</span>}</TableCell>
          <TableCell className="text-right"><NativeAmount value={f.remaining} currency={f.baseAsset} crypto /></TableCell><TableCell className="text-right"><NativeAmount value={f.cost} currency={f.quoteAsset} crypto /></TableCell>
          <TableCell className="text-right">{f.unmatched ? "Purchase history incomplete" : f.realized === 0 ? "—" : <NativeAmount value={f.realized} currency={f.quoteAsset} crypto />}</TableCell></TableRow>)}
      </TableBody></Table>
    </div>
  );
  const imports = () => (
    <div className="flex flex-col gap-6">
      <section aria-label="Binance imports" className="flex flex-col items-start gap-3">
        <div className="flex w-full items-center justify-between gap-2"><h3 className="font-display uppercase">Binance</h3>
          <InfoNote label="About imports" title="How Binance history loads">
            <p>Spot starts at the earliest trade for each pair you set up. Earn and crypto transfers use the dates you pick. Daily sync keeps going from where it stopped.</p>
            <p>A finished import means Binance returned everything available for that stream, not that every product or date is covered.</p>
          </InfoNote>
        </div>
        <div className="flex flex-wrap items-center gap-2"><ConfigureHistoryButton yesterday={utcYesterday()} /><ImportHoldingCostsButton disabled={false} /></div>
        {!data.jobs.length ? <p className="text-sm text-muted-foreground">Connect Binance, then set up its import above. Include pairs you sold out of.</p> : <>
          <ContinueHistoryButton jobs={data.jobs.map(({ id, scope, enabled }) => ({ id, scope, enabled }))} />
          <div className="flex w-full flex-col gap-4">
            {data.jobs.map((job) => <div key={job.id} className="flex flex-wrap items-center justify-between gap-3"><div>
              <p className="font-mono text-sm">{job.scope === "activity" ? "Earn + crypto transfers" : job.scope.slice(5)} · <Badge variant={job.error ? "destructive" : job.completedAt && !binanceFailing ? "success" : "outline"}>{!job.enabled ? "Paused" : job.error ? "Needs attention" : binanceFailing ? "Waiting on Binance" : job.completedAt ? "Caught up" : "In progress"}</Badge></p>
              <p className="text-sm text-muted-foreground">{job.scope === "activity" ? dayRangeLabel(job.fromDate, job.toDate) : "All available trades"}{job.lastSyncedAt ? ` · Last run ${dayLabel(job.lastSyncedAt.toISOString().slice(0, 10))}` : ""}</p>
              {job.error && <p className="text-sm text-destructive">{plainSyncError("Binance", job.error)}</p>}
            </div><HistoryToggle id={job.id} enabled={job.enabled} /></div>)}
          </div>
        </>}
      </section>
      <section aria-label="What's imported" className="flex flex-col items-start gap-3">
        <div className="flex w-full items-center justify-between gap-2"><h3 className="font-display uppercase">What&apos;s imported</h3>
          <InfoNote label="About dates" title="About these dates">
            <p>First and last record show the stored date span, not unbroken coverage. Upload more IBKR reports for missing periods; imports keep anything you already reviewed.</p>
          </InfoNote>
        </div>
        {data.coverage.map((c) => <p key={c.provider} className="text-sm">{providerName(c.provider)} · {c.total} entries · {dayRangeLabel(c.from, c.to)}</p>)}
        {!data.coverage.length && <p className="text-sm text-muted-foreground">No investment history imported yet.</p>}
        {data.reports.map((r) => <p key={r.id} className="text-sm text-muted-foreground">IBKR report · {dayRangeLabel(r.fromDate, r.toDate)} · {r.entries} entries</p>)}
        <ImportInvestmentButton />
      </section>
    </div>
  );
  const filtersOn = (provider !== "all" ? 1 : 0) + (type ? 1 : 0);

  return <>
    {/* Below lg these move under the tabs (the "…" beside the filters), so the tabs sit in the same place on every Portfolio view. */}
    <PageHeader title="Portfolio">
      <span className="contents max-lg:hidden">
        <HistoryHeaderActions imports={imports()} costs={data.fifo.length > 0 ? costs() : null} />
      </span>
    </PageHeader>
    <PortfolioSections />

    {/*
      Phones and tablets: the search row every list has (the field, then Filters at its height; History's tools end the
      page), the filters that are on as chips that clear them, then the list.
    */}
    <div className="mb-4 flex flex-col gap-3 lg:hidden">
      <Form action="/admin/history" role="search">
        <input type="hidden" name="provider" value={provider} />
        {type && <input type="hidden" name="type" value={type.value} />}
        <SearchField>
          <SearchFieldInput key={q} name="q" defaultValue={q} placeholder="Search history…" aria-label="Search history" autoComplete="off" clearHref={q ? href({ q: "" }) : undefined} />
          <FiltersSheet active={filtersOn} groups={[{ label: "Account", links: accountLinks }, { label: "Type", links: typeLinks }]}>
            <section aria-label="Statuses" className="flex flex-col gap-2 text-sm">
              <h3 className="font-semibold">Statuses</h3>
              <p className="text-muted-foreground">A row names its status when it isn&apos;t Reviewed, the usual one for investment activity.</p>
              {statuses()}
            </section>
          </FiltersSheet>
          <SearchFieldSubmit />
        </SearchField>
      </Form>
      {(filtersOn > 0 || q) && (
        <ActiveFilters
          count={`${data.total} ${data.total === 1 ? "entry" : "entries"}`}
          filters={[
            ...(provider !== "all" ? [{ key: "provider", label: providerName(provider), href: href({ provider: "all" }), name: `Show all accounts, not only ${providerName(provider)}` }] : []),
            ...(type ? [{ key: "type", label: type.label, href: href({ type: null }), name: `Show all types, not only ${type.label}` }] : []),
          ]}
        />
      )}
    </div>

    <div className="mb-2 flex flex-wrap items-center gap-2 max-lg:hidden">
      <FilterLinks label="Filter by account" links={accountLinks} />
      <Form action="/admin/history" role="search" className="w-full sm:ml-auto sm:w-64">
        <input type="hidden" name="provider" value={provider} />
        {type && <input type="hidden" name="type" value={type.value} />}
        <ButtonGroup className="w-full">
          <Input key={q} name="q" type="search" defaultValue={q} placeholder="Search history…" aria-label="Search history" autoComplete="off" />
          <Button type="submit" variant="outline" size="icon" aria-label="Search"><Search /></Button>
        </ButtonGroup>
      </Form>
    </div>
    <div className="mb-4 flex flex-wrap items-center gap-2 max-lg:hidden">
      <FilterLinks label="Filter by type" links={typeLinks} />
      <InfoNote label="What the statuses mean" title="Statuses">{statuses()}</InfoNote>
    </div>

    {!entries.length ? <EmptyState title={q || type ? "No matching history" : "No history in this view"}>{q || type ? "Try another word or type, or clear the filter." : "Import a report or continue a connected account’s history."}</EmptyState> : <>
      {/*
        Phones: the list is the page (no card around a feed this long), grouped by day under headers that stay under
        Portfolio's tabs while their day scrolls by (a day of trades, fees and transfers doesn't add up to one figure,
        so no day total); each row leads with pesos, what was recorded under it; the meta line is "kind · account".
        Green is only for what was earned (rewards, dividends, interest); trades, transfers and fees are ink (decision 3
        of .mobile-ux/R5-SPEC.md). A day's rewards worth under the small-amount threshold (one rule with Holdings and
        Earnings) fold into one "N small rewards" row at its end.
      */}
      <ListCard variant="page" className="mb-4 md:hidden">
        <p className="text-muted-foreground type-meta">In {base === "PHP" ? "pesos" : "US dollars"} at today&apos;s prices, the original under each</p>
        {[...byDay].map(([day, list]) => {
          const toneOf = (e: (typeof list)[number]): RowTone => (e.status === "ignored" ? "muted" : EARNED_KINDS.has(e.kind) ? "flow" : "ink");
          // Pesos as recorded for an entry posted to the Overview, otherwise at today's prices.
          const pesosOf = (e: (typeof list)[number]) => {
            const kept = recorded.get(e.id);
            return kept != null ? Math.sign(e.amount) * kept : worth(e.amount, e.currency);
          };
          const { shown, small } = splitSmall(list, (e) => (e.kind === "reward" && e.status !== "ignored" ? pesosOf(e) : null), base);
          const row = (e: (typeof list)[number]) => {
            const Icon = kindIcon(e.kind, e.amount);
            const title = historyTitle(e);
            const account = providerName(e.provider);
            const fee = fees.get(e.id);
            const kept = recorded.get(e.id);
            const tone = toneOf(e);
            return (
              <Item key={e.id} size="row">
                <ItemMedia>
                  <Icon aria-hidden className="size-4 text-muted-foreground" />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    <span className="line-clamp-2 group-data-[private=true]/shell:blur-sm">{title}</span>
                  </ItemTitle>
                  <ItemDescription clamp="none">
                    <MetaList items={[...historyMeta(e, title.startsWith(account) ? "" : account).split(" · "), fee && <>fee {feeText(fee)}</>]} />
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  {kept != null ? (
                    <RowAmount
                      php={tone === "ink" ? <Money value={Math.sign(e.amount) * kept} signed /> : <FlowAmount value={Math.sign(e.amount) * kept} muted={tone === "muted"} />}
                      original={e.currency === "PHP" ? undefined : <Recorded value={e.amount} currency={e.currency} />}
                    />
                  ) : (
                    <WorthAmount amount={e.amount} currency={e.currency} value={worth(e.amount, e.currency)} base={base} tone={tone} />
                  )}
                </ItemActions>
              </Item>
            );
          };
          return (
            <section key={day} aria-label={dayHeading(day, today)}>
              <DayHeader as="h2" sticky day={day} today={today} />
              {shown.length > 0 && <ItemGroup>{shown.map(row)}</ItemGroup>}
              {small.length > 0 && (
                <SmallAmounts
                  summary={
                    <>
                      <span className="font-medium">{small.length} small rewards</span>
                      <span className="text-muted-foreground"> · {smallLabel(base)}</span>
                    </>
                  }
                  total={<Worth value={small.reduce((sum, e) => sum + (pesosOf(e) ?? 0), 0)} base={base} tone="flow" />}
                >
                  <ItemGroup aria-label={`${dayHeading(day, today)}: small rewards`}>{small.map(row)}</ItemGroup>
                </SmallAmounts>
              )}
            </section>
          );
        })}
      </ListCard>
      <Card className="mb-4 gap-0 overflow-hidden py-0 max-md:hidden"><Table>
        <TableHeader><TableRow><TableHead>Activity</TableHead>{anyTrade && <TableHead className="hidden lg:table-cell">Trade</TableHead>}<TableHead className="text-right">Amount</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead></TableRow></TableHeader><TableBody>
          {/* The broker's wording in plain words (the Overview's name for the same entry); the original on hover. The Trade
              column has the fill's size and price, so the title doesn't repeat them. */}
          {entries.map((e) => <TableRow key={e.id}><TableCell className="whitespace-normal"><span title={e.description} className="group-data-[private=true]/shell:blur-sm">{statementTitle(e.description)}</span><br /><span className="text-xs text-muted-foreground">{dayRangeLabel(e.occurredOn, e.occurredOn)} · {providerName(e.provider)} · {entryKindLabel(e.kind)}<span className="sm:hidden"> · {entryStatusLabel(e.status)}</span></span></TableCell>
            {anyTrade && <TableCell className="hidden lg:table-cell">{e.trade ? <><NativeAmount value={e.trade.quantity} currency={e.trade.baseAsset} crypto /><br /><span className="text-xs">@ <NativeAmount value={e.trade.price} currency={e.trade.quoteAsset} crypto /></span></> : ""}</TableCell>}
            <TableCell className="text-right"><NativeAmount value={e.amount} currency={e.currency} crypto={e.provider !== "ibkr"} /></TableCell><TableCell className="hidden sm:table-cell"><Badge variant="outline">{entryStatusLabel(e.status)}</Badge></TableCell></TableRow>)}
        </TableBody></Table></Card>
    </>}
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{data.total} {data.total === 1 ? "entry" : "entries"} · page {page + 1} of {Math.max(1, Math.ceil(data.total / 50))}</p><div className="flex gap-2">
      {page > 0 && <Button asChild variant="outline" size="sm"><Link href={href({ page: page - 1 })}>Previous</Link></Button>}{(page + 1) * 50 < data.total && <Button asChild variant="outline" size="sm"><Link href={href({ page: page + 1 })}>Next</Link></Button>}
    </div></div>
    {/* Below lg History's occasional tools end the page as rows (from lg they're the header's buttons). */}
    <div className="mt-4 lg:hidden">
      <HistoryTools imports={imports()} costs={data.fifo.length > 0 ? costs() : null} />
    </div>
  </>;
}
