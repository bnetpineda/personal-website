import Link from "next/link";
import type { ReactNode } from "react";
import { CircleHelp, OctagonAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { RowLink } from "@/components/ui/row-link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { computeNetWorth, fxToPhp, knownCost, type FxTable } from "@/lib/finance/calc";
import { SYNC_PROVIDERS, PROVIDER_META, connectionStatus, needsNewCredentials, plainSyncError, type ConnectionView, type Provider, type SyncProvider } from "@/lib/finance/connections/meta";
import { addMonths, currentMonth, dayLabel, dayRangeLabel, fullDayLabel, monthLabel, timeAgo, todayManila } from "@/lib/finance/dates";
import type { StatementCoverage } from "@/lib/finance/imports/coverage";
import { statementPositions, type StatementBalance } from "@/lib/finance/statement-balances";
import { formatQty } from "@/lib/finance/format";
import { asOfLabel, connectionTier, type Tier } from "./account-tiers";
import { AccountSheetButton, AccountSheetRow, ConnectAccountButton, ConnectionSettings, CredentialExpiryButton, SyncConnectionsButton } from "./connection-controls";
import { ImportGoTymeButton, ImportMariBankButton, ImportStatementsButton, ImportWiseButton } from "./import-controls";
import { PrivateRegion } from "./shell";
import { StatusLabel } from "./status-label";
import { Money, NoFigure, PrivateFigure } from "./ui";

/** What a bank's uploaded statements cover, so a missing month is easy to spot. */
/** The bank's state in the same place as a connected account's: is a statement waiting to be uploaded? */
function statementBadge(coverage: StatementCoverage | undefined, now: Date) {
  if (!coverage) return { label: "Nothing imported", attention: true };
  const lastClosed = addMonths(currentMonth(now), -1);
  return coverage.to < lastClosed ? { label: "Statement due", attention: true } : { label: "Up to date", attention: false };
}

function StatementStatus({ coverage, balances, now }: { coverage?: StatementCoverage; balances: StatementBalance[]; now: Date }) {
  if (!coverage) return <p className="text-sm text-muted-foreground">Nothing imported yet.</p>;
  const asOf = balances.map((b) => b.asOf).sort().at(-1);
  const span = coverage.from === coverage.to ? monthLabel(coverage.from, "short") : `${monthLabel(coverage.from, "short")} – ${monthLabel(coverage.to, "short")}`;
  return <>
    <p className="font-display text-lg">{span}</p>
    <p className="font-mono text-xs text-muted-foreground">{coverage.entries} entries · last upload {timeAgo(coverage.importedAt, now)}</p>
    {asOf ? <p className="text-sm">
      Balance {balances.filter((b) => b.amount !== 0).map((b, i) => <span key={b.currency}>{i > 0 && " · "}<Money value={b.amount} currency={b.currency} /></span>)} on {dayLabel(asOf)}, counted in net worth.
    </p> : <p className="text-sm text-muted-foreground">No balance saved yet: upload your latest statement to count it in net worth.</p>}
    {coverage.missing.length > 0 && <p className="text-sm text-warning-text">No activity in {coverage.missing.map((m) => monthLabel(m, "short")).join(", ")}. Upload {coverage.missing.length === 1 ? "that statement" : "those statements"} if you have them.</p>}
  </>;
}

/** Everything an account holds: read-only, in its own sheet, so the page stays a list of accounts. */
function BalancesSheet({ connection }: { connection: ConnectionView }) {
  const snapshot = connection.snapshot!;
  return (
    <AccountSheetButton
      wide
      label="Balances"
      name={`${PROVIDER_META[connection.provider].name} balances`}
      title={`${PROVIDER_META[connection.provider].name} balances`}
      description="As reported by the account, in its own currency. Holdings adds estimates where it can."
    >
      <PrivateRegion>
        <div className="flex flex-col gap-4">
          {snapshot.warnings.map((warning) => <p key={warning} className="text-sm text-muted-foreground">{warning}</p>)}
          {snapshot.positions.length === 0 ? <p className="text-sm text-muted-foreground">The latest sync returned no balances or open positions.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Holding</TableHead><TableHead className="text-right">Quantity</TableHead><TableHead className="text-right">Value</TableHead><TableHead className="text-right">Reported cost</TableHead></TableRow></TableHeader>
              <TableBody>{snapshot.positions.map((p) => <TableRow key={p.id}>
                <TableCell>{p.name}</TableCell>
                {/* Cash is its own value: a quantity would only repeat it with a provider's raw decimals. */}
                <TableCell className="text-right font-mono">{p.assetClass === "cash" ? <span className="text-muted-foreground">—</span> : <PrivateFigure>{formatQty(p.quantity)}</PrivateFigure>}</TableCell>
                <TableCell className="text-right font-mono">{p.marketValue == null ? "No price" : <Money value={p.marketValue} currency={p.currency} />}</TableCell>
                <TableCell className="text-right font-mono">{knownCost(p) == null ? "Not reported" : <Money value={knownCost(p)!} currency={p.currency} />}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
          )}
        </div>
      </PrivateRegion>
    </AccountSheetButton>
  );
}

/** Settings an account rarely needs, away from its everyday status and sync. */
function ManageSheet({ provider, connection }: { provider: SyncProvider; connection: ConnectionView }) {
  const name = PROVIDER_META[provider].name;
  return (
    <AccountSheetButton label="Manage" name={`Manage ${name}`} title={`Manage ${name}`} description={PROVIDER_META[provider].description}>
      <div className="flex flex-col gap-6">
        <ConnectionSettings provider={provider} enabled={connection.enabled} included={connection.includeInNetWorth} hasSnapshot={Boolean(connection.snapshot)} />
        <ConnectionExtras provider={provider} connection={connection} />
      </div>
    </AccountSheetButton>
  );
}

/** Credential expiry and history: the rest of an account's settings. */
function ConnectionExtras({ provider, connection }: { provider: SyncProvider; connection: ConnectionView }) {
  return <>
    {provider !== "hyperliquid" && (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-muted-foreground">Credential expiry: {connection.credentialsExpireOn ? fullDayLabel(connection.credentialsExpireOn) : "No reminder set"}</p>
        <CredentialExpiryButton provider={provider} expiresOn={connection.credentialsExpireOn} />
      </div>
    )}
    {connection.historyCoverage && (
      <p className="text-sm text-muted-foreground">
        Latest history update: {dayRangeLabel(connection.historyCoverage.from, connection.historyCoverage.to)}.{" "}
        <Button asChild variant="link" size="inline">
          <Link href="/admin/history">Full history</Link>
        </Button>
      </p>
    )}
  </>;
}

/* ---------------------------------------------------------------- phones ---------------------------------------------------------------- */

/**
 * One account as a phone row: its name, and under it its state in the look it has on every page (StatusLabel: the
 * tier's icon and words); on the right its balance with the day it's from under it ("as of Nov 4"), the same two lines
 * on every row (like Portfolio's account rows: the figure, and what qualifies it under it), a dash when there's none. A
 * balance that isn't current is muted. The whole row opens the account's sheet, which has the details and every
 * action; its chevron says so, like the Bank activity row's.
 */
function AccountRow({ anchor, tier, name, excluded = false, status, value, asOf, muted, sheet }: {
  /** The account's id in links (`#binance`): arriving by one opens this row's sheet on a phone. */
  anchor: string;
  tier: Tier;
  name: string;
  excluded?: boolean;
  status: string;
  /** The balance; null when there's none yet (`asOf` says why). */
  value: ReactNode | null;
  asOf: string;
  muted: boolean;
  sheet: { title: string; description?: string; content: ReactNode };
}) {
  return (
    <Item size="row" variant="interactive">
      <AccountSheetRow anchor={anchor} title={sheet.title} description={sheet.description} sheet={sheet.content}>
        <ItemContent>
          <ItemTitle className="flex-wrap">
            {name}
            {excluded && <span className="font-normal text-muted-foreground type-meta">Not in net worth</span>}
          </ItemTitle>
          <ItemDescription>
            <StatusLabel tier={tier}>{status}</StatusLabel>
          </ItemDescription>
        </ItemContent>
        {/*
          The balance with the day it's from under it ("as of Nov 4"), so every row reads the same, status on the left
          and the date with the figure it dates, and a long status never pushes the date onto a line of its own. Nothing
          yet is the one empty-figure dash, its reason under it ("no balance yet").
        */}
        <span className="flex shrink-0 flex-col items-end text-right">
          <span className={cn("font-mono text-sm max-lg:type-amount", muted && "text-muted-foreground")}>{value ?? <NoFigure label="No balance yet" />}</span>
          <span className="text-muted-foreground type-meta">{asOf}</span>
        </span>
      </AccountSheetRow>
    </Item>
  );
}

/** A small label over a part of an account's sheet (phones): the eyebrow every phone label uses. */
function SheetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 border-t border-border/15 pt-4">
      <h3 className="text-muted-foreground type-eyebrow">{title}</h3>
      {children}
    </section>
  );
}

const SIGNIFICANT = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 6 });

/**
 * What a synced account holds, as a list a phone can read: biggest first, name and value, then quantity (to six
 * significant digits) and reported cost.
 */
function HoldingRows({ connection, fx }: { connection: ConnectionView; fx: FxTable }) {
  const snapshot = connection.snapshot!;
  const worth = (p: (typeof snapshot.positions)[number]) => (p.marketValue == null ? -Infinity : p.marketValue * (fxToPhp(fx, p.currency) ?? 0));
  const positions = [...snapshot.positions].sort((a, b) => worth(b) - worth(a));
  return <>
    {snapshot.warnings.map((warning) => <p key={warning} className="text-sm text-muted-foreground">{warning}</p>)}
    {positions.length === 0 ? <p className="text-sm text-muted-foreground">The latest sync returned no balances or open positions.</p> : (
      <ItemGroup>
        {positions.map((p) => {
          const cost = knownCost(p);
          return (
            <Item key={p.id} size="xs" className="flex-nowrap">
              <ItemContent>
                <ItemTitle>{p.name}</ItemTitle>
                <ItemDescription>
                  {/* Cash is its own value: a quantity would only repeat it. */}
                  <MetaList
                    items={[
                      p.assetClass !== "cash" && <PrivateFigure>{SIGNIFICANT.format(p.quantity)}</PrivateFigure>,
                      cost == null ? "cost not reported" : <>cost <Money value={cost} currency={p.currency} /></>,
                    ]}
                  />
                </ItemDescription>
              </ItemContent>
              <span className="shrink-0 self-start font-mono text-sm max-lg:type-amount">{p.marketValue == null ? <span className="text-muted-foreground">No price</span> : <Money value={p.marketValue} currency={p.currency} />}</span>
            </Item>
          );
        })}
      </ItemGroup>
    )}
  </>;
}

/** A synced account's sheet: the balance and how current it is, what's wrong and its fix, then holdings and settings. */
function SyncedSheet({ provider, connection, fx, total, partial, tier, now }: {
  provider: SyncProvider; connection: ConnectionView; fx: FxTable; total: ReactNode; partial: boolean; tier: Tier; now: Date;
}) {
  const meta = PROVIDER_META[provider];
  const snapshot = connection.snapshot;
  const reconnect = Boolean(connection.error && needsNewCredentials(connection.error));
  return (
    <PrivateRegion>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          {snapshot && <p className={cn("font-display text-3xl tabular-nums", tier !== "ok" && "text-muted-foreground")}>{total}</p>}
          <p className="text-sm text-muted-foreground">
            <MetaList
              items={[
                snapshot ? `${snapshot.positions.length} holdings` : "Nothing synced yet",
                snapshot && (connection.includeInNetWorth ? "Counts in net worth" : "Not in net worth"),
                connection.lastSyncedAt && `Updated ${timeAgo(connection.lastSyncedAt, now)}`,
              ]}
            />
          </p>
          {partial && <p className="text-sm text-warning-text">Partial total: some holdings have no price or exchange rate.</p>}
          {tier !== "ok" && snapshot && <p className="text-sm text-muted-foreground">Value and holdings are from that update, at that day&apos;s prices.</p>}
        </div>
        {connection.error && (
          <div role="status" className="flex flex-col gap-1 text-sm">
            <p className="flex flex-wrap items-center gap-x-1.5">
              <StatusLabel tier="failure">Sync failed</StatusLabel>
              {connection.lastAttemptAt && <span className="text-muted-foreground">· last tried {timeAgo(connection.lastAttemptAt, now)}</span>}
            </p>
            <p>{plainSyncError(meta.name, connection.error)}</p>
          </div>
        )}
        {connection.historyError && <p role="status" className="text-sm text-warning-text">History: {plainSyncError(meta.name, connection.historyError)}</p>}
        <div className="flex flex-wrap items-start gap-2">
          {reconnect ? <ConnectAccountButton provider={provider} connected primary /> : <SyncConnectionsButton provider={provider} disabled={!connection.enabled || connection.syncing} />}
        </div>
        {snapshot && (
          <SheetSection title={`Holdings · ${snapshot.positions.length}`}>
            <HoldingRows connection={connection} fx={fx} />
          </SheetSection>
        )}
        <SheetSection title="Settings">
          <ConnectionSettings provider={provider} enabled={connection.enabled} included={connection.includeInNetWorth} hasSnapshot={Boolean(snapshot)} reconnect={!reconnect} />
          <ConnectionExtras provider={provider} connection={connection} />
        </SheetSection>
      </div>
    </PrivateRegion>
  );
}

type StatementProvider = "wise" | "maribank" | "gotyme";

const IMPORT_BUTTON: Record<StatementProvider, (primary: boolean) => ReactNode> = {
  wise: (primary) => <ImportWiseButton primary={primary} />,
  maribank: (primary) => <ImportMariBankButton primary={primary} />,
  gotyme: (primary) => <ImportGoTymeButton primary={primary} />,
};

const IMPORT_HINT: Record<StatementProvider, string> = {
  wise: "Select all your CSVs at once, one per currency.",
  maribank: "Select several months at once. Months already imported are skipped.",
  gotyme: "Request a statement for any period in the app. Overlapping periods are fine: rows already imported are skipped.",
};

/** A statement bank's sheet: its balance and the statements behind it, what's missing, and the upload. */
function BankSheet({ provider, coverage, balances, now }: { provider: StatementProvider; coverage?: StatementCoverage; balances: StatementBalance[]; now: Date }) {
  const meta = PROVIDER_META[provider];
  // A statement due (or none yet) makes the upload this sheet's main action.
  const due = statementBadge(coverage, now).attention;
  const shown = balances.filter((b) => b.amount !== 0);
  const asOf = balances.map((b) => b.asOf).sort().at(-1);
  return (
    <PrivateRegion>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          {asOf && shown.length > 0 ? <>
            {/* Muted while a newer statement is due: it isn't the current balance. */}
            {shown.map((b) => <p key={b.currency} className={cn("font-display text-3xl tabular-nums", due && "text-muted-foreground")}><Money value={b.amount} currency={b.currency} /></p>)}
            <p className="text-sm text-muted-foreground">
              <MetaList items={[`Balance on ${fullDayLabel(asOf)}`, "counted in net worth"]} />
            </p>
          </> : <>
            <p className="font-display text-3xl text-muted-foreground">No balance yet</p>
            <p className="text-sm text-muted-foreground">Import your latest statement to count it in net worth.</p>
          </>}
        </div>
        <SheetSection title="Statements">
          {coverage ? <>
            <p className="text-sm">
              <MetaList
                items={[
                  coverage.from === coverage.to ? monthLabel(coverage.from) : `${monthLabel(coverage.from, "short")} – ${monthLabel(coverage.to, "short")}`,
                  <span key="entries" className="text-muted-foreground">{coverage.entries} entries</span>,
                  <span key="upload" className="text-muted-foreground">last upload {timeAgo(coverage.importedAt, now)}</span>,
                ]}
              />
            </p>
            {coverage.missing.length > 0 && <p className="text-sm text-warning-text">No activity in {coverage.missing.map((m) => monthLabel(m, "short")).join(", ")}. Upload {coverage.missing.length === 1 ? "that statement" : "those statements"} if you have them.</p>}
          </> : <p className="text-sm text-muted-foreground">Nothing imported yet.</p>}
          <p className="text-sm text-muted-foreground">{IMPORT_HINT[provider]}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {IMPORT_BUTTON[provider](due)}
            {"docs" in meta && (
              <Button asChild variant="link" size="sm">
                <a href={meta.docs} target="_blank" rel="noopener noreferrer">Where to get them</a>
              </Button>
            )}
          </div>
        </SheetSection>
        {coverage && (
          <RowLink href={`/admin/connections/activity?bank=${provider}`} divider description="Every line imported, and how it was filed">
            {meta.name}&apos;s bank activity
          </RowLink>
        )}
      </div>
    </PrivateRegion>
  );
}

/** A bank's balance on its row: one currency as it is; several added up in pesos at today's rates, an estimate. */
function bankValue(balances: StatementBalance[], fx: FxTable) {
  const shown = balances.filter((b) => b.amount !== 0);
  if (shown.length === 0) return null;
  if (shown.length === 1) return <Money value={shown[0].amount} currency={shown[0].currency} />;
  const total = computeNetWorth([], [], fx, statementPositions(shown));
  return total.missingFx.length ? <Money value={shown[0].amount} currency={shown[0].currency} /> : <Money value={total.netWorthPhp} estimate />;
}

/**
 * Accounts on a phone: two lists in place of six tall cards. Synced accounts (with Sync all) and bank statements
 * (with Import, and Bank activity at the end), each account a row that opens its sheet. Ordered as on the cards:
 * what needs you first.
 */
function PhoneAccounts({ accounts, fx, statements, balances, now, notice, canSync, review }: {
  accounts: { provider: SyncProvider; connection?: ConnectionView; status: { label: string; attention: boolean } }[];
  fx: FxTable;
  statements: Partial<Record<Provider, StatementCoverage>>;
  balances: StatementBalance[];
  now: Date;
  notice?: string | null;
  canSync: boolean;
  /** Bank lines AI filed without being sure. */
  review: number;
}) {
  const today = todayManila(now);
  const banks = (["wise", "maribank", "gotyme"] as const).map((provider) => {
    const mine = balances.filter((b) => b.provider === provider);
    const badge = statementBadge(statements[provider], now);
    return { provider, mine, badge, asOf: mine.map((b) => b.asOf).sort().at(-1) };
  });
  // What needs you first, as on the cards.
  banks.sort((a, b) => Number(b.badge.attention) - Number(a.badge.attention));
  return (
    <div className="mb-4 flex flex-col gap-4 sm:hidden">
      <Card id="synced">
        <CardHeader>
          <CardTitle>
            <h2>Synced accounts</h2>
          </CardTitle>
          <CardDescription>Update every day at 6 AM</CardDescription>
          <CardAction>
            <SyncConnectionsButton label="Sync all" disabled={!canSync} />
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {notice && (
            <p role="status" className="flex items-start gap-2 text-sm">
              <OctagonAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
              {notice}
            </p>
          )}
          <ItemGroup>
            {accounts.map(({ provider, connection, status }) => {
              const meta = PROVIDER_META[provider];
              const snapshot = connection?.snapshot;
              const total = computeNetWorth([], [], fx, snapshot?.positions ?? []);
              const hasValuation = snapshot?.positions.length === 0 || snapshot?.positions.some((p) => p.marketValue != null && fxToPhp(fx, p.currency) != null);
              const tier = connectionTier(status);
              const value = snapshot && hasValuation ? <Money value={total.netWorthPhp} /> : null;
              if (!connection) {
                return (
                  <AccountRow key={provider} anchor={provider} tier="idle" name={meta.name} status="Not connected" value={null} asOf="Connect to sync" muted
                    sheet={{
                      title: `Connect ${meta.name}`,
                      description: meta.scope,
                      content: (
                        <div className="flex flex-col items-start gap-4">
                          <p className="text-sm text-muted-foreground">{meta.description} Connect once and it updates by itself every day.</p>
                          <ConnectAccountButton provider={provider} primary />
                        </div>
                      ),
                    }}
                  />
                );
              }
              return (
                <AccountRow
                  key={provider}
                  anchor={provider}
                  tier={tier}
                  name={meta.name}
                  excluded={!connection.includeInNetWorth}
                  status={status.label}
                  value={value}
                  asOf={snapshot ? (hasValuation ? asOfLabel(todayManila(new Date(snapshot.asOf)), today) : "awaiting prices") : "not synced yet"}
                  muted={tier !== "ok"}
                  sheet={{
                    title: meta.name,
                    description: meta.scope,
                    content: <SyncedSheet provider={provider} connection={connection} fx={fx} total={value ?? "Awaiting prices"} partial={total.missingFx.length > 0 || total.missingPrices.length > 0} tier={tier} now={now} />,
                  }}
                />
              );
            })}
          </ItemGroup>
        </CardContent>
      </Card>

      <Card id="banks">
        <CardHeader>
          <CardTitle>
            <h2>Bank statements</h2>
          </CardTitle>
          <CardDescription>Update when you import one</CardDescription>
          <CardAction>
            <ImportStatementsButton label="Import" name="Import statements" />
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-1">
          <ItemGroup>
            {banks.map(({ provider, mine, badge, asOf }) => {
              const meta = PROVIDER_META[provider];
              const coverage = statements[provider];
              const tier: Tier = badge.attention ? "stale" : "ok";
              const value = bankValue(mine, fx);
              return (
                <AccountRow
                  key={provider}
                  anchor={provider}
                  tier={tier}
                  name={meta.name}
                  status={badge.label}
                  value={value}
                  asOf={asOf && value ? asOfLabel(asOf, today) : coverage ? "no balance yet" : "import a statement"}
                  muted={tier !== "ok" || !value}
                  sheet={{ title: meta.name, description: meta.scope, content: <BankSheet provider={provider} coverage={coverage} balances={mine} now={now} /> }}
                />
              );
            })}
          </ItemGroup>
          {/*
            The page under this one: every imported line and how it was filed, as a route row; while AI left lines it
            wasn't sure about, how many, in the amber the rows mark them with (a tap away from the filter on that page).
          */}
          <RowLink
            href={review > 0 ? "/admin/connections/activity?filter=review" : "/admin/connections/activity"}
            divider
            description={
              review > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-warning-text">
                  <CircleHelp aria-hidden className="size-4 shrink-0" />
                  {review} {review === 1 ? "line needs" : "lines need"} review
                </span>
              ) : (
                "Every imported line and how it was filed"
              )
            }
          >
            Bank activity
          </RowLink>
        </CardContent>
      </Card>
    </div>
  );
}

export function ConnectedAccounts({ connections, fx, statements, balances, notice, review = 0 }: {
  connections: ConnectionView[]; fx: FxTable; statements: Partial<Record<Provider, StatementCoverage>>; balances: StatementBalance[];
  /** Phones: one line about the daily sync at the top of the synced list (from sm the page has its own alert). */
  notice?: string | null;
  /** Phones: how many bank lines AI filed without being sure, on the Bank activity row. */
  review?: number;
}) {
  const now = new Date();
  const accounts = SYNC_PROVIDERS.map((provider) => {
    const connection = connections.find((c) => c.provider === provider);
    const status = connection ? connectionStatus(connection, now) : { label: "Not connected", attention: false };
    return { provider, connection, status, attention: status.attention };
  });
  // What needs you comes first; a failing account shouldn't sit below healthy ones.
  const ordered = [...accounts].sort((a, b) => Number(Boolean(b.connection?.error)) - Number(Boolean(a.connection?.error)) || Number(b.attention) - Number(a.attention));

  return (
    <>
      <PhoneAccounts accounts={ordered} fx={fx} statements={statements} balances={balances} now={now} notice={notice} canSync={connections.some((c) => c.enabled)} review={review} />
      <section aria-label="Accounts" className="mb-6 grid grid-cols-1 gap-4 max-sm:hidden md:grid-cols-2 xl:grid-cols-3">
        {ordered.map(({ provider, connection, status, attention }) => {
          const meta = PROVIDER_META[provider];
          const snapshot = connection?.snapshot;
          const total = computeNetWorth([], [], fx, snapshot?.positions ?? []);
          const hasValuation = snapshot?.positions.length === 0 || snapshot?.positions.some((p) => p.marketValue != null && fxToPhp(fx, p.currency) != null);
          return (
            <Card key={provider} id={provider} className="scroll-mt-24">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{meta.name}</CardTitle>
                  <Badge variant={attention ? "warning" : connection?.lastSyncedAt && connection.enabled ? "success" : "outline"}>{status.label}</Badge>
                </div>
                <CardDescription>{meta.scope}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                {snapshot ? <>
                  <p className="font-display text-2xl tabular-nums">{hasValuation ? <Money value={total.netWorthPhp} /> : "Awaiting prices"}</p>
                  <p className="text-xs text-muted-foreground">
                    {snapshot.positions.length} holdings · {connection?.includeInNetWorth ? "Counts in net worth" : "Not in net worth"}
                    {connection?.lastSyncedAt && <> · Updated {timeAgo(connection.lastSyncedAt, now)}</>}
                  </p>
                  {(total.missingFx.length > 0 || total.missingPrices.length > 0) && (
                    <p className="text-sm text-warning-text">Partial total: some holdings have no price or exchange rate.</p>
                  )}
                </> : <p className="text-sm text-muted-foreground">{meta.description} Connect once to start syncing.</p>}
                {attention && snapshot && <p className="text-xs text-muted-foreground">Value and holdings are from that update, at that day&apos;s prices.</p>}
                {connection?.error && connection.lastAttemptAt && <p className="font-mono text-xs text-muted-foreground">Last attempt {timeAgo(connection.lastAttemptAt, now)}</p>}
                {connection?.error && <p role="status" className="text-sm text-destructive">{plainSyncError(meta.name, connection.error)}</p>}
                {connection?.historyError && <p role="status" className="text-sm text-warning-text">History: {plainSyncError(meta.name, connection.historyError)}</p>}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                  {connection ? <>
                    {connection.error && needsNewCredentials(connection.error)
                      ? <ConnectAccountButton provider={provider} connected primary />
                      : <SyncConnectionsButton provider={provider} disabled={!connection.enabled || connection.syncing} />}
                    {snapshot && <BalancesSheet connection={connection} />}
                    <ManageSheet provider={provider} connection={connection} />
                  </> : <ConnectAccountButton provider={provider} primary />}
                </div>
              </CardContent>
            </Card>
          );
        })}
        <Card id="wise" className="scroll-mt-24">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>{PROVIDER_META.wise.name}</CardTitle>
              <Badge variant={statementBadge(statements.wise, now).attention ? "warning" : "success"}>{statementBadge(statements.wise, now).label}</Badge>
            </div>
            <CardDescription>{PROVIDER_META.wise.scope}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-3">
            <StatementStatus coverage={statements.wise} balances={balances.filter((b) => b.provider === "wise")} now={now} />
            <p className="text-xs text-muted-foreground">{IMPORT_HINT.wise}</p>
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
              <ImportWiseButton />
              <Button asChild variant="link" size="sm">
                <a href={PROVIDER_META.wise.docs} target="_blank" rel="noopener noreferrer">Where to get them</a>
              </Button>
            </div>
          </CardContent>
        </Card>
        <Card id="maribank" className="scroll-mt-24">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>{PROVIDER_META.maribank.name}</CardTitle>
              <Badge variant={statementBadge(statements.maribank, now).attention ? "warning" : "success"}>{statementBadge(statements.maribank, now).label}</Badge>
            </div>
            <CardDescription>{PROVIDER_META.maribank.scope}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-3">
            <StatementStatus coverage={statements.maribank} balances={balances.filter((b) => b.provider === "maribank")} now={now} />
            <p className="text-xs text-muted-foreground">{IMPORT_HINT.maribank}</p>
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
              <ImportMariBankButton />
            </div>
          </CardContent>
        </Card>
        <Card id="gotyme" className="scroll-mt-24">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>{PROVIDER_META.gotyme.name}</CardTitle>
              <Badge variant={statementBadge(statements.gotyme, now).attention ? "warning" : "success"}>{statementBadge(statements.gotyme, now).label}</Badge>
            </div>
            <CardDescription>{PROVIDER_META.gotyme.scope}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-3">
            <StatementStatus coverage={statements.gotyme} balances={balances.filter((b) => b.provider === "gotyme")} now={now} />
            <p className="text-xs text-muted-foreground">{IMPORT_HINT.gotyme}</p>
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
              <ImportGoTymeButton />
            </div>
          </CardContent>
        </Card>
      </section>
    </>
  );
}

/** Unpriced positions are left out of every total. Missing cost basis is explained on each account's card. */
export function ConnectedValuationNotice({ missingPrices }: { missingPrices: string[] }) {
  if (missingPrices.length === 0) return null;
  return <Alert variant="warning" className="mb-6">
    <AlertTitle>Some account data is unavailable</AlertTitle>
    <AlertDescription>
      {missingPrices.length} synced positions have no price and are excluded from totals.{" "}
      <Link href="/admin/connections" className="underline underline-offset-4">Review connected balances</Link>
    </AlertDescription>
  </Alert>;
}
