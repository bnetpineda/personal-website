"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { ArrowLeft, ArrowLeftRight, EyeOff, MoreHorizontal, ReceiptText, Unlink } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Swatch } from "@/components/ui/swatch";
import { fullDayLabel } from "@/lib/finance/dates";
import type { BankFiling } from "@/lib/finance/imports/review";
import type { FormState } from "@/lib/finance/schemas";
import { fileBankEntry, postBankEntry, unlinkBankTransfer } from "../_actions/bank-activity";
import type { FormCategory } from "./cash-flow-form";
import { CategoryChoice } from "./category-picker";
import { FlowAmount, ReviewFlag } from "./day-header";
import { FormFooter, FormSheetContent, notify, useFormAction } from "./form";
import { PrivateRegion } from "./shell";
import { Money } from "./ui";

function PostForm({ id, categories }: { id: string; categories: FormCategory[] }) {
  const { state, pending, onSubmit, error } = useFormAction(postBankEntry);
  const uid = useId();
  const [categoryId, setCategoryId] = useState(state.values?.categoryId ?? "");
  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="categoryId" value={categoryId} />
      <FieldGroup className="grid gap-4">
        <Field data-invalid={error("categoryId") ? true : undefined}>
          <FieldLabel id={`${uid}-category`}>Category</FieldLabel>
          {categories.length === 0 ? (
            <p className="text-sm text-muted-foreground">No categories of this kind yet. Add one on Categories first.</p>
          ) : (
            // Every category as a chip from sm; on phones the usual ones, with "All categories" for the rest.
            <CategoryChoice labelledBy={`${uid}-category`} options={categories} value={categoryId} onValueChange={setCategoryId} invalid={Boolean(error("categoryId"))} />
          )}
          {error("categoryId") && <FieldError>{error("categoryId")}</FieldError>}
        </Field>
        <FormFooter state={state} pending={pending}>Save</FormFooter>
      </FieldGroup>
    </form>
  );
}

type Choices = { post: boolean; transfer: boolean; ignore: boolean; unlink: boolean };

/**
 * Re-file one bank import: post it in a category, file it as a transfer between your accounts,
 * ignore it, or unlink it from a wrong transfer partner. Only moves that change something are offered.
 */
export function RefileActions({ id, description, income, choices, categories }: {
  id: string;
  description: string;
  /** Money in: posts as income. */
  income: boolean;
  choices: Choices;
  /** Active categories of the entry's kind. */
  categories: FormCategory[];
}) {
  const [posting, setPosting] = useState(false);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<FormState>) => startTransition(async () => {
    try { notify(await action()); }
    catch { notify({ ok: false, message: "Couldn't re-file that entry. Try again." }); }
  });
  if (!choices.post && !choices.transfer && !choices.ignore && !choices.unlink) return null;
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Re-file ${description}`} disabled={pending}>
            {pending ? <Spinner /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>File as</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {choices.post && <DropdownMenuItem onSelect={() => setPosting(true)}><ReceiptText /> {income ? "Income" : "Spending"}…</DropdownMenuItem>}
          {choices.transfer && <DropdownMenuItem onSelect={() => run(() => fileBankEntry(id, "transfer"))}><ArrowLeftRight /> Transfer between my accounts</DropdownMenuItem>}
          {choices.ignore && <DropdownMenuItem onSelect={() => run(() => fileBankEntry(id, "ignore"))}><EyeOff /> Ignore</DropdownMenuItem>}
          {choices.unlink && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => run(() => unlinkBankTransfer(id))}><Unlink /> Unlink from its pair</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {choices.post && (
        <Sheet open={posting} onOpenChange={setPosting}>
          <FormSheetContent title={income ? "File as income" : "File as spending"} description={`${description} counts as ${income ? "income" : "spending"} in the category you pick.`} onClose={() => setPosting(false)}>
            <PostForm id={id} categories={categories} />
          </FormSheetContent>
        </Sheet>
      )}
    </>
  );
}

/** One bank statement line, ready for a phone row and its sheet (worked out on the server). */
export interface BankLine {
  id: string;
  /** The bank's descriptor, as imported (the sheet's "Bank description"). */
  description: string;
  /** The descriptor cleaned for the row (displayTitle), and how it was paid ("Card payment") for its meta line. */
  title: string;
  type: string | null;
  amount: number;
  currency: string;
  /**
   * The amount in pesos, signed: as recorded once posted (the Overview's figure), otherwise at its day's rate; null
   * when there's no rate for it.
   */
  php: number | null;
  /** Counted in the day's total: not ignored, not a twin of something already logged. */
  counted: boolean;
  occurredOn: string;
  /** The bank's name. */
  bank: string;
  filing: BankFiling;
  /** How it was filed, in words ("Counted", "Transfer"…: `BANK_FILING_WORDS`). */
  status: string;
  category: string | null;
  /** The category's colour, for the row's dot. */
  color: string | null;
  by: "you" | "a rule" | "AI" | null;
  /** Why it went there, without the model's name. */
  reason: string | null;
  /** How sure AI said it was, 0–100. */
  confidence: number | null;
  /** AI filed it and wasn't sure: worth a look. */
  check: boolean;
  /** The other half of a transfer: "Sent to … (MariBank, Nov 23, 2026)". */
  partner: string | null;
  choices: Choices;
}

/**
 * A line's amount by the sign rule (money in green, out ink), except money that only moved between your own accounts:
 * a transfer is ink either way, never the green of income (decision 3 of .mobile-ux/R5-SPEC.md); a line that isn't
 * counted is grey.
 */
function LineAmount({ line, value, currency }: { line: BankLine; value: number; currency: string }) {
  if (line.counted && line.filing === "transfer") return <Money value={value} currency={currency} signed />;
  return <FlowAmount value={value} currency={currency} muted={!line.counted} />;
}

/** Where a line went, in a word or two: its category once it's counted, otherwise how it was filed. */
function filedAs(line: BankLine) {
  return line.filing === "posted" ? line.category ?? line.status : line.status;
}

/**
 * The row's leading mark, one rule for every line (decision 14 of .mobile-ux/R5-SPEC.md): a counted line's category
 * dot; any other line (a transfer, ignored, already logged, not filed yet) a neutral outline dot of the same size, its
 * state in words in the meta line. Never a mix of dots and icons in one column.
 */
function LineMark({ line }: { line: BankLine }) {
  return (
    <span className="flex size-4 items-center justify-center">
      <Swatch color={line.filing === "posted" && line.color ? line.color : "transparent"} />
    </span>
  );
}

/**
 * Phones: one bank line as a row like every list's: its cleaned name (up to two lines) with the amount on its line, at
 * the right edge where the day totals end; under it how it was paid, where it went and the bank, across the row, with
 * the amount in its own currency at the end when that isn't pesos. Pesos lead (as recorded once posted); money in is
 * green, out ink (a transfer ink either way), and a line that isn't counted (ignored, already logged) grey. Only a line that needs you
 * carries a mark ("Needs review": AI wasn't sure). The row opens its sheet with the details and the moves that re-file
 * it.
 */
export function BankLineRow({ line, categories }: { line: BankLine; categories: FormCategory[] }) {
  const [open, setOpen] = useState(false);
  // Without a rate for it, its own currency leads.
  const lead = line.php == null ? <LineAmount line={line} value={line.amount} currency={line.currency} /> : <LineAmount line={line} value={line.php} currency="PHP" />;
  const original = line.php != null && line.currency !== "PHP" ? <Money value={line.amount} currency={line.currency} signed /> : null;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Item size="row" variant="interactive">
        <SheetTrigger asChild>
          <button type="button" className="flex min-w-0 flex-1 items-start gap-3 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">
            <ItemMedia>
              <LineMark line={line} />
            </ItemMedia>
            <ItemContent>
              <div className="flex items-baseline justify-between gap-3">
                <ItemTitle>
                  {/* A line that isn't counted steps back whole: title, amount and meta in grey. */}
                  <span className={cn("line-clamp-2 group-data-[private=true]/shell:blur-sm", !line.counted && "text-muted-foreground")}>{line.title}</span>
                </ItemTitle>
                <span className="shrink-0 font-mono text-sm max-lg:type-amount">{lead}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <ItemDescription clamp="none">
                  <MetaList
                    items={[
                      line.check && <ReviewFlag key="review" reason={line.reason} />,
                      line.type,
                      <span key="filed" className={cn(line.filing === "pending" && "text-warning-text")}>
                        {filedAs(line)}
                      </span>,
                      line.bank,
                    ]}
                  />
                </ItemDescription>
                {original && <span className="shrink-0 font-mono text-muted-foreground type-meta max-lg:font-sans">{original}</span>}
              </div>
            </ItemContent>
          </button>
        </SheetTrigger>
      </Item>
      <FormSheetContent title={line.amount > 0 ? "Money in" : "Money out"} onClose={() => setOpen(false)}>
        <BankLineDetails line={line} categories={categories} close={() => setOpen(false)} />
      </FormSheetContent>
    </Sheet>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{term}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/** A bank line's sheet: what it is, how it was filed and why, then the moves that change it. */
function BankLineDetails({ line, categories, close }: { line: BankLine; categories: FormCategory[]; close: () => void }) {
  const [posting, setPosting] = useState(false);
  const [pending, startTransition] = useTransition();
  const income = line.amount > 0;
  const run = (action: () => Promise<FormState>) =>
    startTransition(async () => {
      try {
        const result = await action();
        notify(result);
        if (result.ok) close();
      } catch {
        notify({ ok: false, message: "Couldn't re-file that entry. Try again." });
      }
    });

  if (posting) {
    return (
      <div className="flex flex-col gap-4">
        <Button variant="ghost" size="sm" className="self-start max-lg:-ml-2.5" onClick={() => setPosting(false)}>
          <ArrowLeft /> Other choices
        </Button>
        <p className="text-sm text-muted-foreground">It counts as {income ? "income" : "spending"} in the category you pick.</p>
        <PostForm id={line.id} categories={categories} />
      </div>
    );
  }

  const { choices } = line;
  // The reason only when it adds something: "Transfer" under a transfer says nothing new.
  const said = [line.status, line.category].filter(Boolean).map((s) => s!.toLowerCase());
  const reason = line.reason && !said.includes(line.reason.toLowerCase()) ? line.reason : null;
  return (
    <PrivateRegion>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <p className="font-medium break-words group-data-[private=true]/shell:blur-sm">{line.title}</p>
          <p className="text-sm text-muted-foreground">
            {[fullDayLabel(line.occurredOn), line.type, line.bank].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-2 font-display text-3xl">
            <LineAmount line={line} value={line.php ?? line.amount} currency={line.php == null ? line.currency : "PHP"} />
          </p>
          {line.php != null && line.currency !== "PHP" && (
            <p className="font-mono text-sm text-muted-foreground max-lg:type-meta">
              <Money value={line.amount} currency={line.currency} signed />
            </p>
          )}
          {!line.counted && <p className="text-sm text-muted-foreground">Left out of every total</p>}
        </div>
        <dl className="flex flex-col gap-3 border-t border-border/15 pt-4 text-sm">
          <Fact term="Filed as">
            {line.filing === "posted" ? (income ? "Income" : "Spending") : line.status}
            {line.filing === "posted" && line.category && ` · ${line.category}`}
          </Fact>
          <Fact term="By">
            {line.by ?? "Not filed yet"}
            {line.by === "AI" && line.confidence != null && <span className={cn(line.check && "font-medium text-warning-text")}> · {line.confidence}% sure</span>}
          </Fact>
          {reason && <Fact term="Why">{reason}</Fact>}
          {line.partner && (
            <Fact term="Paired with">
              <span className="group-data-[private=true]/shell:blur-sm">{line.partner}</span>
            </Fact>
          )}
          {/* What the bank wrote, as imported: search finds it, and the row's name is made from it. */}
          <Fact term="Bank description">
            <span className="break-words group-data-[private=true]/shell:blur-sm">{line.description}</span>
          </Fact>
        </dl>
        {line.check && <p className="text-sm">AI wasn&apos;t sure about this one. If it&apos;s wrong, file it below: AI won&apos;t change your choice, and learns from it.</p>}
        {(choices.post || choices.transfer || choices.ignore || choices.unlink) && (
          <section aria-label="File it as" className="flex flex-col gap-2">
            <h3 className="text-muted-foreground type-eyebrow">File it as</h3>
            {choices.post && (
              <Button variant="outline" className="w-full" disabled={pending} onClick={() => setPosting(true)}>
                <ReceiptText /> {income ? "Income" : "Spending"}…
              </Button>
            )}
            {choices.transfer && (
              <Button variant="outline" className="w-full" disabled={pending} onClick={() => run(() => fileBankEntry(line.id, "transfer"))}>
                <ArrowLeftRight /> Transfer between my accounts
              </Button>
            )}
            {choices.ignore && (
              <Button variant="outline" className="w-full" disabled={pending} onClick={() => run(() => fileBankEntry(line.id, "ignore"))}>
                <EyeOff /> Ignore
              </Button>
            )}
            {choices.unlink && (
              <Button variant="outline" className="w-full" disabled={pending} onClick={() => run(() => unlinkBankTransfer(line.id))}>
                <Unlink /> Unlink from its pair
              </Button>
            )}
            {pending && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Spinner /> Saving…
              </p>
            )}
          </section>
        )}
      </div>
    </PrivateRegion>
  );
}
