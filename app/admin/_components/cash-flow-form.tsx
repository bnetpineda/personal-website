"use client";

import { useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { ChevronDown, GraduationCap, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input, InputGroup } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { EntrySuggestion } from "@/lib/dal";
import { PROVIDERS } from "@/lib/finance/connections/meta";
import { CURRENCIES, type CashFlowKind } from "@/lib/finance/constants";
import { addDays, isMonth, monthLabel, todayManila } from "@/lib/finance/dates";
import { accountCurrency, guessEntry } from "@/lib/finance/entry-guess";
import { filingNote, type FilingNote } from "@/lib/finance/notes";
import { deleteCashFlow, saveCashFlow } from "../_actions/cash-flows";
import { filingReason, needsCheck } from "./bank-lines";
import { CategoryChoice } from "./category-picker";
import { ReviewFlag } from "./day-header";
import { carryOver, type CarriedEntry } from "./entry-carry";
import { FormField, FormFooter, useFormAction } from "./form";
import { useAdminUi } from "./shell";
import { Money } from "./ui";

export interface FormCategory {
  id: number;
  name: string;
  color: string;
  archived: boolean;
}

export interface CashFlowFormProps {
  kind: CashFlowKind;
  categories: FormCategory[];
  accounts: string[];
  /** Past descriptions and category rules for this kind; typing a description fills in what it can (entry-guess.ts). */
  suggestions?: EntrySuggestion[];
  defaults: {
    occurredOn: string;
    currency?: string | null;
    categoryId?: number | null;
    account?: string | null;
    amount?: number;
    description?: string;
    notes?: string | null;
  };
  /** Posting a due occurrence of a recurring item (links the entry and advances the item). */
  recurring?: { id: string; on: string };
  entry?: {
    id: string;
    occurredOn: string;
    amount: number;
    currency: string;
    categoryId: number;
    description: string;
    account: string | null;
    notes: string | null;
    /** What it was recorded as in pesos (said under a foreign amount). */
    amountPhp?: number;
  };
  /** Focus the amount on open (the add sheet). */
  autoFocus?: boolean;
  /** Warn when a new entry's date belongs outside the month currently on screen. */
  viewedMonth?: string;
}

export function CashFlowForm({ kind, categories, accounts, suggestions = [], defaults, entry, recurring, autoFocus, viewedMonth }: CashFlowFormProps) {
  // A fresh entry can be taken back from the toast; posting a recurring item or editing can't.
  // Fields remount (formKey) only after a successful save, so typed values survive errors.
  const { state, pending, onSubmit, formKey, error } = useFormAction(saveCashFlow, {
    undo: (s) => (!entry && !recurring && s.id ? () => deleteCashFlow(s.id!) : undefined),
  });
  // "Save & add another" starts the next entry with the last one's date, currency, category and account
  // (five receipts from last Saturday shouldn't mean picking the date five times). Only the amount
  // and description start blank. It only shows once the save succeeded and the fields remount.
  const [carried, setCarried] = useState<CarriedEntry | null>(null);
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const stay = (event.nativeEvent as SubmitEvent).submitter?.hasAttribute("data-stay");
    setCarried(stay ? carryOver(new FormData(event.currentTarget)) : null);
    onSubmit(event);
  };
  return (
    <CashFlowFields
      key={formKey}
      kind={kind}
      categories={categories}
      accounts={accounts}
      suggestions={suggestions}
      defaults={carried ? { ...defaults, ...carried } : defaults}
      entry={entry}
      recurring={recurring}
      autoFocus={autoFocus}
      viewedMonth={viewedMonth}
      onSubmit={submit}
      footer={
        <FormFooter
          state={state}
          pending={pending}
          secondary={!entry && !recurring && <Button type="submit" variant="outline" data-stay disabled={pending}>Save &amp; add another</Button>}
        >
          {entry ? "Save" : recurring ? "Post" : kind === "expense" ? "Add expense" : "Add income"}
        </FormFooter>
      }
      error={error}
    />
  );
}

function CashFlowFields({
  kind,
  categories,
  accounts,
  suggestions,
  defaults,
  entry,
  recurring,
  autoFocus,
  viewedMonth,
  onSubmit,
  footer,
  error,
}: Omit<CashFlowFormProps, "suggestions"> & {
  suggestions: EntrySuggestion[];
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  footer: React.ReactNode;
  error: (name: string) => string | undefined;
}) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const expense = kind === "expense";
  const today = todayManila();
  const yesterday = addDays(today, -1);
  const options = categories.filter((c) => !c.archived || c.id === entry?.categoryId);

  const initialCategory = String(entry?.categoryId ?? defaults.categoryId ?? "");
  const [categoryId, setCategoryId] = useState(options.some((c) => String(c.id) === initialCategory) ? initialCategory : "");
  const [date, setDate] = useState(entry?.occurredOn ?? defaults.occurredOn);
  const [account, setAccount] = useState((entry ? entry.account : defaults.account) ?? "");
  const [currency, setCurrency] = useState(entry?.currency ?? defaults.currency ?? "PHP");
  const amountInput = useRef<HTMLInputElement>(null);
  // Guesses only fill fields the user hasn't set by hand.
  const [touched, setTouched] = useState({ category: Boolean(entry), account: Boolean(entry), currency: Boolean(entry) });
  // A new entry's category is picked for them (the last one they typed, or what the description matched): it says so
  // until they pick one, so an expense isn't saved under a guess unnoticed.
  const [suggested, setSuggested] = useState<"last" | "description" | null>(!entry && !recurring && categoryId ? "last" : null);
  const phone = usePhone();
  const accountInput = useRef<HTMLInputElement>(null);
  const pastDescriptions = suggestions.filter((s) => !s.rule);
  // The importer's own note (how it filed the entry) is a read-only line, not text in the person's Notes. It is kept
  // as it was unless they write a note of their own.
  const filed = filingNote(entry?.notes);
  const machineNote = filed ? entry!.notes! : null;
  const [notes, setNotes] = useState((machineNote ? "" : (entry ? entry.notes : defaults.notes)) ?? "");
  // An imported entry's description is its statement line: a bank's, or a broker's.
  const source = entry?.account?.trim().toLowerCase() ?? "";
  const descriptionLabel = ["ibkr", "binance", "hyperliquid"].includes(source) ? "Statement description" : filed || (PROVIDERS as readonly string[]).includes(source) ? "Bank description" : "Description";
  // Only a currency the picker offers can be filled in.
  const offered = (code: string | null) => (code && (CURRENCIES as readonly string[]).includes(code) ? code : null);

  // The description says the most: last time's category, account and currency, and the usual amount
  // when the amount is still empty. An account on its own says its currency.
  const suggest = (description: string) => {
    const match = guessEntry(description, suggestions);
    if (!match) return;
    if (!touched.category && options.some((c) => c.id === match.categoryId)) {
      setCategoryId(String(match.categoryId));
      if (!entry && !recurring) setSuggested("description");
    }
    const nextAccount = !touched.account && match.account ? match.account : account;
    if (nextAccount !== account) setAccount(nextAccount);
    const nextCurrency = touched.currency ? currency : (offered(match.currency) ?? offered(accountCurrency(nextAccount, suggestions)) ?? currency);
    if (nextCurrency !== currency) setCurrency(nextCurrency);
    const amount = amountInput.current;
    if (amount && !amount.value && match.amount != null && match.currency === nextCurrency) amount.value = String(match.amount);
  };
  const pickAccount = (value: string) => {
    setAccount(value);
    setTouched((t) => ({ ...t, account: true }));
    const known = touched.currency ? null : offered(accountCurrency(value, suggestions));
    if (known) setCurrency(known);
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="categoryId" value={categoryId} />
      {entry && <input type="hidden" name="id" value={entry.id} />}
      {recurring && (
        <>
          <input type="hidden" name="recurringId" value={recurring.id} />
          <input type="hidden" name="recurringOn" value={recurring.on} />
        </>
      )}
      <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/*
          The amount leads the form: on phones one field, the currency inline at its start and the figure in the display
          face, with one focus ring around both (InputGroup). A foreign amount says what it was recorded as in pesos.
        */}
        <FormField
          id={id("amount")}
          label="Amount"
          error={error("amount") ?? error("currency")}
          description={entry && entry.currency !== "PHP" && entry.amountPhp != null ? <RecordedPesos value={entry.amountPhp} /> : undefined}
          wide
        >
          <InputGroup>
            <Select name="currency" value={currency} onValueChange={(value) => { setCurrency(value); setTouched((t) => ({ ...t, currency: true })); }}>
              <SelectTrigger aria-label="Currency">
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
            <Input
              ref={amountInput}
              id={id("amount")}
              name="amount"
              variant="amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              autoFocus={autoFocus}
              defaultValue={entry?.amount ?? defaults.amount}
              aria-invalid={Boolean(error("amount"))}
            />
          </InputGroup>
        </FormField>

        <Field data-invalid={error("categoryId") ? true : undefined} className="sm:col-span-2">
          <FieldLabel id={id("category")}>Category</FieldLabel>
          {options.length === 0 ? (
            <p className="text-sm text-muted-foreground">No {expense ? "expense" : "income"} categories yet — add one from Manage categories.</p>
          ) : (
            <CategoryChoice
              labelledBy={id("category")}
              options={options}
              value={categoryId}
              invalid={Boolean(error("categoryId"))}
              onValueChange={(value) => {
                setCategoryId(value);
                setTouched((t) => ({ ...t, category: true }));
              }}
            />
          )}
          {error("categoryId") && <FieldError>{error("categoryId")}</FieldError>}
          {suggested && !touched.category && categoryId && (
            <FieldDescription>{suggested === "last" ? "Suggested: the category of your last entry" : "Suggested from past entries like this"}</FieldDescription>
          )}
          {filed && <FiledBy filed={filed} />}
        </Field>

        {entry ? (
          // An entry's own text, whole: a long descriptor wraps onto a second line instead of being cut off. An
          // imported one is the bank's (the list shows it cleaned up).
          <FormField id={id("description")} label={descriptionLabel} error={error("description")} wide>
            <Textarea
              id={id("description")}
              name="description"
              size="line"
              rows={1}
              maxLength={200}
              autoComplete="off"
              enterKeyHint="done"
              placeholder={expense ? "e.g. Groceries at SM" : "e.g. September salary"}
              defaultValue={entry.description}
              onKeyDown={submitOnEnter}
              onChange={(e) => {
                // One line of text, even when pasted with line breaks.
                if (/\n/.test(e.currentTarget.value)) e.currentTarget.value = e.currentTarget.value.replace(/\s*\n\s*/g, " ");
              }}
              aria-invalid={Boolean(error("description"))}
            />
          </FormField>
        ) : (
          <FormField id={id("description")} label="Description" error={error("description")} description="Optional — blank uses the category name" wide>
            <Input
              id={id("description")}
              name="description"
              list={pastDescriptions.length > 0 ? id("suggestions") : undefined}
              maxLength={200}
              autoComplete="off"
              placeholder={expense ? "e.g. Groceries at SM" : "e.g. September salary"}
              defaultValue={defaults.description}
              onChange={(e) => suggest(e.target.value)}
              aria-invalid={Boolean(error("description"))}
            />
            {pastDescriptions.length > 0 && (
              <datalist id={id("suggestions")}>
                {pastDescriptions.map((s) => (
                  <option key={s.description} value={s.description} />
                ))}
              </datalist>
            )}
          </FormField>
        )}

        <FormField id={id("date")} label="Date" error={error("occurredOn")}
          description={!entry && viewedMonth && isMonth(date.slice(0, 7)) && date.slice(0, 7) !== viewedMonth
            ? `This entry will appear in ${monthLabel(date.slice(0, 7))}, not the ${monthLabel(viewedMonth)} view.` : undefined}>
          <div className="flex flex-col gap-2">
            <DatePicker
              id={id("date")}
              name="occurredOn"
              value={date}
              onValueChange={setDate}
              today={today}
              aria-invalid={Boolean(error("occurredOn"))}
            />
            {/* Shortcuts for a new entry; an entry that already has its date doesn't need them. */}
            {!entry && (
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={date === today ? "today" : date === yesterday ? "yesterday" : ""}
                onValueChange={(value) => value && setDate(value === "today" ? today : yesterday)}
                aria-label="Quick date"
              >
                <ToggleGroupItem value="today">Today</ToggleGroupItem>
                <ToggleGroupItem value="yesterday">Yesterday</ToggleGroupItem>
              </ToggleGroup>
            )}
          </div>
        </FormField>

        <FormField id={id("account")} label={expense ? "Paid with" : "Received in"} error={error("account")}>
          {/* Phones: the accounts used before are a list to pick from, so the field ends in the chevron every picker has. */}
          {phone && accounts.length > 0 ? (
            <InputGroup>
              <Input
                ref={accountInput}
                id={id("account")}
                name="account"
                list={id("accounts")}
                maxLength={60}
                placeholder="e.g. GCash"
                value={account}
                onChange={(e) => pickAccount(e.target.value)}
              />
              <Button type="button" variant="ghost" size="icon" aria-label="Accounts used before" onClick={() => showOptions(accountInput.current)}>
                <ChevronDown />
              </Button>
            </InputGroup>
          ) : (
            <Input
              id={id("account")}
              name="account"
              list={id("accounts")}
              maxLength={60}
              placeholder="e.g. GCash"
              value={account}
              onChange={(e) => pickAccount(e.target.value)}
            />
          )}
          <datalist id={id("accounts")}>
            {accounts.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </FormField>

        <FormField id={id("notes")} label="Notes" error={error("notes")} wide>
          <Input
            id={id("notes")}
            // Left empty, the importer's note stays as it was (the hidden field); a note of their own replaces it.
            name={machineNote && !notes.trim() ? undefined : "notes"}
            maxLength={500}
            placeholder="Optional"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          {machineNote && !notes.trim() && <input type="hidden" name="notes" value={machineNote} />}
        </FormField>
        {footer}
      </FieldGroup>
    </form>
  );
}

/**
 * "Recorded as ₱1,234.56 at that day's rate", under a foreign amount: the pesos the lists show. A sheet is a portal,
 * outside the shell's Hide amounts boundary, so it brings its own (inline: it sits in the field's hint).
 */
function RecordedPesos({ value }: { value: number }) {
  const { hidden } = useAdminUi().privacy;
  return (
    <span data-private={hidden} className="group/shell">
      Recorded as <Money value={value} /> at that day&apos;s rate
    </span>
  );
}

const PHONE = "(max-width: 639px)";

/** Whether the screen is phone-sized (below sm); false on the server. */
function usePhone() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(PHONE).matches,
    () => false
  );
}

/** Opens a field's suggestions (its datalist) where the browser can; otherwise focusing it brings them up as you type. */
function showOptions(input: HTMLInputElement | null) {
  if (!input) return;
  input.focus();
  try {
    input.showPicker?.();
  } catch {
    // Not supported for this field here: the keyboard's suggestions take over.
  }
}

/** Enter saves, as it does in a one-line field, instead of starting a new line. */
function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

/**
 * How the importer filed the entry, read only, under its category: "Filed by AI · 85% sure", "Needs review · AI was
 * 54% sure", "Filed by a rule you taught". The AI's reason shows on hover.
 */
function FiledBy({ filed }: { filed: FilingNote }) {
  if (filed.by === "ai") {
    const { reason, confidence } = filingReason(filed.reason);
    if (needsCheck("ai", confidence)) {
      return (
        <FieldDescription title={reason ?? undefined}>
          <ReviewFlag reason={reason} /> · AI was {confidence}% sure
        </FieldDescription>
      );
    }
    return (
      <FieldDescription title={reason ?? undefined}>
        <span className="inline-flex items-center gap-1.5">
          <Sparkles aria-hidden className="size-3.5 shrink-0" />
          Filed by AI{confidence != null && ` · ${confidence}% sure`}
        </span>
      </FieldDescription>
    );
  }
  const label =
    filed.by === "taught"
      ? filed.auto ? "Filed by a rule made automatically" : "Filed by a rule you taught"
      : filed.manual ? "Imported · filed by you" : /^Automatically imported/.test(filed.reason) ? "Filed by a rule when imported" : "Imported";
  return (
    <FieldDescription>
      <span className="inline-flex items-center gap-1.5">
        {filed.by === "taught" && <GraduationCap aria-hidden className="size-3.5 shrink-0" />}
        {label}
      </span>
    </FieldDescription>
  );
}
