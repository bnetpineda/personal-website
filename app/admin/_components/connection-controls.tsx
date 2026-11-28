"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ChevronRight, Link2, RefreshCw, Unplug } from "lucide-react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CREDENTIAL_LIFETIMES, PROVIDER_META, type SyncProvider } from "@/lib/finance/connections/meta";
import type { FormState } from "@/lib/finance/form-state";
import { disconnectAccount, saveConnection, saveConnectionExpiry, syncConnections, updateConnection } from "../_actions/connections";
import { FormField, FormFooter, FormSheet, notify, useFormAction } from "./form";

function ConnectionForm({ provider }: { provider: SyncProvider }) {
  const { state, pending, onSubmit, formKey, error } = useFormAction(saveConnection);
  const name = PROVIDER_META[provider].name;
  const wallet = provider === "hyperliquid";
  const fields = provider === "binance"
    ? [{ key: "apiKey", label: "API key", secret: true, maxLength: 4096 }, { key: "apiSecret", label: "Secret key", secret: true, maxLength: 4096 }]
    : wallet
      ? [{ key: "address", label: "Wallet address", secret: false, maxLength: 42 }]
      : [{ key: "token", label: "Flex Web Service token", secret: true, maxLength: 4096 }, { key: "queryId", label: "Activity Flex Query ID", secret: false, maxLength: 30, numeric: true }];
  return (
    <form key={formKey} onSubmit={(event) => { if (pending) event.preventDefault(); else onSubmit(event); }} className="flex flex-col gap-6">
      <input type="hidden" name="provider" value={provider} />
      {provider === "binance" ? (
        <p className="text-sm text-muted-foreground">
          Create a system-generated HMAC API key with Enable Reading only. Disable trading, transfers and withdrawals.
          Spot and Simple Earn Flexible/Locked are included; other wallets and Earn products are outside this connection.
        </p>
      ) : wallet ? (
        <p className="text-sm text-muted-foreground">
          Paste the address of the wallet you trade with: your main wallet, not an API wallet. Spot, perps, staking, lending
          and vaults are included; tokens on HyperEVM or other chains are outside this connection.
        </p>
      ) : (
        <div className="flex flex-col gap-3 text-sm text-muted-foreground">
          <p>In IBKR, enable Flex Web Service and create one Activity Flex Query:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Choose XML, Last Business Day, and date format yyyyMMdd.</li>
            <li>Include Open Positions at Summary level: Conid, Symbol, Description, Currency, Asset Category, Quantity, Position Value, Cost Basis Money, and Level of Detail.</li>
            <li>Include Cash Report with Currency and Ending Cash, including rows for each currency.</li>
            <li>Include Cash Transactions with Detail ticked and all fields, including Transaction ID, Report Date, Currency, Amount, Type and Description.</li>
            <li>Include Trades at Executions level only: Trade ID, Trade Date, Symbol, Currency, Buy/Sell, Proceeds, Realized PNL, IB Commission, IB Commission Currency and Level of Detail.</li>
            <li>Optionally include Net Asset Value (NAV) in Base, so Portfolio can chart the days before tracking started.</li>
          </ol>
          <p>Balances come from the last business day and history from the last 30 days. Reports update after the trading day. When you generate the token, change Should Expire After from IBKR&apos;s 6-hour default.</p>
        </div>
      )}
      <Button asChild variant="link" className="self-start">
        <a href={PROVIDER_META[provider].docs} target="_blank" rel="noopener noreferrer">{name} setup guide</a>
      </Button>
      <FieldGroup>
        {fields.map((field) => (
          <FormField key={field.key} id={`${provider}-${field.key}`} label={field.label} error={error(field.key)}>
            <Input id={`${provider}-${field.key}`} name={field.key} type={field.secret ? "password" : "text"}
              inputMode={field.numeric ? "numeric" : "text"} autoComplete="off" spellCheck={false}
              maxLength={field.maxLength} required aria-invalid={Boolean(error(field.key))} disabled={pending} />
          </FormField>
        ))}
        {!wallet && <FormField id={`${provider}-expires`} label="Credentials expire after" description="The lifetime you chose when creating them. You'll get a reminder 7 days before they expire.">
          <Select name="credentialsExpireAfter" defaultValue="none" disabled={pending}>
            <SelectTrigger id={`${provider}-expires`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No reminder</SelectItem>
              {CREDENTIAL_LIFETIMES.map((lifetime) => <SelectItem key={lifetime.days} value={String(lifetime.days)}>{lifetime.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormField>}
      </FieldGroup>
      <p className="text-sm text-muted-foreground">{wallet ? "An address can only read public account data. Never paste a private key or seed phrase here." : "Credentials are encrypted on the server. This connection only reads your account."}</p>
      <FormFooter state={state} pending={pending}>{pending ? "Connecting…" : "Save & sync"}</FormFooter>
    </form>
  );
}

export function CredentialExpiryButton({ provider, expiresOn }: { provider: SyncProvider; expiresOn: string | null }) {
  return <FormSheet title="Credential expiry reminder" description="Update the reminder without replacing your API credentials."
    trigger={<Button variant="outline" size="sm">Expiry reminder</Button>}><CredentialExpiryForm provider={provider} expiresOn={expiresOn} /></FormSheet>;
}
function CredentialExpiryForm({ provider, expiresOn }: { provider: SyncProvider; expiresOn: string | null }) {
  const { state, pending, onSubmit } = useFormAction(saveConnectionExpiry);
  const [date, setDate] = useState(expiresOn ?? "");
  return <form onSubmit={onSubmit} className="flex flex-col gap-6"><input type="hidden" name="provider" value={provider} />
    <FormField id="credential-expiry" label="Expiry date"><DatePicker id="credential-expiry" name="credentialsExpireOn" value={date} onValueChange={setDate} disabled={pending} /></FormField>
    <Button type="button" variant="ghost" onClick={() => setDate("")} disabled={pending}>Clear reminder</Button>
    <FormFooter state={state} pending={pending}>Save reminder</FormFooter>
  </form>;
}

export function ConnectAccountButton({ provider, connected = false, primary = false }: { provider: SyncProvider; connected?: boolean; primary?: boolean }) {
  return (
    <FormSheet title={`${connected ? "Reconnect" : "Connect"} ${PROVIDER_META[provider].name}`}
      description={connected ? "Replacing credentials clears the old synced balances until the new connection succeeds." : "A one-time setup for automatic balance updates."}
      trigger={<Button variant={primary ? "default" : "outline"} size="sm"><Link2 />{connected ? "Reconnect" : "Connect"}</Button>}>
      <ConnectionForm provider={provider} />
    </FormSheet>
  );
}

/**
 * `compact` (the dashboard header): an icon below 2xl, and the outcome is announced and toasted without a line under the button.
 * `label` replaces the visible words ("Sync all" in the header of Accounts' synced list on phones).
 */
export function SyncConnectionsButton({ provider, disabled = false, compact = false, label }: { provider?: SyncProvider; disabled?: boolean; compact?: boolean; label?: string }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const run = () => startTransition(async () => {
    try {
      const result = await syncConnections(provider);
      notify(result);
      setMessage(result.ok ? "Sync complete." : "Sync needs attention. See the account status.");
    } catch {
      setMessage("Sync failed. Try again.");
    }
  });
  return (
    <div className={cn("flex flex-col items-start gap-1", compact && "relative")}>
      {/* Each account's button names its account, so a list of them doesn't read as three identical "Sync now"s. */}
      <Button variant="outline" size="sm" onClick={run} disabled={pending || disabled} aria-label={provider ? `Sync ${PROVIDER_META[provider].name} now` : compact ? "Sync accounts" : undefined}>
        {pending ? <Spinner /> : <RefreshCw />}
        <span className={cn(compact && "hidden 2xl:inline")}>{pending ? "Syncing…" : label ?? (provider ? "Sync now" : "Sync accounts")}</span>
      </Button>
      <span role="status" aria-live="polite" className={cn("text-xs text-muted-foreground", compact && "sr-only")}>{message}</span>
    </div>
  );
}

/** One account's sync in place: an icon button (account rows) or a small "Sync now" (alerts). */
export function SyncNowButton({ provider, label = false, disabled = false }: { provider: SyncProvider; label?: boolean; disabled?: boolean }) {
  const [pending, startTransition] = useTransition();
  const name = PROVIDER_META[provider].name;
  const run = () => startTransition(async () => {
    try {
      notify(await syncConnections(provider));
    } catch {
      notify({ ok: false, message: `${name} sync failed. Try again.` });
    }
  });
  if (label) {
    return (
      <Button variant="outline" size="xs" onClick={run} disabled={pending || disabled} aria-label={`Sync ${name} now`}>
        {pending ? <Spinner /> : <RefreshCw />}
        {pending ? "Syncing…" : "Sync now"}
      </Button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" onClick={run} disabled={pending || disabled} aria-label={`Sync ${name} now`}>
          {pending ? <Spinner /> : <RefreshCw />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>Sync {name} now</TooltipContent>
    </Tooltip>
  );
}

/*
 * Sheet triggers for Accounts, made here on the client: a trigger made on the server and handed to a sheet can still
 * be streaming in when the sheet renders, and the sheet then can't take hold of it (the view fails to load). What
 * goes inside the trigger and the sheet's content can come from the server.
 */

/**
 * An account as a phone row that opens its sheet: the row's content (`children`: name and state, balance and how
 * current it is) in one button whose overlay covers the row, ending in a chevron, so it reads as something that opens,
 * like the Bank activity row under the lists. Place it in an `Item size="row" variant="interactive"`.
 *
 * `anchor`: the account's id in links (`/admin/connections#binance`, from an alert or a Portfolio card). On a phone,
 * where the account is this row and not a card, arriving by such a link opens its sheet (with its fix) right away.
 */
export function AccountSheetRow({ title, description, sheet, anchor, children }: { title: string; description?: string; sheet: ReactNode; anchor?: string; children: ReactNode }) {
  const row = useRef<HTMLButtonElement>(null);
  const arrived = useRef(false);
  useEffect(() => {
    const button = row.current;
    // Only where this row is the account on screen (phones; from sm the card with that id is), and once: a second
    // click (an effect run twice in development) would close it again.
    if (arrived.current || !anchor || !button || window.location.hash !== `#${anchor}` || button.offsetParent == null) return;
    arrived.current = true;
    button.scrollIntoView({ block: "center" });
    button.click();
  }, [anchor]);
  return (
    <FormSheet
      title={title}
      description={description}
      trigger={
        <button ref={row} type="button" className="flex min-w-0 flex-1 items-start gap-3 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">
          {children}
          <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        </button>
      }
    >
      {sheet}
    </FormSheet>
  );
}

/** A quiet text button that opens a sheet of an account's extras (its Balances, Manage). `name` is its full accessible name. */
export function AccountSheetButton({ label, name, title, description, wide = false, children }: {
  label: string; name: string; title: string; description?: string; wide?: boolean; children: ReactNode;
}) {
  return (
    <FormSheet wide={wide} title={title} description={description} trigger={<Button variant="ghost" size="sm" aria-label={name}>{label}</Button>}>
      {children}
    </FormSheet>
  );
}

/** `reconnect={false}` leaves out Reconnect where the same sheet already offers it as its main action. */
export function ConnectionSettings({ provider, enabled, included, hasSnapshot, reconnect = true }: {
  provider: SyncProvider; enabled: boolean; included: boolean; hasSnapshot: boolean; reconnect?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const run = (action: () => Promise<FormState>) => startTransition(async () => {
    try { const result = await action(); notify(result); if (result.ok) setConfirmOpen(false); }
    catch { notify({ ok: false, message: "The setting could not be saved. Try again." }); }
  });
  return (
    <div className="flex flex-col gap-4">
      <Field orientation="horizontal">
        <Checkbox id={`${provider}-enabled`} checked={enabled} disabled={pending}
          onCheckedChange={(checked) => run(() => updateConnection(provider, "enabled", checked === true))} />
        <FieldLabel htmlFor={`${provider}-enabled`}>Automatic daily sync</FieldLabel>
      </Field>
      <Field>
        <Field orientation="horizontal">
          <Checkbox id={`${provider}-included`} checked={included} disabled={pending || !hasSnapshot}
            onCheckedChange={(checked) => run(() => updateConnection(provider, "includeInNetWorth", checked === true))} />
          <FieldLabel htmlFor={`${provider}-included`}>Include in net worth</FieldLabel>
        </Field>
        <FieldDescription>Pausing sync keeps saved balances in your totals.</FieldDescription>
      </Field>
      <div className="flex flex-wrap items-start gap-2">
        {reconnect && <ConnectAccountButton provider={provider} connected />}
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogTrigger asChild><Button variant="ghost" size="sm" disabled={pending}><Unplug /> Disconnect</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Disconnect {PROVIDER_META[provider].name}?</AlertDialogTitle>
              <AlertDialogDescription>This removes its saved credentials and synced balances from this dashboard and your current totals. Past net-worth snapshots remain.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
              <Button variant="destructive" disabled={pending} onClick={() => run(() => disconnectAccount(provider))}>
                {pending && <Spinner />} Disconnect
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
