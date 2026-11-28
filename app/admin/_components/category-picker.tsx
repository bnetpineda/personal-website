"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RadioGroup, RadioGroupRow } from "@/components/ui/radio-group";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Swatch } from "@/components/ui/swatch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getAddEntrySuggestions, setCashFlowCategory } from "../_actions/cash-flows";
import type { FormCategory } from "./cash-flow-form";
import { topCategories } from "./category-rank";
import { distinctCategoryColors } from "./overview-format";
import { notify } from "./form";

/**
 * A row's category, changeable in place: pick another one and the entry moves (the toast offers Undo).
 * From sm only: on phones the row opens its sheet, where the category is a field.
 */
export function CategoryPicker({
  entryId,
  description,
  current,
  options,
}: {
  entryId: string;
  description: string;
  current: { id: number; name: string; color: string };
  /** Categories of the entry's kind (archived ones are left out). */
  options: FormCategory[];
}) {
  const [pending, startTransition] = useTransition();
  const choose = (value: string) => {
    const categoryId = Number(value);
    if (categoryId === current.id) return;
    startTransition(async () => {
      try {
        const result = await setCashFlowCategory(entryId, categoryId);
        const previous = result.previous;
        notify(result, result.ok && previous != null && previous !== categoryId ? () => setCashFlowCategory(entryId, previous, { undo: true }) : undefined);
      } catch {
        notify({ ok: false, message: "Couldn't change the category. Try again." });
      }
    });
  };

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="subtle" size="xs" touch disabled={pending} aria-label={`Category for ${description}: ${current.name}. Change`} className="hidden justify-between sm:inline-flex sm:w-40">
          <span className="truncate">{current.name}</span>
          {pending ? <Spinner /> : <ChevronDown />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={String(current.id)} onValueChange={choose}>
          {options
            .filter((c) => !c.archived || c.id === current.id)
            .map((c) => (
              <DropdownMenuRadioItem key={c.id} value={String(c.id)}>
                <Swatch color={c.color} size="sm" />
                {c.name}
              </DropdownMenuRadioItem>
            ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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

type Usage = readonly { categoryId: number | null }[];

/*
 * How often each category was used, loaded once per page and shared by every category field (the Add sheet, an
 * entry's sheet, filing a bank line), so they all offer the same quick picks in the same order. From past entries
 * (the Add sheet's suggestions), every kind at once.
 */
let usage: Usage | null = null;
let loading = false;
const listeners = new Set<() => void>();
function setUsage(next: Usage) {
  usage = next;
  for (const listener of listeners) listener();
}
function loadUsage() {
  if (usage || loading) return;
  loading = true;
  getAddEntrySuggestions()
    .then((rows) => setUsage(rows.filter((row) => !row.rule)))
    // Without it the owner's order stands in, rather than no quick picks.
    .catch(() => setUsage([]))
    .finally(() => (loading = false));
}

/** Past entries' categories, once loaded (null until then). `load`: start loading if nothing has yet. */
export function useCategoryUsage(load = true): Usage | null {
  const shared = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => usage,
    () => null
  );
  useEffect(() => {
    if (load) loadUsage();
  }, [load]);
  return shared;
}

/**
 * A form's category field. From sm every category is a chip; on phones the most used ones sit in an
 * equal-width grid, with "All categories" opening the full list in a sheet of its own. The quick picks are the same
 * set, in the same order, in every sheet (top by use, then the owner's order); an entry's own category is added
 * after them when it isn't one of them.
 */
export function CategoryChoice({
  labelledBy,
  options,
  value,
  onValueChange,
  invalid,
}: {
  /** Id of the field's label. */
  labelledBy: string;
  options: FormCategory[];
  value: string;
  onValueChange: (value: string) => void;
  invalid?: boolean;
}) {
  const phone = usePhone();
  const [listOpen, setListOpen] = useState(false);
  const shared = useCategoryUsage(phone);
  const top = useMemo(() => topCategories(options, shared ?? [], value), [options, shared, value]);
  // The Overview's shades for categories that share a palette colour, so a category looks the same everywhere.
  const shade = useMemo(() => distinctCategoryColors(options.map((c) => ({ id: c.id, kind: "one", color: c.color }))), [options]);
  const pick = (next: string) => {
    if (next) onValueChange(next);
  };

  if (!phone) {
    return (
      <ToggleGroup type="single" variant="outline" size="sm" spacing={2} value={value} onValueChange={pick} aria-labelledby={labelledBy} aria-invalid={invalid} className="flex-wrap">
        {options.map((c) => (
          <ToggleGroupItem key={c.id} value={String(c.id)}>
            <Swatch color={shade.get(c.id) ?? c.color} />
            {c.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  }

  // Until the ranking is in, the grid's shape without its chips, so they don't appear and then move.
  if (!shared && top.length < options.length) {
    return (
      <div role="status" aria-label="Loading categories" className="grid w-full grid-cols-2 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-11" />
        ))}
      </div>
    );
  }

  return (
    <ToggleGroup type="single" variant="outline" size="sm" spacing={2} value={value} onValueChange={pick} aria-labelledby={labelledBy} aria-invalid={invalid} className="grid w-full grid-cols-2">
      {top.map((c) => (
        <ToggleGroupItem key={c.id} value={String(c.id)} className="w-full justify-start">
          <Swatch color={shade.get(c.id) ?? c.color} />
          <span className="min-w-0 truncate">{c.name}</span>
        </ToggleGroupItem>
      ))}
      {top.length < options.length && (
        <Sheet open={listOpen} onOpenChange={setListOpen}>
          <SheetTrigger asChild>
            {/* A row of its own when the chips fill their rows, so the grid never ends on a lone cell. */}
            {top.length % 2 === 0 ? (
              <Button type="button" variant="chip" size="sm" className="col-span-2 w-full justify-between">
                All categories <ChevronRight />
              </Button>
            ) : (
              <Button type="button" variant="chip" size="sm" className="w-full justify-between">
                All categories <ChevronRight />
              </Button>
            )}
          </SheetTrigger>
          <SheetContent side="auto" aria-describedby={undefined}>
            <SheetHeader>
              <SheetTitle>Category</SheetTitle>
            </SheetHeader>
            <SheetBody>
              <RadioGroup
                variant="list"
                value={value}
                aria-label="Category"
                onValueChange={(next) => {
                  pick(next);
                  setListOpen(false);
                }}
              >
                {options.map((c) => (
                  <RadioGroupRow key={c.id} value={String(c.id)}>
                    <Swatch color={shade.get(c.id) ?? c.color} />
                    {c.name}
                  </RadioGroupRow>
                ))}
              </RadioGroup>
            </SheetBody>
          </SheetContent>
        </Sheet>
      )}
    </ToggleGroup>
  );
}
