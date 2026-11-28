"use client"

import * as React from "react"

import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"

const PHONE = "(max-width: 639px)"

/**
 * The small print behind a trigger (an ⓘ or a "How this works" text button): a popover from sm, and on phones
 * a bottom sheet, where a paragraph reads at full width in thumb reach instead of hanging off a small icon.
 * The trigger is one element at every width, so focus goes back to it when either closes; Back closes the
 * sheet like every other sheet. Amounts inside stay private with Hide amounts (`Masked` reads context, which
 * reaches portals).
 */
function InfoPopover({
  trigger,
  title,
  align = "start",
  children,
}: {
  /** The button that opens it (rendered as the trigger, so give it its accessible name). */
  trigger: React.ReactElement
  title: React.ReactNode
  align?: "start" | "center" | "end"
  children: React.ReactNode
}) {
  const [sheet, setSheet] = React.useState(false)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  return (
    <>
      <Popover>
        <PopoverTrigger
          asChild
          ref={triggerRef}
          onClick={(event) => {
            // Phones open the sheet instead; preventing the default stops the popover from toggling.
            if (!window.matchMedia(PHONE).matches) return
            event.preventDefault()
            setSheet(true)
          }}
        >
          {trigger}
        </PopoverTrigger>
        <PopoverContent align={align} className="w-80">
          <PopoverHeader>
            <PopoverTitle>{title}</PopoverTitle>
          </PopoverHeader>
          <div className="mt-3 flex flex-col gap-2 text-sm">{children}</div>
        </PopoverContent>
      </Popover>
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent
          side="auto"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            triggerRef.current?.focus({ preventScroll: true })
          }}
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
          </SheetHeader>
          <SheetBody>
            <div data-slot="info-popover-body" className="flex flex-col gap-3 text-base leading-relaxed">
              {children}
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  )
}

export { InfoPopover }
