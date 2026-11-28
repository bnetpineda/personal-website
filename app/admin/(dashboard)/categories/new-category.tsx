"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CashFlowKind } from "@/lib/finance/constants";
import { CategoryForm } from "../../_components/category-form";
import { FormSheet } from "../../_components/form";

/**
 * A list's "new category" button: an outline button (a secondary action) named for what it adds, "New category" on
 * phones, "Add" from lg (as before); screen readers hear which list it adds to. Made here on the client: a trigger made
 * on the server and handed to a sheet can still be streaming in when the sheet renders, and the view then fails.
 */
export function NewCategoryButton({ kind }: { kind: CashFlowKind }) {
  const list = kind === "expense" ? "spending" : "income";
  return (
    <FormSheet
      title={kind === "expense" ? "New expense category" : "New income category"}
      trigger={
        <Button variant="outline" size="sm">
          <Plus />
          <span className="max-lg:hidden">
            Add<span className="sr-only"> {list} category</span>
          </span>
          <span className="lg:hidden">
            New category<span className="sr-only"> for {list}</span>
          </span>
        </Button>
      }
    >
      <CategoryForm kind={kind} />
    </FormSheet>
  );
}
