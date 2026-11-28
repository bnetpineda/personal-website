import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/*
 * How completely a period is recorded, as a 12px Harvey ball (decision 6 of .mobile-ux/R5-SPEC.md): `full` a filled
 * disc, `partial` a half-filled one, `none` an empty ring. Three shapes rather than one dot in two fills, so they tell
 * apart at arm's length and without colour. Drawn in the text's colour (on a chosen lime cell, ink). Decorative: say the
 * state in words nearby (a key that shows all three, and `aria-description` on the control it marks).
 */
const coverageMarkVariants = cva(
  "inline-block size-3 shrink-0 rounded-full border-[1.5px] border-current",
  {
    variants: {
      coverage: {
        full: "bg-current",
        partial: "bg-[linear-gradient(90deg,currentColor_50%,transparent_50%)]",
        none: "bg-transparent",
      },
    },
    defaultVariants: {
      coverage: "full",
    },
  }
)

/** Words for each mark, for a key and for `aria-description`. */
const COVERAGE_LABEL = {
  full: "Recorded in full",
  partial: "Partly recorded",
  none: "No data",
} as const

function CoverageMark({
  coverage = "full",
  className,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof coverageMarkVariants>) {
  return (
    <span
      data-slot="coverage-mark"
      data-coverage={coverage}
      aria-hidden
      className={cn(coverageMarkVariants({ coverage }), className)}
      {...props}
    />
  )
}

/** The three marks with their words, in one line that wraps between entries (never inside one). */
function CoverageKey({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span data-slot="coverage-key" className={cn("inline-flex flex-wrap items-center gap-x-4 gap-y-1", className)} {...props}>
      {(["full", "partial", "none"] as const).map((coverage) => (
        <span key={coverage} className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <CoverageMark coverage={coverage} />
          {COVERAGE_LABEL[coverage]}
        </span>
      ))}
    </span>
  )
}

export { COVERAGE_LABEL, CoverageKey, CoverageMark, coverageMarkVariants }
