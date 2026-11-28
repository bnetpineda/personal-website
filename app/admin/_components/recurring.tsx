import { Badge } from "@/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { Swatch } from "@/components/ui/swatch";
import type { RecurringRow } from "@/lib/dal";
import type { CashFlowKind } from "@/lib/finance/constants";
import { daysBetween, dayLabel, shortDayLabel } from "@/lib/finance/dates";
import type { Occurrence } from "@/lib/finance/recurrence";
import { skipRecurring } from "../_actions/recurring";
import { CashFlowForm, type FormCategory } from "./cash-flow-form";
import { DueActions, PostAllButton } from "./due-actions";
import { Money, Panel } from "./ui";

/* Server-safe pieces for recurring items (lists of scheduled occurrences). */

/** When an occurrence falls, in parts: "Today", "Tomorrow", or the day and how far off it is ("Mon, Dec 1", "in 3 d"). */
export function whenParts(date: string, today: string): string[] {
  const inDays = daysBetween(today, date);
  if (inDays === 0) return ["Today"];
  if (inDays === 1) return ["Tomorrow"];
  if (inDays < 0) return [dayLabel(date), `${-inDays} d ago`];
  return [dayLabel(date), `in ${inDays} d`];
}

export function whenLabel(date: string, today: string): string {
  return whenParts(date, today).join(" · ");
}

/** A schedule's next date in a phone row's meta line: "Due today", "Due tomorrow", "Next Dec 1". */
export function nextLabel(date: string, today: string): string {
  const inDays = daysBetween(today, date);
  return inDays === 0 ? "Due today" : inDays === 1 ? "Due tomorrow" : `Next ${shortDayLabel(date)}`;
}

/**
 * Scheduled occurrences, signed (+ income / − expense) so a mixed list reads as cash flow. `row`: the phone
 * list record (title and amount on one line, the date and category under it on one line).
 */
export function OccurrenceList({ items, today, size = "sm" }: { items: Occurrence<RecurringRow>[]; today: string; size?: "sm" | "xs" | "row" }) {
  const row = size === "row";
  return (
    <ItemGroup>
      {items.map(({ item: r, date }) => (
        <Item key={`${r.id}-${date}`} size={size}>
          <ItemMedia>
            <Swatch color={r.categoryColor} />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>
              {row ? <span className="truncate">{r.description}</span> : r.description}
              {!r.autoPost && <Badge variant="outline">Confirm</Badge>}
            </ItemTitle>
            {row ? (
              <ItemDescription>
                <MetaList items={[...whenParts(date, today), r.categoryName]} />
              </ItemDescription>
            ) : (
              <ItemDescription>{[whenLabel(date, today), r.categoryName].join(" · ")}</ItemDescription>
            )}
          </ItemContent>
          <ItemActions>
            <span className="font-mono text-sm max-lg:type-amount">
              {/* Phones: the one sign rule for lists (decision 5 of R4-SPEC.md): money in green with +, out in ink. */}
              <Money value={r.kind === "expense" ? -r.amount : r.amount} currency={r.currency} signed tone={row ? "flow" : true} />
            </span>
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  );
}

interface DueProps {
  due: Occurrence<RecurringRow>[];
  today: string;
  categories: Record<CashFlowKind, FormCategory[]>;
  accounts: string[];
}

/** Due occurrences of items that wait for confirmation, each with Post / adjust / Skip. */
export function DueList({ due, today, categories, accounts, size = "sm" }: DueProps & { size?: "sm" | "xs" }) {
  return (
    <ItemGroup>
      {due.map(({ item: r, date }) => (
        <Item key={`${r.id}-${date}`} size={size}>
          <ItemMedia>
            <Swatch color={r.categoryColor} />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>{r.description}</ItemTitle>
            <ItemDescription>
              {whenLabel(date, today)} ·{" "}
              {/* Phones: the one sign rule for lists (in green with +, out ink); from lg as before. */}
              <span className="lg:hidden">
                <Money value={r.kind === "expense" ? -r.amount : r.amount} currency={r.currency} signed tone="flow" />
              </span>
              <span className="max-lg:hidden">
                <Money value={r.kind === "expense" ? -r.amount : r.amount} currency={r.currency} signed tone />
              </span>
            </ItemDescription>
          </ItemContent>
          {/*
            Phones: the buttons take a line of their own under the item. Beside it they left the name a column one word
            wide (the content shrinks to make room for three buttons).
          */}
          <ItemActions className="max-sm:basis-full max-sm:justify-end">
            <DueActions
              name={r.description}
              occurrence={{ id: r.id, on: date }}
              onSkip={skipRecurring.bind(null, r.id, date)}
              form={
                <CashFlowForm
                  kind={r.kind}
                  categories={categories[r.kind]}
                  accounts={accounts}
                  recurring={{ id: r.id, on: date }}
                  defaults={{
                    occurredOn: date,
                    amount: r.amount,
                    currency: r.currency,
                    categoryId: r.categoryId,
                    description: r.description,
                    account: r.account,
                    notes: r.notes,
                  }}
                />
              }
            />
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  );
}

/** Posts every due occurrence at its saved amount. */
export function PostAllDue({ due }: { due: Occurrence<RecurringRow>[] }) {
  return <PostAllButton occurrences={due.map(({ item, date }) => ({ id: item.id, on: date }))} />;
}

/**
 * "Needs confirming": due occurrences of items that wait for confirmation, each with
 * Post / adjust / Skip, plus "Post all" when there's more than one.
 */
export function DuePanel(props: DueProps) {
  if (props.due.length === 0) return null;
  return (
    <Panel title={`Needs confirming · ${props.due.length}`} action={props.due.length > 1 ? <PostAllDue due={props.due} /> : undefined}>
      <DueList {...props} />
    </Panel>
  );
}
