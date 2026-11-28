import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { MetaList } from "@/components/ui/meta-list";
import { Progress } from "@/components/ui/progress";
import { Swatch } from "@/components/ui/swatch";
import { distinctCategoryColors } from "../../_components/overview-format";
import { getCashFlows, getCategories, getCategoryTotals, getCategoryUsage, getMonthBudgets, getRecordedMonths, getStatementImports } from "@/lib/dal";
import { monthBudget } from "@/lib/finance/calc";
import { PROVIDER_META } from "@/lib/finance/connections/meta";
import type { CashFlowKind } from "@/lib/finance/constants";
import { monthLabel, todayManila } from "@/lib/finance/dates";
import { missingStatementProviders } from "@/lib/finance/imports/coverage";
import { getCategoryRules } from "@/lib/finance/imports/dal";
import { cn } from "@/lib/utils";
import { deleteCategory, setCategoryArchived } from "../../_actions/categories";
import { setRuleEnabled } from "../../_actions/imports";
import { deleteRule } from "../../_actions/rules";
import { CategoryForm } from "../../_components/category-form";
import { AddRuleButton, RuleForm, RuleToggle } from "../../_components/import-controls";
import { entryKindLabel } from "../../_components/labels";
import { openingMonth } from "../../_components/nav";
import { EditableRow } from "../../_components/row-actions";
import { StatusLabel } from "../../_components/status-label";
import { SectionCard } from "../../_components/summary-card";
import { Money, PageHeader, Pct } from "../../_components/ui";
import { Fold } from "../../_components/fold";
import { countByCategory, monthRows, type MonthRow } from "./month-rows";
import { NewCategoryButton } from "./new-category";

export const metadata: Metadata = {
  title: "Categories",
};

type Category = Awaited<ReturnType<typeof getCategories>>[number];

/** Budget used from here is said in words too (amber), not only by the bar. */
const NEAR_BUDGET = 0.85;

/** A phone row's figure: on the title's line, flush right. */
function RowFigure({ children }: { children: ReactNode }) {
  return <span className="flex shrink-0 flex-col items-end self-start font-mono text-sm max-lg:type-amount">{children}</span>;
}

/**
 * The categories entries are filed under, and the rules that pin a merchant to one. Rarely needed, so
 * it isn't in the main navigation: the Overview's By category panel and ⌘K open it. Budgets stay on
 * the Overview, beside the spending they limit. On phones each category shows what the month recorded
 * (and its budget), the biggest first; the ones with nothing recorded fold away.
 */
/** Server Actions run under the calling page's limit (⌘K can sync from any page); see lib/finance/deadline.ts. */
export const maxDuration = 120;

export default async function CategoriesPage() {
  const current = todayManila().slice(0, 7);
  const [categories, usage, rules, recorded, coverage] = await Promise.all([getCategories(), getCategoryUsage(), getCategoryRules(), getRecordedMonths(), getStatementImports()]);
  // The Overview's shades for categories that share a palette colour, so each looks the same on both pages.
  const shade = distinctCategoryColors(categories);
  // The month the Overview opens on, so the two pages show the same month's amounts.
  const month = openingMonth(recorded, current) ?? current;
  const [expenseTotals, incomeTotals, monthBudgets, monthEntries] = await Promise.all([getCategoryTotals("expense", month), getCategoryTotals("income", month), getMonthBudgets(month), getCashFlows({ month })]);
  // The month's entries per category, so a row's count covers the same month as its amount (not all time).
  const monthCounts = countByCategory(monthEntries);
  const missing = missingStatementProviders(coverage, month);
  // Without every statement, a category with nothing recorded is unknown, not zero.
  const provisional = missing.length > 0 || month > current;
  const monthName = monthLabel(month, "short");
  // Phones: said once, under the first list's title (both lists cover the same month; never the same caption on two
  // cards), the missing statement in the look that state has on every page. Rows then say "2 entries", not the month.
  const recordedNote = (
    <MetaList items={[`Recorded in ${monthName}${month === current ? " so far" : ""}`, missing.length > 0 && <StatusLabel>Statement due</StatusLabel>]} />
  );

  const editRow = (c: Category, kind: CashFlowKind, phone: boolean, children: ReactNode, aside?: ReactNode) => {
    const used = usage.get(c.id) ?? 0;
    return (
      <EditableRow
        key={c.id}
        size={phone ? "row" : undefined}
        name={c.name}
        editForm={<CategoryForm kind={kind} category={{ id: c.id, kind: c.kind, name: c.name, color: c.color, monthlyBudget: c.monthlyBudget }} />}
        archived={c.archived}
        onToggleArchive={setCategoryArchived.bind(null, c.id, !c.archived)}
        onDelete={used === 0 ? deleteCategory.bind(null, c.id) : undefined}
        media={
          <ItemMedia>
            <Swatch color={shade.get(c.id) ?? c.color} />
          </ItemMedia>
        }
        aside={aside}
      >
        {children}
      </EditableRow>
    );
  };

  const categoryList = (kind: CashFlowKind) => (
    <ItemGroup>
      {categories
        .filter((c) => c.kind === kind)
        .map((c) => {
          const used = usage.get(c.id) ?? 0;
          return editRow(
            c,
            kind,
            false,
            <ItemContent>
              <ItemTitle>
                {c.name}
                {c.archived && <Badge variant="outline">Archived</Badge>}
              </ItemTitle>
              <ItemDescription>
                {used} {used === 1 ? "entry" : "entries"}
                {kind === "expense" && c.monthlyBudget ? (
                  <>
                    {" · budget "}
                    <Money value={c.monthlyBudget} />
                  </>
                ) : null}
              </ItemDescription>
            </ItemContent>
          );
        })}
    </ItemGroup>
  );

  /**
   * Phones: what each category recorded this month, flush right, the biggest first, with its budget as a
   * hairline. Categories with nothing recorded (and archived ones) fold under one row, still a tap away.
   */
  const phoneCategoryList = (kind: CashFlowKind) => {
    // Nothing recorded this month and no budget to watch (archived ones included): one tap away, not in the way.
    const { shown, folded } = monthRows(
      categories.filter((c) => c.kind === kind),
      kind === "expense" ? expenseTotals : incomeTotals,
      (c) => (kind === "expense" ? monthBudget(c, monthBudgets) : null),
      provisional
    );
    const row = ({ category: c, value, budget }: MonthRow<Category>) => {
      const count = monthCounts.get(c.id) ?? 0;
      const ratio = budget != null && value != null ? value / budget : null;
      // What the month recorded: the same month as the amount beside it (all-time use shows in the category's sheet,
      // which offers Delete only while it's unused). Folded rows have nothing to add: their fold says it once.
      const meta = budget != null ? (
        ratio == null ? (
          <MetaList items={[<>Budget <Money value={budget} /></>, "no data yet"]} />
        ) : ratio > 1 ? (
          <span className="text-destructive">Over budget by <Money value={value! - budget} /></span>
        ) : (
          <span className={cn(ratio >= NEAR_BUDGET && "text-warning-text")}>
            <Pct value={ratio} /> of <Money value={budget} /> budget
          </span>
        )
      ) : count > 0 ? (
        `${count} ${count === 1 ? "entry" : "entries"}`
      ) : null;
      return editRow(
        c,
        kind,
        true,
        <ItemContent>
          <ItemTitle>
            <span className="truncate">{c.name}</span>
            {c.archived && <Badge variant="outline">Archived</Badge>}
          </ItemTitle>
          {meta != null && <ItemDescription clamp={1}>{meta}</ItemDescription>}
          {/* The bar gives the proportion away, so it hides with the amounts. */}
          {ratio != null && (
            <span className="mt-1 block group-data-[private=true]/shell:blur-sm">
              <Progress thin aria-hidden value={Math.min(ratio, 1) * 100} variant={ratio > 1 ? "destructive" : ratio >= NEAR_BUDGET ? "warning" : "default"} />
            </span>
          )}
        </ItemContent>,
        <RowFigure>{value == null ? <span aria-label="No recorded data" className="font-sans font-normal text-muted-foreground">—</span> : <Money value={value} />}</RowFigure>
      );
    };
    return (
      <div className="flex flex-col gap-1">
        {shown.length > 0 && <ItemGroup>{shown.map(row)}</ItemGroup>}
        {folded.length > 0 && (
          <Fold label={`${shown.length === 0 ? `${folded.length} categories` : `${folded.length} more`} · nothing recorded in ${monthName}`}>
            <ItemGroup>{folded.map(row)}</ItemGroup>
          </Fold>
        )}
      </div>
    );
  };


  const ruleCategory = (id: number) => categories.find((c) => c.id === id);

  return (
    <>
      <PageHeader title="Categories" />

      <div className="grid grid-cols-1 gap-6 max-lg:gap-4 lg:grid-cols-2">
        {/* Phones: the month the amounts cover sits right under each title (the card header every page uses). */}
        <SectionCard
          id="spending-categories"
          title={
            <>
              <span className="lg:hidden">Spending</span>
              <span className="max-lg:hidden">Spending categories</span>
            </>
          }
          description={recordedNote}
          action={<NewCategoryButton kind="expense" />}
        >
          <div className="lg:hidden">{phoneCategoryList("expense")}</div>
          <div className="max-lg:hidden">{categoryList("expense")}</div>
        </SectionCard>
        <SectionCard
          id="income-categories"
          title={
            <>
              <span className="lg:hidden">Income</span>
              <span className="max-lg:hidden">Income categories</span>
            </>
          }
          action={<NewCategoryButton kind="income" />}
        >
          <div className="lg:hidden">{phoneCategoryList("income")}</div>
          <div className="max-lg:hidden">{categoryList("income")}</div>
        </SectionCard>
      </div>

      <div className="mt-6 max-lg:mt-4">
        <SectionCard
          id="category-rules"
          title="Category rules"
          description="A payee that always goes to one category"
          action={<AddRuleButton categories={categories} />}
        >
          <p className="mb-4 text-sm text-muted-foreground max-lg:hidden">
            AI files imported entries. Add a rule only to pin a merchant to one category.
          </p>
          {!rules.length ? (
            <p className="text-sm text-muted-foreground">No rules. AI categorizes all imported activity.</p>
          ) : (
            <>
              <ItemGroup className="max-lg:hidden">
                {rules.map((r) => (
                  <EditableRow
                    key={r.id}
                    name={`rule “${r.contains}”`}
                    editTitle="Edit category rule"
                    editDescription="Income and spending that match go straight to this category, every time. The most specific text wins."
                    editForm={<RuleForm categories={categories} rule={{ id: r.id, contains: r.contains, provider: r.provider, kind: r.kind, categoryId: r.categoryId }} />}
                    onDelete={deleteRule.bind(null, r.id)}
                    deleteWarning="Entries it already filed keep their category. New imports go to AI instead."
                    extra={<RuleToggle id={r.id} enabled={r.enabled} name={r.contains} />}
                  >
                    <ItemContent>
                      <ItemTitle>
                        “{r.contains}” → {ruleCategory(r.categoryId)?.name ?? "Unavailable category"}
                        {!r.enabled && <Badge variant="outline">Paused</Badge>}
                      </ItemTitle>
                      <ItemDescription>
                        {r.provider ? PROVIDER_META[r.provider].name : "Any account"} · {entryKindLabel(r.kind)}
                        {/* Rules saved today always post; a few old ones only suggested. Editing one brings it in line. */}
                        {!r.autoPost && " · Only suggests: edit it to post automatically"}
                      </ItemDescription>
                    </ItemContent>
                  </EditableRow>
                ))}
              </ItemGroup>
              {/* Phones: the matched text, then where it goes; a paused rule says so in words, no button on every row. */}
              <ItemGroup className="lg:hidden">
                {rules.map((r) => {
                  const category = ruleCategory(r.categoryId);
                  return (
                    <EditableRow
                      key={r.id}
                      size="row"
                      name={`rule “${r.contains}”`}
                      editTitle="Edit category rule"
                      editDescription="Income and spending that match go straight to this category, every time. The most specific text wins."
                      editForm={<RuleForm categories={categories} rule={{ id: r.id, contains: r.contains, provider: r.provider, kind: r.kind, categoryId: r.categoryId }} />}
                      onDelete={deleteRule.bind(null, r.id)}
                      deleteWarning="Entries it already filed keep their category. New imports go to AI instead."
                      // On phones the row opens the rule; pausing it is in that sheet's "…", beside Delete.
                      actions={[
                        r.enabled
                          ? { label: "Pause rule", icon: <Pause />, run: setRuleEnabled.bind(null, r.id, false) }
                          : { label: "Resume rule", icon: <Play />, run: setRuleEnabled.bind(null, r.id, true) },
                      ]}
                      media={
                        <ItemMedia>
                          <Swatch color={category ? (shade.get(category.id) ?? category.color) : "var(--muted-foreground)"} />
                        </ItemMedia>
                      }
                    >
                      <ItemContent>
                        <ItemTitle>
                          <span className="truncate">“{r.contains}”</span>
                          {!r.enabled && <Badge variant="outline">Paused</Badge>}
                        </ItemTitle>
                        {/* Where it files to; the account only when the rule is for one (any account is the default), and the
                            direction never (the category says it). */}
                        <ItemDescription>
                          <MetaList items={[`→ ${category?.name ?? "Unavailable category"}`, r.provider ? `${PROVIDER_META[r.provider].name} only` : null, r.autoPost ? null : "Only suggests"]} />
                        </ItemDescription>
                      </ItemContent>
                    </EditableRow>
                  );
                })}
              </ItemGroup>
            </>
          )}
        </SectionCard>
      </div>
    </>
  );
}
