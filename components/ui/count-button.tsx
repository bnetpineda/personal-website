import * as React from "react"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

/**
 * An app-bar icon button carrying a count (Needs you's bell).
 *
 * From lg: a small button with its label and the count beside it, outlined (red when `urgent`, quiet when the
 * count is 0), as on the desktop header. Below lg: the bar's 44px borderless round icon, like the icons next
 * to it, with the count as a small ink pill in the top-right corner, outside the glyph. The same on every
 * page; urgency is shown inside the sheet, not by the bell.
 */
function CountButton({
  count,
  urgent = false,
  label,
  children,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size"> & {
  count: number
  urgent?: boolean
  /** Shown beside the icon from lg. */
  label: string
}) {
  return (
    <Button
      data-slot="count-button"
      variant={count ? (urgent ? "destructive" : "outline") : "ghost"}
      size="bar"
      className={cn(
        "relative",
        "max-lg:border-transparent max-lg:bg-transparent max-lg:text-foreground max-lg:shadow-none max-lg:active:translate-0 max-lg:active:bg-muted",
        className
      )}
      {...props}
    >
      {children}
      <span className="hidden lg:inline">{label}</span>
      {count > 0 && (
        <>
          <Badge variant={urgent ? "destructive" : "default"} className="max-lg:hidden">
            {count}
          </Badge>
          <span
            aria-hidden
            data-slot="count-button-count"
            className="pointer-events-none absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 font-sans text-xs leading-none font-bold text-background tabular-nums ring-2 ring-background lg:hidden"
          >
            {count > 99 ? "99+" : count}
          </span>
        </>
      )}
    </Button>
  )
}

export { CountButton }
