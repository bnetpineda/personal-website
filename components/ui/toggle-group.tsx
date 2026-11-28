"use client"

import * as React from "react"
import { type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { CheckIcon } from "lucide-react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

import { toggleVariants } from "@/components/ui/toggle"

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    spacing?: number
  }
>({
  size: "default",
  variant: "default",
  spacing: 0,
})

/*
 * Two jobs, two looks below lg (one control per job, decision 3 of .mobile-ux/R3-SPEC.md):
 *  - `spacing={0}`: a segmented control, for switching between views of the same data (All/Spending/Income,
 *    Value/P&L, ranges, Expense/Income). Joined segments in one ink outline; the chosen one lime with ink text
 *    and a leading check, the rest muted. The segments are equal widths (the widest label's, or the row's share
 *    with `w-full`), and every segment keeps room for the check (an unchosen one has its 22px as padding, 11px a
 *    side), so moving the choice only moves the fill, never a divider (decision 5 of .mobile-ux/R5-SPEC.md).
 *    `SegmentedLinks` (filter-links.tsx) is the same control made of links.
 *  - `spacing` above 0: chips, picking one of many (categories). Pills with a thin ink outline (the same as
 *    `Button variant="chip"`); the chosen one lime with a leading check, and its colour dot stays beside the check:
 *    the dot is the category's identity (no category colour is lime, so it shows on the fill).
 * From lg both keep the desktop look (outlined, the chosen one lime, no check).
 */
function ToggleGroup({
  className,
  variant,
  size,
  spacing = 0,
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    spacing?: number
  }) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      style={{ "--gap": spacing } as React.CSSProperties}
      className={cn(
        "group/toggle-group flex w-fit items-center gap-[--spacing(var(--gap))] rounded-md data-[spacing=default]:data-[variant=outline]:shadow-sm max-lg:data-[spacing=0]:grid max-lg:data-[spacing=0]:auto-cols-fr max-lg:data-[spacing=0]:grid-flow-col",
        className
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size, spacing }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext)
  const chips = (context.spacing ?? 0) > 0

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      data-size={context.size || size}
      data-spacing={context.spacing}
      className={cn(
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        "w-auto min-w-0 shrink-0 px-3 focus:z-10 focus-visible:z-10",
        "data-[spacing=0]:rounded-none data-[spacing=0]:shadow-none data-[spacing=0]:first:rounded-l-md data-[spacing=0]:last:rounded-r-md data-[spacing=0]:data-[variant=outline]:border-l-0 data-[spacing=0]:data-[variant=outline]:first:border-l-2",
        // Phones, segmented: the unchosen segments step back (muted); the chosen one shows its check (16px and a 6px
        // gap), which an unchosen segment keeps as padding (11px a side), and every label has one weight, so each
        // segment is as wide chosen as not.
        "max-lg:data-[spacing=0]:gap-1.5 max-lg:data-[spacing=0]:px-5.75 max-lg:data-[spacing=0]:font-semibold max-lg:data-[spacing=0]:data-[state=on]:px-3 max-lg:data-[spacing=0]:data-[state=on]:font-semibold max-lg:data-[spacing=0]:data-[state=off]:bg-transparent max-lg:data-[spacing=0]:data-[state=off]:text-muted-foreground",
        // Phones, chips: pills with a thin ink outline; the chosen one lime, its check before the colour dot (kept: the
        // dot says which category it is).
        chips &&
          "max-lg:rounded-full max-lg:border-[1.5px] max-lg:border-border max-lg:bg-transparent max-lg:px-3.5 max-lg:text-foreground max-lg:data-[state=on]:bg-primary max-lg:data-[state=on]:font-semibold max-lg:data-[state=on]:text-primary-foreground",
        className
      )}
      {...props}
    >
      <CheckIcon data-slot="toggle-check" aria-hidden className="hidden size-4 max-lg:in-data-[state=on]:block" />
      {children}
    </ToggleGroupPrimitive.Item>
  )
}

export { ToggleGroup, ToggleGroupItem }
