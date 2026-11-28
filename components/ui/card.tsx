import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/*
 * Phones (below sm, where a card's sides are 16px too) get one spacing scale (decision 2 of .mobile-ux/R4-SPEC.md):
 * every card has the same 16px inset on all four sides and 16px between its header and its content, whatever its
 * size, so cards read alike from page to page (pages stack them 16px apart). A card that sets its own padding or
 * gap (`py-0` round a table, `gap-0` round a list) keeps it at every width: the size's spacing is a variable that
 * the caller's class replaces outright. And one outline: every ordinary card (`default`, `quiet`, `highlight`) is the same flat 2px ink outline there, in
 * dark mode the ink at 75% (`--border` below lg, globals.css: the app bar's and bottom bar's rules, buttons and chips
 * share it), the brand's outline without a page of cards turning into glowing lines. Only the page's one hero
 * (`primary`) keeps the hard offset shadow and the lime (the same lime as the Add button; a step dimmer and flat in dark
 * mode), so a phone screen has one lime surface at most; its labels are full ink on the lime there (12px capitals need
 * it). From lg `quiet` stays the dashboard's faint panel outline and `highlight` a lime tile in a row of stats.
 */
const cardVariants = cva(
  "group/card flex flex-col gap-(--card-gap) rounded-lg border-2 border-border py-(--card-py) shadow-md max-sm:[--card-gap:--spacing(4)] max-sm:[--card-py:--spacing(4)]",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground max-lg:shadow-none",
        /** Dense dashboard panels: a faint outline and no offset shadow from lg; an ordinary card on phones. */
        quiet: "border-border/25 bg-card text-card-foreground shadow-none max-lg:border-border",
        /** The page's hero (the Overview's net worth): lime with the hard shadow at every size (flat in dark mode on phones). */
        primary:
          "bg-primary text-primary-foreground *:data-[slot=card-header]:*:data-[slot=card-description]:text-primary-foreground/70 max-lg:*:data-[slot=card-header]:*:data-[slot=card-description]:text-primary-foreground",
        /** A lime tile in a desktop row of stats; below lg a plain card, since a phone screen gets one hero at most. */
        highlight:
          "bg-card text-card-foreground max-lg:shadow-none lg:bg-primary lg:text-primary-foreground lg:*:data-[slot=card-header]:*:data-[slot=card-description]:text-primary-foreground/70",
      },
      /** `sm`: dense panels (the dashboard). Header, content and footer follow with px-4. Phones: one inset for both sizes. */
      size: {
        default: "[--card-gap:--spacing(6)] [--card-py:--spacing(6)]",
        sm: "[--card-gap:--spacing(3)] [--card-py:--spacing(4)]",
      },
      /**
       * Below lg no card at all: no outline, fill, shadow or inset, so its header and content sit on the page at the
       * page's own 16px edge (a long list that is the page's main content, such as search results; decision 8 of
       * .mobile-ux/R4-SPEC.md). From lg the card is unchanged.
       */
      flat: {
        true: "max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:py-0 max-lg:shadow-none",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      flat: false,
    },
  }
)

function Card({
  className,
  variant = "default",
  size = "default",
  flat = false,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return (
    <div
      data-slot="card"
      data-variant={variant}
      data-size={size}
      data-flat={flat || undefined}
      className={cn(cardVariants({ variant, size, flat }), className)}
      {...props}
    />
  )
}

/*
 * Title, then the description directly under it, then the content. On phones a tall action (a 44px button)
 * no longer pushes the description away from its title: the action's extra height goes to the second row, and
 * the description sits 4px under the title (the label over a figure too), on every card.
 */
function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6 group-data-[size=sm]/card:px-4 max-sm:px-4 max-lg:group-data-flat/card:px-0 has-data-[slot=card-action]:grid-cols-[1fr_auto] max-sm:gap-y-1 max-lg:has-data-[slot=card-action]:grid-rows-[auto_1fr] [.border-b]:pb-6 max-sm:[.border-b]:pb-4",
        className
      )}
      {...props}
    />
  )
}

/** A card or section title: the display face in capitals (16px unless the card sets a size). */
function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn("font-display leading-none tracking-tight uppercase", className)}
      {...props}
    />
  )
}

/*
 * `default`: a muted line under the title. `eyebrow`: the label above a figure (mono capitals from lg; on
 * phones Work Sans 12px medium capitals, never bold mono). `meta`: what qualifies a figure (as-of dates,
 * percentages, secondary currency): mono 12px from lg, Work Sans 13px sentence case on phones.
 */
const cardDescriptionVariants = cva("text-muted-foreground", {
  variants: {
    variant: {
      default: "text-sm",
      eyebrow: "font-mono text-xs tracking-wider uppercase max-lg:type-eyebrow",
      meta: "font-mono text-xs max-lg:type-meta",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

function CardDescription({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardDescriptionVariants>) {
  return (
    <div
      data-slot="card-description"
      data-variant={variant}
      className={cn(cardDescriptionVariants({ variant }), className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-6 group-data-[size=sm]/card:px-4 max-sm:px-4 max-lg:group-data-flat/card:px-0", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center px-6 group-data-[size=sm]/card:px-4 max-sm:px-4 max-lg:group-data-flat/card:px-0 [.border-t]:pt-6 max-sm:[.border-t]:pt-4", className)}
      {...props}
    />
  )
}

export {
  Card,
  cardVariants,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  cardDescriptionVariants,
  CardContent,
}
