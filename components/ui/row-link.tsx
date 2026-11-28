import * as React from "react"
import Link from "next/link"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { ChevronRight } from "lucide-react"

/*
 * A route as a row, not a tiny text link (decision 3 of .mobile-ux/R4-SPEC.md): "All accounts", "Categories and
 * rules", "Upload statements", "Bank activity", "See all 12 entries". A full-width target at least 48px tall: an
 * optional icon, the label (and an optional muted line under it), an optional value before the chevron, then the
 * chevron that says it goes somewhere. One look at every width.
 *
 *   <RowLink href="/admin/connections" divider>All accounts</RowLink>                      ends a card's list
 *   <RowLink href="/admin/connections/activity" description="How each imported line was filed">Bank activity</RowLink>
 *   <RowLink href="/admin/history" end="12">See all entries</RowLink>
 *   <RowButton onClick={…}>Details</RowButton>                                             a row that opens a sheet
 *
 * Sizes: `default` sits in a card or a list: the label lines up with the card's text (the row's hover wash bleeds
 * 8px into the card's padding, like a list row) in Work Sans semibold, 14px from lg and on phones 15px like every
 * row's title, its description and end value 13px (the meta size). `menu` is a menu's row in a sheet (More): 16px, a
 * 12px inset of its own. `divider` draws a hairline above the row, aligned with the text, to end a list.
 */
const rowLinkVariants = cva(
  "group/row-link relative flex min-h-12 items-center gap-3 rounded-md text-left text-foreground outline-none transition-colors select-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-muted disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      size: {
        default: "-mx-2 w-[calc(100%+1rem)] px-2 py-1.5 font-sans text-sm font-semibold max-lg:text-row",
        menu: "w-full px-3 py-1.5 font-sans text-base font-normal",
      },
      divider: {
        true: "before:absolute before:top-0 before:h-px before:bg-border/15",
        false: "",
      },
    },
    compoundVariants: [
      { size: "default", divider: true, class: "before:inset-x-2" },
      { size: "menu", divider: true, class: "before:inset-x-3" },
    ],
    defaultVariants: {
      size: "default",
      divider: false,
    },
  }
)

type RowParts = {
  /** A leading icon (a lucide icon): muted, 20px. */
  icon?: React.ReactNode
  /** One muted line under the label (what is there). */
  description?: React.ReactNode
  /** A short value before the chevron (a count, a state). */
  end?: React.ReactNode
  /** The chevron; a row that is a setting (a switch at the end) leaves it out. */
  chevron?: boolean
}

function RowParts({ icon, description, end, chevron = true, children }: RowParts & { children: React.ReactNode }) {
  return (
    <>
      {icon != null && (
        <span data-slot="row-link-icon" aria-hidden className="flex text-muted-foreground [&_svg:not([class*='size-'])]:size-5">
          {icon}
        </span>
      )}
      <span data-slot="row-link-label" className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="min-w-0">{children}</span>
        {description != null && <span className="text-sm font-normal text-muted-foreground max-lg:text-meta">{description}</span>}
      </span>
      {end != null && (
        <span data-slot="row-link-end" className="shrink-0 text-sm font-normal text-muted-foreground max-lg:text-meta">
          {end}
        </span>
      )}
      {chevron && <ChevronRight data-slot="row-link-chevron" aria-hidden className="size-5 text-muted-foreground" />}
    </>
  )
}

/** A route as a full-width row: a Next.js `Link` (props such as `prefetch`, `aria-current` or `role` reach it). */
function RowLink({
  className,
  size,
  divider,
  icon,
  description,
  end,
  chevron,
  children,
  ...props
}: React.ComponentProps<typeof Link> & VariantProps<typeof rowLinkVariants> & RowParts) {
  return (
    <Link data-slot="row-link" className={cn(rowLinkVariants({ size, divider }), className)} {...props}>
      <RowParts icon={icon} description={description} end={end} chevron={chevron}>
        {children}
      </RowParts>
    </Link>
  )
}

/** The same row as a button: one that opens a sheet or a dialog, or (with `chevron={false}` and an `end`) a setting. */
function RowButton({
  className,
  size,
  divider,
  icon,
  description,
  end,
  chevron,
  children,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof rowLinkVariants> & RowParts) {
  return (
    <button data-slot="row-link" type={type} className={cn(rowLinkVariants({ size, divider }), className)} {...props}>
      <RowParts icon={icon} description={description} end={end} chevron={chevron}>
        {children}
      </RowParts>
    </button>
  )
}

export { RowButton, RowLink, rowLinkVariants }
