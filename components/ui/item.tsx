import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

import { Separator } from "@/components/ui/separator"

function ItemGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="list"
      data-slot="item-group"
      className={cn("group/item-group flex flex-col", className)}
      {...props}
    />
  )
}

function ItemSeparator({
  className,
  ...props
}: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="item-separator"
      orientation="horizontal"
      className={cn("my-0", className)}
      {...props}
    />
  )
}

const itemVariants = cva(
  "group/item flex flex-wrap items-center rounded-md border border-transparent text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-accent/50",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border-2 border-border bg-card",
        muted: "bg-muted/50",
        /** Whole row is clickable: pair with a button using `after:absolute after:inset-0` (see EditableRow). */
        interactive:
          "relative cursor-pointer bg-transparent hover:bg-muted/60 has-[button:focus-visible]:border-ring [&>[data-slot=item-actions]]:relative [&>[data-slot=item-actions]]:z-10",
      },
      size: {
        default: "gap-4 p-4",
        sm: "gap-2.5 px-4 py-3",
        /** Dense lists in `Card size="sm"`: text lines up with the card title, hover bleeds into the padding. */
        xs: "-mx-2 gap-2.5 px-2 py-2",
        /** Short lists that should fit a dashboard panel without scrolling. */
        "2xs": "-mx-2 gap-2.5 px-2 py-0.5",
        /**
         * A record in a list (activity, history, recurring): at least 56px, media and amount on the title's
         * line. Compose ItemMedia (dot/icon) · ItemContent (ItemTitle clamp, ItemDescription clamp={1}) ·
         * ItemActions (the amount, flush right); the whole row opens its sheet (EditableRow).
         */
        row: "-mx-2 min-h-14 flex-nowrap items-start gap-3 px-2 py-2.5 [&>[data-slot=item-actions]]:self-start [&>[data-slot=item-media]]:mt-1",
        /**
         * `sm` from sm up; below sm a `row` (a card's list on a phone, lined up with the card's title). Actions hidden
         * on phones (EditableRow's "…") leave no gap, so amounts share the right edge with other lists.
         */
        "sm-row":
          "gap-2.5 px-4 py-3 max-sm:-mx-2 max-sm:min-h-14 max-sm:flex-nowrap max-sm:items-start max-sm:gap-3 max-sm:px-2 max-sm:py-2.5 max-sm:[&>[data-slot=item-actions]]:-ml-3 max-sm:[&>[data-slot=item-actions]]:self-start max-sm:[&>[data-slot=item-actions]>*]:ml-3 max-sm:[&>[data-slot=item-media]]:mt-1",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Item({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof itemVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "div"
  return (
    <Comp
      data-slot="item"
      data-variant={variant}
      data-size={size}
      className={cn(itemVariants({ variant, size, className }))}
      {...props}
    />
  )
}

const itemMediaVariants = cva(
  "flex shrink-0 items-center justify-center gap-2 group-has-[[data-slot=item-description]]/item:translate-y-0.5 group-has-[[data-slot=item-description]]/item:self-start [&_svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "size-8 rounded-sm border bg-muted [&_svg:not([class*='size-'])]:size-4",
        image:
          "size-10 overflow-hidden rounded-sm [&_img]:size-full [&_img]:object-cover",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function ItemMedia({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      data-slot="item-media"
      data-variant={variant}
      className={cn(itemMediaVariants({ variant, className }))}
      {...props}
    />
  )
}

function ItemContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-content"
      className={cn(
        "flex flex-1 flex-col gap-1 [&+[data-slot=item-content]]:flex-none max-lg:min-w-0",
        className
      )}
      {...props}
    />
  )
}

/*
 * Phones (decision 2 of .mobile-ux/R5-SPEC.md): a row's title is 15px (`text-row`), the size of its amount
 * (`RowAmount`, `type-amount`), and its line of context 13px (`text-meta`), so a list reads title and figure first.
 * From lg the dense desktop sizes.
 */
function ItemTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-title"
      className={cn(
        "flex w-fit items-center gap-2 text-sm leading-snug font-medium max-lg:max-w-full max-lg:min-w-0 max-lg:text-row",
        className
      )}
      {...props}
    />
  )
}

const itemDescriptionVariants = cva(
  "text-sm leading-normal font-normal text-balance text-muted-foreground max-lg:text-meta [&>a]:relative [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-foreground pointer-coarse:[&>a]:after:absolute pointer-coarse:[&>a]:after:inset-x-0 pointer-coarse:[&>a]:after:-inset-y-3",
  {
    variants: {
      /** Lines shown before the text is cut with an ellipsis (1: dense feeds; pass `title` with the full text). */
      clamp: {
        none: "",
        1: "line-clamp-1",
        2: "line-clamp-2",
      },
    },
    defaultVariants: {
      clamp: 2,
    },
  }
)

function ItemDescription({
  className,
  clamp,
  ...props
}: React.ComponentProps<"p"> & VariantProps<typeof itemDescriptionVariants>) {
  return (
    <p
      data-slot="item-description"
      className={cn(itemDescriptionVariants({ clamp }), className)}
      {...props}
    />
  )
}

function ItemActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-actions"
      className={cn("flex items-center gap-2", className)}
      {...props}
    />
  )
}

function ItemHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-header"
      className={cn(
        "flex basis-full items-center justify-between gap-2",
        className
      )}
      {...props}
    />
  )
}

function ItemFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-footer"
      className={cn(
        "flex basis-full items-center justify-between gap-2",
        className
      )}
      {...props}
    />
  )
}

export {
  Item,
  ItemMedia,
  ItemContent,
  ItemActions,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
  ItemDescription,
  ItemHeader,
  ItemFooter,
}
