"use client"

import * as React from "react"
import { cn } from "cn"
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui"

/**
 * A scrolling region with the house scrollbar: a slim pill (on hover or scroll by default, `type="auto"` to show whenever there's more),
 * instead of the browser's own track. Give it a height (or let a flex/grid parent bound it).
 * Radix wraps the content in `display: table`, which would stop `truncate`/`line-clamp` from
 * working inside, so the content wrapper is switched back to a block.
 * `flowBelowLg`: a region that only needs to scroll in a wide layout (the Overview's one-screen panels) lets its
 * content flow with the page below lg, so it never traps what sticks inside it (a list's day headers stay under the
 * app bar as the page scrolls, not inside a box that never scrolls).
 */
function ScrollArea({
  className,
  children,
  flowBelowLg = false,
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.Root> & { flowBelowLg?: boolean }) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      className={cn("relative", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-area-viewport"
        className={cn(
          "isolate size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 [&>div]:block!",
          // Radix sets the viewport's overflow inline; below lg it gives way, so the page is the scroller.
          flowBelowLg && "max-lg:overflow-visible!"
        )}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>) {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      className={cn(
        "flex touch-none p-0.5 transition-colors select-none",
        orientation === "vertical" && "h-full w-2.5",
        orientation === "horizontal" && "h-2.5 flex-col",
        className
      )}
      {...props}
    >
      <ScrollAreaPrimitive.ScrollAreaThumb
        data-slot="scroll-area-thumb"
        className="relative flex-1 rounded-full bg-muted-foreground/60 transition-colors hover:bg-foreground"
      />
    </ScrollAreaPrimitive.ScrollAreaScrollbar>
  )
}

export { ScrollArea, ScrollBar }
