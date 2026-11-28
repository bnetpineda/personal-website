"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronRight, HandCoins, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Swatch } from "@/components/ui/swatch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ASSET_CLASSES, ASSET_CLASS_META, CURRENCIES, LIABILITY_KINDS, LIABILITY_KIND_LABELS, type AssetClass, type LiabilityKind } from "@/lib/finance/constants";
import { shortDayLabel } from "@/lib/finance/dates";
import { deleteDebt, deleteManualAccount, payDebt, saveDebt, saveManualAccount, setDebtArchived, setManualAccountArchived, undoDebtPayment, type DebtPaymentResult } from "../_actions/balances";
import type { FormCategory } from "./cash-flow-form";
import { DebtPlanner, type PlannerDebt } from "./debt-planner";
import { Fold } from "./fold";
import { FormField, FormFooter, FormSheet, useFormAction } from "./form";
import { staleLabel } from "./labels";
import { EditableRow } from "./row-actions";
import { StatusLabel } from "./status-label";
import { EmptyState, Money } from "./ui";

/* Accounts no connection syncs: things you own (manual accounts) and what you owe (debts). */

export interface ManualAccountDTO {
  id: string;
  name: string;
  assetClass: AssetClass;
  value: number;
  currency: string;
  platform: string | null;
  notes: string | null;
  archived: boolean;
  /** "Updated Oct 3, 2026": a manual value is only as current as its last edit. */
  updated: string;
  /** The day of that edit ("2026-10-03"), for a phone row's "as of Oct 3". */
  asOf?: string;
  stale: boolean;
}

export interface DebtDTO {
  id: string;
  kind: LiabilityKind;
  name: string;
  lender: string | null;
  balance: number;
  currency: string;
  creditLimit: number | null;
  interestRate: number | null;
  dueDay: number | null;
  minPayment: number | null;
  notes: string | null;
  archived: boolean;
  updated: string;
  asOf?: string;
  stale: boolean;
}

/**
 * A row's amount. On phones the date it was last entered sits under it ("as of Oct 3"), a value that's due for an
 * update or archived is muted (not a current figure), and a chevron ends the row: it opens the account's sheet, like
 * every account row on Accounts. Archived rows sit under one "3 archived, not in net worth" fold, which says it once.
 * From sm, just the amount.
 */
function RowFigure({ value, currency, asOf, archived, muted }: { value: number; currency: string; asOf?: string; archived: boolean; muted: boolean }) {
  return (
    <>
      {/* Phones: on the title's line, as in every list (the row's button centres its children). */}
      <span className="flex flex-col items-end gap-0.5 max-sm:self-start max-sm:text-right sm:contents">
        <span className={cn("font-mono text-sm max-lg:type-amount", muted && "max-sm:text-muted-foreground")}>
          <Money value={value} currency={currency} />
        </span>
        {!archived && asOf && <span className="text-muted-foreground type-meta sm:hidden">as of {shortDayLabel(asOf)}</span>}
      </span>
      <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 self-start text-muted-foreground sm:hidden" />
    </>
  );
}

/**
 * A list of hand-entered rows. From sm: one list, archived ones last (each marked). Phones: the ones that count, then
 * the archived ones folded under one muted row that says once that they're left out of net worth (no values showing
 * until it's opened), so they never read like live balances. `none`: the line when nothing counts right now.
 */
function ActiveThenArchived<T extends { id: string; archived: boolean }>({ items, row, none }: { items: T[]; row: (item: T) => ReactNode; none: string }) {
  const active = items.filter((item) => !item.archived);
  const archived = items.filter((item) => item.archived);
  return (
    <>
      {active.length > 0 ? <ItemGroup>{active.map(row)}</ItemGroup> : <p className="pb-3 text-sm text-muted-foreground sm:hidden">{none}</p>}
      {archived.length > 0 && (
        <>
          <ItemGroup className="max-sm:hidden">{archived.map(row)}</ItemGroup>
          <div className="sm:hidden">
            <Fold label={<span className="text-muted-foreground">{archived.length} archived, not in net worth</span>}>
              <ItemGroup>{archived.map(row)}</ItemGroup>
            </Fold>
          </div>
        </>
      )}
    </>
  );
}

function CurrencySelect({ id, defaultValue }: { id: string; defaultValue?: string }) {
  return (
    <Select name="currency" defaultValue={defaultValue ?? "PHP"}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {CURRENCIES.map((c) => (
          <SelectItem key={c} value={c}>
            {c}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ManualAccountForm({ account }: { account?: ManualAccountDTO }) {
  const { state, pending, onSubmit, formKey, error } = useFormAction(saveManualAccount);
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  return (
    <form key={formKey} onSubmit={onSubmit} noValidate>
      {account && <input type="hidden" name="id" value={account.id} />}
      <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id={id("name")} label="Name" error={error("name")} wide>
          <Input id={id("name")} name="name" maxLength={120} placeholder="GCash, emergency cash, car…" defaultValue={state.values?.name ?? account?.name} aria-invalid={Boolean(error("name"))} />
        </FormField>
        <FormField id={id("value")} label="Worth today" error={error("value")}>
          <Input id={id("value")} name="value" inputMode="decimal" defaultValue={state.values?.value ?? account?.value} aria-invalid={Boolean(error("value"))} />
        </FormField>
        <FormField id={id("currency")} label="Currency" error={error("currency")}>
          <CurrencySelect id={id("currency")} defaultValue={state.values?.currency ?? account?.currency} />
        </FormField>
        <FormField id={id("class")} label="Type" error={error("assetClass")}>
          <Select name="assetClass" defaultValue={state.values?.assetClass ?? account?.assetClass ?? "cash"}>
            <SelectTrigger id={id("class")} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ASSET_CLASSES.map((c) => (
                <SelectItem key={c} value={c}>
                  {ASSET_CLASS_META[c].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField id={id("platform")} label="Where it is" error={error("platform")} description="Optional">
          <Input id={id("platform")} name="platform" maxLength={80} placeholder="GCash" defaultValue={state.values?.platform ?? account?.platform ?? undefined} />
        </FormField>
        <FormField id={id("notes")} label="Notes" error={error("notes")} wide>
          <Input id={id("notes")} name="notes" maxLength={500} defaultValue={state.values?.notes ?? account?.notes ?? undefined} />
        </FormField>
        <FormFooter state={state} pending={pending}>
          {account ? "Save" : "Add account"}
        </FormFooter>
      </FieldGroup>
    </form>
  );
}

export function DebtForm({ debt }: { debt?: DebtDTO }) {
  const { state, pending, onSubmit, formKey, error } = useFormAction(saveDebt);
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const value = (name: keyof DebtDTO) => state.values?.[name] ?? (debt?.[name] == null ? undefined : String(debt[name]));
  return (
    <form key={formKey} onSubmit={onSubmit} noValidate>
      {debt && <input type="hidden" name="id" value={debt.id} />}
      <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id={id("name")} label="Name" error={error("name")} wide>
          <Input id={id("name")} name="name" maxLength={120} placeholder="BPI credit card" defaultValue={value("name")} aria-invalid={Boolean(error("name"))} />
        </FormField>
        <FormField id={id("balance")} label="Balance owed" error={error("balance")}>
          <Input id={id("balance")} name="balance" inputMode="decimal" defaultValue={value("balance")} aria-invalid={Boolean(error("balance"))} />
        </FormField>
        <FormField id={id("currency")} label="Currency" error={error("currency")}>
          <CurrencySelect id={id("currency")} defaultValue={value("currency")} />
        </FormField>
        <FormField id={id("kind")} label="Type" error={error("kind")}>
          <Select name="kind" defaultValue={value("kind") ?? "credit_card"}>
            <SelectTrigger id={id("kind")} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIABILITY_KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {LIABILITY_KIND_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField id={id("lender")} label="Lender" error={error("lender")} description="Optional">
          <Input id={id("lender")} name="lender" maxLength={80} defaultValue={value("lender")} />
        </FormField>
        <FormField id={id("limit")} label="Credit limit" error={error("creditLimit")} description="Cards: shows how much is used">
          <Input id={id("limit")} name="creditLimit" inputMode="decimal" defaultValue={value("creditLimit")} aria-invalid={Boolean(error("creditLimit"))} />
        </FormField>
        <FormField id={id("rate")} label="Interest rate (%)" error={error("interestRate")} description="As the lender quotes it">
          <Input id={id("rate")} name="interestRate" inputMode="decimal" defaultValue={value("interestRate")} aria-invalid={Boolean(error("interestRate"))} />
        </FormField>
        <FormField id={id("due")} label="Due day" error={error("dueDay")} description="Day of the month, 1 to 31">
          <Input id={id("due")} name="dueDay" inputMode="numeric" defaultValue={value("dueDay")} aria-invalid={Boolean(error("dueDay"))} />
        </FormField>
        <FormField id={id("min")} label="Minimum payment" error={error("minPayment")}>
          <Input id={id("min")} name="minPayment" inputMode="decimal" defaultValue={value("minPayment")} aria-invalid={Boolean(error("minPayment"))} />
        </FormField>
        <FormField id={id("notes")} label="Notes" error={error("notes")} wide>
          <Input id={id("notes")} name="notes" maxLength={500} defaultValue={value("notes")} />
        </FormField>
        <FormFooter state={state} pending={pending}>
          {debt ? "Save" : "Add debt"}
        </FormFooter>
      </FieldGroup>
    </form>
  );
}

/** A category that sounds like debt repayment, to start the picker on. */
const DEBT_CATEGORY = /debt|loan|credit|card|bnpl|install?ment/i;

/** "Pay": records a payment towards a debt. It lowers the balance and, unless unticked, logs it as spending. */
export function DebtPaymentForm({ debt, categories, today }: { debt: DebtDTO; categories: FormCategory[]; today: string }) {
  const { state, pending, onSubmit, formKey, error } = useFormAction<DebtPaymentResult>(payDebt, {
    undo: (result) => (result.undo ? () => undoDebtPayment(result.undo!) : undefined),
  });
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const options = categories.filter((c) => !c.archived);
  const [logExpense, setLogExpense] = useState(state.values ? state.values.logExpense === "on" : true);
  const [date, setDate] = useState(state.values?.occurredOn ?? today);
  const [categoryId, setCategoryId] = useState(state.values?.categoryId ?? String(options.find((c) => DEBT_CATEGORY.test(c.name))?.id ?? ""));
  return (
    <form key={formKey} onSubmit={onSubmit} noValidate>
      <input type="hidden" name="id" value={debt.id} />
      <input type="hidden" name="categoryId" value={logExpense ? categoryId : ""} />
      <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id={id("amount")} label={`Amount paid (${debt.currency})`} error={error("amount")} description={debt.minPayment ? "Starts at the minimum payment" : undefined}>
          <Input id={id("amount")} name="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" defaultValue={state.values?.amount ?? debt.minPayment ?? undefined} aria-invalid={Boolean(error("amount"))} />
        </FormField>
        <FormField id={id("date")} label="Paid on" error={error("occurredOn")}>
          <DatePicker id={id("date")} name="occurredOn" value={date} onValueChange={setDate} today={today} aria-invalid={Boolean(error("occurredOn"))} />
        </FormField>
        <Field orientation="horizontal" className="sm:col-span-2">
          <Checkbox id={id("log")} name="logExpense" checked={logExpense} onCheckedChange={(checked) => setLogExpense(checked === true)} />
          <FieldLabel htmlFor={id("log")}>Count it as spending</FieldLabel>
        </Field>
        {logExpense && (
          <Field data-invalid={error("categoryId") ? true : undefined} className="sm:col-span-2">
            <FieldLabel id={id("category")}>Spending category</FieldLabel>
            {options.length === 0 ? (
              <p className="text-sm text-muted-foreground">No spending categories yet. Add one on Categories, or untick the box above.</p>
            ) : (
              <ToggleGroup type="single" variant="outline" size="sm" spacing={2} value={categoryId} onValueChange={(value) => value && setCategoryId(value)}
                aria-labelledby={id("category")} aria-invalid={Boolean(error("categoryId"))} className="flex-wrap">
                {options.map((c) => (
                  <ToggleGroupItem key={c.id} value={String(c.id)}>
                    <Swatch color={c.color} />
                    {c.name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
            {error("categoryId") && <FieldError>{error("categoryId")}</FieldError>}
          </Field>
        )}
        {logExpense && (
          <FormField id={id("account")} label="Paid from" error={error("account")} description="Optional" wide>
            <Input id={id("account")} name="account" maxLength={60} placeholder="GoTyme" defaultValue={state.values?.account} />
          </FormField>
        )}
        <FormFooter state={state} pending={pending}>Record payment</FormFooter>
      </FieldGroup>
    </form>
  );
}

/** "Pay": a debt's payment sheet. From sm a button on the debt's row; on phones the first thing in the debt's own sheet. */
function PayDebt({ debt, categories, today, phone = false }: { debt: DebtDTO; categories: FormCategory[]; today: string; phone?: boolean }) {
  return (
    <FormSheet
      title={`Pay ${debt.name}`}
      description="Takes the payment off the balance. Counted as spending, it shows on the Overview too."
      trigger={
        phone ? (
          <Button variant="outline" className="w-full">
            <HandCoins /> Record a payment
          </Button>
        ) : (
          <Button variant="outline" size="sm" aria-label={`Pay ${debt.name}`}>
            <HandCoins />
            <span className="hidden sm:inline">Pay</span>
          </Button>
        )
      }
    >
      <DebtPaymentForm debt={debt} categories={categories} today={today} />
    </FormSheet>
  );
}

/**
 * A hand-entered row's meta line. From sm as before: the parts, when it was updated, and an amber "Value due". On phones
 * the parts as a `MetaList` (never a dot left at a line's end), a value due for an update in the status look every
 * page uses.
 */
function RowMeta({ parts, updated, stale, kind }: { parts: (string | null)[]; updated: string; stale: boolean; kind: "holding" | "debt" }) {
  return (
    <>
      <span className="sm:hidden">
        <MetaList className="items-center" items={[...parts, stale && <StatusLabel tier="stale">{staleLabel(kind)}</StatusLabel>]} />
      </span>
      <span className="max-sm:hidden">
        {parts.filter(Boolean).join(" · ")}
        <span> · {updated}</span>
        {stale && <span className="text-warning-text"> · {staleLabel(kind)}</span>}
      </span>
    </>
  );
}

/**
 * Manual accounts and debts side by side on Accounts, each with its own add button ("New account", "New debt" on
 * phones), and the debts' payoff plan. On phones each card has the header every card has (title, a short description
 * under it, the button on the title's row), every row ends in a chevron (it opens the row's sheet), and archived rows
 * fold away under one row that says they're left out of net worth.
 */
export function ManualBalances({ accounts, debts, categories, today, plan }: {
  accounts: ManualAccountDTO[];
  debts: DebtDTO[];
  /** Spending categories, for logging a debt payment. */
  categories: FormCategory[];
  today: string;
  /** Open debts in PHP for the payoff plan; those without an exchange rate are left out. */
  plan: { debts: PlannerDebt[]; missingFx: string[] };
}) {
  const accountRow = (a: ManualAccountDTO) => (
    <EditableRow
      key={a.id}
      size="sm-row"
      name={a.name}
      editTitle={`Edit ${a.name}`}
      editDescription="Saving a new value also brings an archived account back into net worth."
      editForm={<ManualAccountForm account={a} />}
      archived={a.archived}
      onToggleArchive={() => setManualAccountArchived(a.id, !a.archived)}
      onDelete={() => deleteManualAccount(a.id)}
      deleteWarning="It stops counting in net worth. Archive it instead to keep it for later."
      aside={<RowFigure value={a.value} currency={a.currency} asOf={a.asOf} archived={a.archived} muted={a.archived || a.stale} />}
    >
      <ItemContent>
        <ItemTitle>{a.name}{a.archived && <span className="text-xs font-normal text-muted-foreground max-sm:hidden">Archived · not in net worth</span>}</ItemTitle>
        <ItemDescription clamp={2}>
          <RowMeta parts={[ASSET_CLASS_META[a.assetClass].label, a.platform]} updated={a.updated} stale={a.stale && !a.archived} kind="holding" />
        </ItemDescription>
      </ItemContent>
    </EditableRow>
  );

  const debtRow = (d: DebtDTO) => {
    const used = d.creditLimit ? d.balance / d.creditLimit : null;
    const payable = !d.archived && d.balance > 0;
    return (
      <EditableRow
        key={d.id}
        size="sm-row"
        name={d.name}
        editTitle={`Edit ${d.name}`}
        editDescription="Update the balance after each statement or payment."
        editForm={
          <>
            {/* Phones: the row opens this sheet, so a payment starts here (from sm, Pay sits on the row). */}
            {payable && (
              <div className="mb-6 sm:hidden">
                <PayDebt phone debt={d} categories={categories} today={today} />
              </div>
            )}
            <DebtForm debt={d} />
          </>
        }
        archived={d.archived}
        onToggleArchive={() => setDebtArchived(d.id, !d.archived)}
        onDelete={() => deleteDebt(d.id)}
        deleteWarning="It stops coming off net worth. Archive it instead once it's paid off."
        aside={<RowFigure value={-d.balance} currency={d.currency} asOf={d.asOf} archived={d.archived} muted={d.archived || d.stale} />}
        extra={payable ? <PayDebt debt={d} categories={categories} today={today} /> : undefined}
      >
        <ItemContent>
          <ItemTitle>{d.name}{d.archived && <span className="text-xs font-normal text-muted-foreground max-sm:hidden">Archived · not in net worth</span>}</ItemTitle>
          <ItemDescription clamp={2}>
            <RowMeta parts={[LIABILITY_KIND_LABELS[d.kind], d.lender, d.dueDay ? `due day ${d.dueDay}` : null]} updated={d.updated} stale={d.stale && !d.archived} kind="debt" />
          </ItemDescription>
          {used != null && !d.archived && (
            <span className="block group-data-[private=true]/shell:blur-sm">
              <Progress thin aria-label={`${Math.round(used * 100)}% of the credit limit used`} value={Math.min(used, 1) * 100} variant={used > 0.9 ? "destructive" : used >= 0.3 ? "warning" : "default"} />
            </span>
          )}
        </ItemContent>
      </EditableRow>
    );
  };

  return (
    <section aria-label="Manual accounts and debts" className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card id="manual" className="scroll-mt-24">
        {/* Phones: the standard card header (the wrapper steps aside so title, description and button share its grid). */}
        <CardHeader className="sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex flex-col gap-1 max-sm:contents">
            <CardTitle>
              <h2>Other accounts</h2>
            </CardTitle>
            <CardDescription>
              <span className="max-sm:hidden">What you own that nothing syncs. Update the value when it changes.</span>
              <span className="sm:hidden">Values you enter by hand</span>
            </CardDescription>
          </div>
          <CardAction className="sm:self-center">
            <FormSheet
              title="Add an account"
              description="It counts in net worth at the value you enter, until you update or archive it."
              trigger={
                <Button variant="outline" size="sm">
                  <Plus />
                  <span className="max-sm:hidden">Add account</span>
                  <span className="sm:hidden">New account</span>
                </Button>
              }
            >
              <ManualAccountForm />
            </FormSheet>
          </CardAction>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <EmptyState size="sm" title="None yet">Cash at home, e-wallets, a car or property: add them so net worth covers everything you own.</EmptyState>
          ) : (
            <ActiveThenArchived items={accounts} row={accountRow} none="None counted in net worth right now." />
          )}
        </CardContent>
      </Card>

      <Card id="debts" className="scroll-mt-24">
        <CardHeader className="sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex flex-col gap-1 max-sm:contents">
            <CardTitle>
              <h2>Debts</h2>
            </CardTitle>
            <CardDescription>
              <span className="max-sm:hidden">Credit cards, loans and buy now, pay later. Their balances come off net worth.</span>
              <span className="sm:hidden">Taken off net worth</span>
            </CardDescription>
          </div>
          <CardAction className="sm:self-center">
            <FormSheet
              title="Add a debt"
              description="Its balance comes off net worth until you update or archive it."
              trigger={
                <Button variant="outline" size="sm">
                  <Plus />
                  <span className="max-sm:hidden">Add debt</span>
                  <span className="sm:hidden">New debt</span>
                </Button>
              }
            >
              <DebtForm />
            </FormSheet>
          </CardAction>
        </CardHeader>
        <CardContent>
          {debts.length === 0 ? (
            <EmptyState size="sm" title="No debts">Add a card or loan and net worth takes it off. Nothing here means nothing owed is tracked, not that nothing is owed.</EmptyState>
          ) : (
            <ActiveThenArchived items={debts} row={debtRow} none="No open debts." />
          )}
        </CardContent>
      </Card>
      {plan.debts.length > 0 && <DebtPlanner debts={plan.debts} missingFx={plan.missingFx} today={today} className="lg:col-span-2" />}
    </section>
  );
}
