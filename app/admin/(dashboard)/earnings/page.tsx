import type { Metadata } from "next";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getConnections, getFx, getRecordedMonths } from "@/lib/dal";
import { fxToPhp, sumInPhp } from "@/lib/finance/calc";
import { CURRENCIES } from "@/lib/finance/constants";
import { currentMonth, isMonth, monthLabel } from "@/lib/finance/dates";
import { getEarnings } from "@/lib/finance/imports/dal";
import { amountInUsd, unitPricesUsd } from "@/lib/finance/returns";
import { PortfolioSections } from "../../_components/admin-nav";
import { EarningsMonth } from "../../_components/earnings-month";
import { FilterLinks, SegmentedLinks } from "../../_components/filter-links";
import { openingMonth } from "../../_components/nav";
import { NativeAmount } from "../../_components/import-controls";
import { GroupHeader, NoFigure, ValuedList, type ValuedRow } from "../../_components/portfolio-rows";
import { HowItWorks, PhoneHeadline } from "../../_components/portfolio-summary";
import { EmptyState, InfoNote, Money, MonthPicker, PageHeader, Panel, StatCards } from "../../_components/ui";

export const metadata: Metadata = { title: "Earnings" };

type EarningsRow = Awaited<ReturnType<typeof getEarnings>>["rows"][number];
type Column = readonly [label: string, key: Exclude<keyof EarningsRow, "currency">];

const EARNED: readonly Column[] = [["Earn rewards", "rewards"], ["Dividends", "dividends"], ["Interest", "interest"], ["Realized P/L", "realized"]];
const FLOWS: readonly Column[] = [["Net contributions", "contributions"], ["Fees", "fees"], ["Taxes", "taxes"]];
const isFiat = (currency: string) => (CURRENCIES as readonly string[]).includes(currency);
const has = (r: EarningsRow, key: Column[1]) => r[key] != null && r[key] !== 0;

/** Only the columns and rows with something in them: a table of zeros hides what's there. */
function AmountsTable({ rows, columns }: { rows: EarningsRow[]; columns: readonly Column[] }) {
  // Fees and taxes are kept as positive totals; they read as what they are, money out.
  const shownValue = (r: EarningsRow, key: Column[1]) => (key === "fees" || key === "taxes" ? -r[key]! : r[key]!);
  const shown = columns.filter(([, key]) => rows.some((r) => has(r, key)));
  const kept = rows.filter((r) => shown.some(([, key]) => has(r, key)));
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Asset</TableHead>{shown.map(([label]) => <TableHead key={label} className="text-right">{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{kept.map((r) => <TableRow key={r.currency}><TableCell>{r.currency}</TableCell>{shown.map(([label, key]) => <TableCell key={label} className="text-right font-mono">{has(r, key) ? <NativeAmount value={shownValue(r, key)} currency={r.currency} crypto={!isFiat(r.currency)} /> : ""}</TableCell>)}</TableRow>)}</TableBody>
    </Table>
  );
}

/** Server Actions run under the calling page's limit (⌘K can sync from any page); see lib/finance/deadline.ts. */
export const maxDuration = 120;

export default async function EarningsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams, current = currentMonth(), month = isMonth(params.month) ? params.month : current;
  // All time unless a month was chosen: this month is usually empty until statements arrive.
  const allTime = !isMonth(params.month);
  const [data, fx, recorded, connections] = await Promise.all([getEarnings(allTime ? null : month), getFx(), getRecordedMonths(), getConnections()]);
  const startMonth = openingMonth(recorded, current) ?? current;
  const any = (columns: readonly Column[]) => data.rows.some((r) => columns.some(([, key]) => has(r, key)));
  // One answer to "what did I earn?": everything earned, coins included at today's prices from your own balances.
  const prices = unitPricesUsd(connections.flatMap((c) => c.snapshot?.positions ?? []), fx);
  const usdToPhp = fxToPhp(fx, "USD");
  const earnedOf = (r: EarningsRow) => r.rewards + r.dividends + r.interest + (r.realized ?? 0);
  const earnedRows = data.rows.filter((r) => earnedOf(r) !== 0);
  const valued = earnedRows.map((r) => ({ currency: r.currency, usd: amountInUsd(earnedOf(r), r.currency, prices, fx) }));
  const unvalued = valued.filter((v) => v.usd == null).map((v) => v.currency);
  const earnedPhp = usdToPhp == null || !earnedRows.length ? null : valued.reduce((sum, v) => sum + (v.usd ?? 0), 0) * usdToPhp;
  const costs = sumInPhp(fx, data.rows.filter((r) => isFiat(r.currency)).map((r) => ({ amount: r.fees + r.taxes, currency: r.currency })));
  const coins = data.rows.filter((r) => !isFiat(r.currency) && r.rewards !== 0).length;
  const period = allTime ? "all time" : monthLabel(month);

  // Phones: each asset's worth in the page currency leads (today's prices and rates), its own units under it.
  const base = usdToPhp == null ? "USD" : "PHP";
  const worth = (amount: number, currency: string) => {
    const usd = amountInUsd(amount, currency, prices, fx);
    return usd == null ? null : usdToPhp == null ? usd : usd * usdToPhp;
  };
  const parts = (r: EarningsRow, columns: readonly Column[]) => columns.filter(([, key]) => has(r, key)).map(([label]) => label).join(" · ");
  const earnedList: ValuedRow[] = earnedRows.map((r) => ({ key: r.currency, label: r.currency, detail: parts(r, EARNED), amount: earnedOf(r), currency: r.currency, value: worth(earnedOf(r), r.currency) }));
  const moneyIn: ValuedRow[] = data.rows.filter((r) => r.contributions !== 0).map((r) => ({ key: r.currency, label: r.currency, amount: r.contributions, currency: r.currency, value: worth(r.contributions, r.currency) }));
  const paid: ValuedRow[] = data.rows.filter((r) => r.fees + r.taxes !== 0).map((r) => ({ key: r.currency, label: r.currency, detail: parts(r, FLOWS.slice(1)), amount: -(r.fees + r.taxes), currency: r.currency, value: worth(-(r.fees + r.taxes), r.currency) }));

  const periodLinks = [
    { key: "all", label: "All time", href: "/admin/earnings", active: allTime },
    { key: "month", label: "By month", href: `/admin/earnings?month=${allTime ? startMonth : month}`, active: !allTime },
  ];
  // A function, so the desktop's note and the phone's each get their own copy.
  const howItWorks = (phone: boolean) => <>
    <p>Gains and losses on what you still own are on <Link href="/admin/holdings" className="underline underline-offset-4">Holdings</Link>; estimated results of past coin trades are on <Link href="/admin/history" className="underline underline-offset-4">History</Link>.</p>
    <p>Totals cover imported Binance, IBKR and Hyperliquid records {allTime ? "across all imported dates" : "for this month"}, in their original currency, including activity AI hasn&apos;t filed yet. Ignored entries are excluded.</p>
    <p>{phone ? "Net deposits are" : "Contributions count"} deposits less withdrawals filed as transfers; transfers between your own investment accounts are excluded. {phone ? "They only moved money in or out, so they aren't earnings. " : ""}For the return with transfers taken out, see the Return {phone ? "line" : "card"} on <Link href="/admin/holdings" className="underline underline-offset-4">Holdings</Link>.</p>
    {phone
      ? <p>The net is what you earned minus every fee and tax, in cash or in coins. IBKR&apos;s realized P/L already includes its commissions on sales, so those are taken off twice and the net reads a little low. Hyperliquid&apos;s realized P/L is before trade fees, and perp funding is under Interest.</p>
      : <p>IBKR realized P/L already includes trade commissions: fees are shown separately, not to be subtracted again. Hyperliquid&apos;s realized P/L is before trade fees, and perp funding is under Interest.</p>}
    <p>The peso total is an estimate at today&apos;s exchange rate, so it can move. Entries on the Overview are different: each keeps the rate from when it was recorded, so their totals don&apos;t change.</p>
    <p>The headline values coins at today&apos;s prices, taken from your own balances, not at the price on the day you received them; {phone ? "the lists show each coin's own amount under its worth" : "the tables keep coin amounts"}. Binance per-pair cost estimates are in <Link href="/admin/history" className="underline underline-offset-4">History</Link>.</p>
  </>;
  // The answer the page exists for, on phones: what you earned less everything it cost, fees paid in coins included, so
  // the headline is what its label says. Both sides at today's prices and rates (said once, under the headline).
  const earnedValue = earnedRows.length ? earnedPhp : 0;
  const paidValues = data.rows.filter((r) => r.fees + r.taxes !== 0).map((r) => ({ currency: r.currency, value: worth(r.fees + r.taxes, r.currency) }));
  const paidTotal = paidValues.reduce((sum, v) => sum + (v.value ?? 0), 0);
  const unpricedPaid = paidValues.filter((v) => v.value == null).map((v) => v.currency);
  const net = earnedValue == null || usdToPhp == null ? null : earnedValue - paidTotal;
  const earnedDetail = earnedPhp == null ? undefined : <>
    <p>Earned: rewards, dividends, interest and realized P/L, before fees and tax: <Money value={earnedPhp} signed />.{coins > 0 && " Coins are valued from your own balances today, not at the price on the day you received them."}</p>
    {unvalued.length > 0 && <p>Leaves out {unvalued.join(", ")}: no price today.</p>}
  </>;
  const paidDetail = paidValues.length === 0 ? undefined : <>
    <p>Fees and taxes: every fee and withholding tax, in cash or in coins: <Money value={-paidTotal} signed />. Each is listed under Deposits and costs.</p>
    {unpricedPaid.length > 0 && <p>Leaves out {unpricedPaid.join(", ")}: no price today.</p>}
  </>;

  return <>
    {/* Below lg the month moves under the tabs, so the tabs sit in the same place on every Portfolio view. */}
    <PageHeader title="Portfolio">
      <span className="contents max-lg:hidden">
        {!allTime && <MonthPicker month={month} current={current} href={(m) => `/admin/earnings?month=${m}`} />}
      </span>
    </PageHeader>
    <PortfolioSections />
    <div className="mb-4 flex flex-wrap items-center gap-2 max-lg:hidden">
      <FilterLinks label="Earnings period" links={periodLinks} />
      <InfoNote title="How earnings add up">{howItWorks(false)}</InfoNote>
    </div>
    {/*
      Phones: the period is a view switch (segmented, the row's width), then the month as a sheet. How earnings add up
      ends the page as a row, so it never wraps under the switch at the top.
    */}
    <div className="mb-4 flex flex-col items-start gap-3 lg:hidden">
      <SegmentedLinks label="Earnings period" links={periodLinks} fill />
      {!allTime && <EarningsMonth month={month} current={current} base="/admin/earnings?month=" />}
    </div>
    {!any(EARNED) && !any(FLOWS) ? (
      <EmptyState title={allTime ? "No imported earnings yet" : "No earnings this month"}>{allTime ? "Connect Binance, IBKR or Hyperliquid to start collecting rewards, dividends and trade results." : "Try All time, or another month."}</EmptyState>
    ) : (
      <>
        {/*
          Phones: the net is the hero, earned and paid under it. The page's one caveat, that everything is valued at
          today's prices and rates, is said once, under the headline; the lists below don't repeat it.
        */}
        <PhoneHeadline
          name="Earnings summary"
          hero={{
            label: "Net after fees and taxes",
            value: net == null ? <NoFigure /> : <Money value={net} signed estimate />,
            hint: net == null ? "Needs a US dollar exchange rate" : `${allTime ? "All time" : monthLabel(month)}, at today's prices and rates`,
            // The hero's ⓘ explains the net and both of its parts (the pair under it has none of its own).
            detail: net == null ? undefined : <>
              <p>What you earned minus every fee and tax, coins included, {period}, at today&apos;s prices and rates: <Money value={net} signed />.</p>
              {earnedDetail}
              {paidDetail}
              <p>IBKR&apos;s realized P/L already includes its commissions on sales, so those count twice here and the net can read a little low.</p>
            </>,
          }}
          pair={[
            {
              label: "Earned",
              value: earnedPhp == null ? <NoFigure label={earnedRows.length ? undefined : "None"} /> : <Money value={earnedPhp} signed tone whole />,
              hint: !earnedRows.length ? "Nothing earned yet" : earnedPhp == null ? "Needs a US dollar rate" : `Before fees and tax${unvalued.length ? " · partial" : ""}`,
            },
            {
              label: "Fees and taxes",
              value: paidValues.length === 0 ? <NoFigure label="None" /> : <Money value={-paidTotal} signed whole />,
              hint: paidValues.length === 0 ? "None paid" : `Cash and coins${unpricedPaid.length ? " · partial" : ""}`,
            },
          ]}
        />
        <div className="max-lg:hidden">
          <StatCards
            items={[
              {
                label: unvalued.length ? "Earned from investments, partial" : "Earned from investments",
                value: earnedPhp == null ? <NoFigure label={earnedRows.length ? undefined : "None"} /> : <Money value={earnedPhp} signed tone estimate />,
                primary: true,
                hint: !earnedRows.length ? `Nothing earned ${allTime ? "yet" : `in ${monthLabel(month)}`}` : earnedPhp == null ? "Needs a US dollar exchange rate" : `${allTime ? "All time" : monthLabel(month)}, before fees and tax`,
                detail: earnedPhp == null ? undefined : <>
                  <p>Rewards, dividends, interest and realized P/L, {period}, before fees and tax.</p>
                  <p>An estimate at today&apos;s prices and rates{coins > 0 && ", coins included"}: coins are valued from your own balances, not at the price on the day you received them.</p>
                  {unvalued.length > 0 && <p>Leaves out {unvalued.join(", ")}: no price today.</p>}
                </>,
              },
              {
                label: "Fees and taxes",
                value: costs.total === 0 ? <NoFigure label="None" /> : <Money value={-costs.total} signed estimate />,
                hint: costs.total === 0 ? "None in this period" : "Cash fees and taxes",
                detail: costs.total === 0 ? undefined : <p>Cash fees and withholding tax, at today&apos;s exchange rate. IBKR&apos;s trade commissions are already in its realized P/L, so they aren&apos;t taken off twice.</p>,
              },
            ]}
          />
        </div>
        <p className="mb-4 text-sm text-muted-foreground max-lg:hidden">Gains and losses on what you still own are on <Link href="/admin/holdings" className="underline underline-offset-4">Holdings</Link>; estimated results of past coin trades are on <Link href="/admin/history" className="underline underline-offset-4">History</Link>.</p>
        <div className="flex flex-col gap-6 max-lg:gap-4">
          {any(EARNED) && (
            <Panel title="What you earned">
              <div className="max-md:hidden"><AmountsTable rows={data.rows} columns={EARNED} /></div>
              <div className="md:hidden">
                <ValuedList rows={earnedList} base={base} label="What you earned, by asset" />
              </div>
            </Panel>
          )}
          {any(FLOWS) && (
            // Deposits only moved money in; they aren't earnings, so their rows are ink, never the green of what you
            // earned (decision 3 of .mobile-ux/R5-SPEC.md). Its two parts open with the one sub-header Portfolio's
            // grouped lists use.
            <Panel title="Deposits and costs">
              <div className="max-md:hidden"><AmountsTable rows={data.rows} columns={FLOWS} /></div>
              <div className="flex flex-col gap-6 md:hidden">
                {moneyIn.length > 0 && (
                  <section aria-labelledby="earnings-deposits" className="flex flex-col gap-1">
                    <GroupHeader id="earnings-deposits" label="Net deposits" />
                    <ValuedList rows={moneyIn} base={base} label="Deposits less withdrawals, by asset" tone="ink" />
                  </section>
                )}
                {paid.length > 0 && (
                  <section aria-labelledby="earnings-costs" className="flex flex-col gap-1">
                    <GroupHeader id="earnings-costs" label="Fees and taxes" />
                    <ValuedList rows={paid} base={base} label="Fees and taxes, by asset" />
                  </section>
                )}
              </div>
            </Panel>
          )}
        </div>
      </>
    )}
    <div className="mt-4 lg:hidden">
      <HowItWorks row title="How earnings add up">{howItWorks(true)}</HowItWorks>
    </div>
  </>;
}
