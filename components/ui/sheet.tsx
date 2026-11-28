"use client"

import * as React from "react"
import { cn } from "cn"
import { XIcon } from "lucide-react"
import { Dialog as SheetPrimitive } from "radix-ui"

import { ScrollArea } from "@/components/ui/scroll-area"
import { OverlayRootContext, useOverlayEscape, useOverlayRoot } from "@/components/ui/overlay-history"

/** Android's Back (and the browser's) closes an open sheet first, like Escape; see overlay-history. */
function Sheet({
  open: openProp,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const { open, setOpen, context } = useOverlayRoot({ open: openProp, defaultOpen, onOpenChange })
  return (
    <OverlayRootContext.Provider value={context}>
      <SheetPrimitive.Root data-slot="sheet" open={open} onOpenChange={setOpen} {...props} />
    </OverlayRootContext.Provider>
  )
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none",
        className
      )}
      {...props}
    />
  )
}

/**
 * How far the on-screen keyboard reaches into the layout viewport (0 without one), so a bottom sheet can sit
 * above it with its Save bar in view. Chrome on Android and Safari only shrink the visual viewport.
 */
function useKeyboardInset(enabled: boolean) {
  const [inset, setInset] = React.useState({ bottom: 0, height: 0 })
  React.useEffect(() => {
    const viewport = window.visualViewport
    if (!enabled || !viewport) return
    const update = () => {
      // Pinch zoom also shrinks the visual viewport; that isn't a keyboard.
      const bottom = Math.abs(viewport.scale - 1) < 0.01 ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)) : 0
      const next = bottom > 80 ? { bottom, height: Math.round(viewport.height) } : { bottom: 0, height: 0 }
      setInset((current) => (current.bottom === next.bottom && current.height === next.height ? current : next))
    }
    update()
    viewport.addEventListener("resize", update)
    viewport.addEventListener("scroll", update)
    return () => {
      viewport.removeEventListener("resize", update)
      viewport.removeEventListener("scroll", update)
    }
  }, [enabled])
  return inset
}

const PHONE = "(max-width: 639px)"

/** Hands a node to a ref of either kind; returns a callback ref's cleanup, if it has one. */
function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") return ref(node)
  if (ref) (ref as React.RefObject<T | null>).current = node
}

/**
 * Phones: a bottom sheet follows a downward drag on its handle or header and closes past a threshold (or a
 * quick flick), the way Back does: a changed form asks first and the sheet springs back.
 */
function useDragToClose(enabled: boolean, dismiss: (() => boolean) | undefined, ref: React.Ref<HTMLDivElement> | undefined) {
  const contentRef = React.useRef<HTMLDivElement | null>(null)
  const drag = React.useRef<{ id: number; y: number; at: number; dy: number; moving: boolean } | null>(null)
  // The sheet's own ref and the caller's, together (a callback ref may return its cleanup).
  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      contentRef.current = node
      const cleanup = assignRef(ref, node)
      if (typeof cleanup === "function")
        return () => {
          contentRef.current = null
          cleanup()
        }
    },
    [ref]
  )

  const settle = (node: HTMLDivElement) => {
    node.style.transition = "transform 200ms ease-out"
    node.style.transform = ""
    node.addEventListener("transitionend", () => (node.style.transition = ""), { once: true })
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled || !dismiss || (event.pointerType === "mouse" && event.button !== 0) || !window.matchMedia(PHONE).matches) return
    const target = event.target as Element
    if (!target.closest('[data-slot="sheet-handle"], [data-slot="sheet-header"]') || target.closest("button, a, input, select, textarea, [role=button]")) return
    drag.current = { id: event.pointerId, y: event.clientY, at: event.timeStamp, dy: 0, moving: false }
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    const node = contentRef.current
    if (!current || current.id !== event.pointerId || !node) return
    current.dy = Math.max(0, event.clientY - current.y)
    if (!current.moving) {
      if (current.dy < 8) return
      current.moving = true
      node.setPointerCapture(event.pointerId)
      node.style.transition = "none"
    }
    node.style.transform = `translateY(${current.dy}px)`
  }
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    const node = contentRef.current
    if (!current || current.id !== event.pointerId) return
    drag.current = null
    if (!current.moving || !node) return
    const speed = current.dy / Math.max(1, event.timeStamp - current.at)
    const far = current.dy > Math.min(160, node.offsetHeight * 0.3) || speed > 0.6
    // Closing keeps the sheet where the finger left it: the exit slide carries on from there.
    if (!(far && event.type === "pointerup" && dismiss?.())) settle(node)
  }
  return { setRef, handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd } }
}

const sideClasses = {
  right:
    "inset-y-0 right-0 h-full w-full border-l-2 border-border data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-md",
  left:
    "inset-y-0 left-0 h-full w-full border-r-2 border-border data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-md",
  top:
    "inset-x-0 top-0 h-auto border-b-2 border-border data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
  bottom:
    "inset-x-0 bottom-0 h-auto border-t-2 border-border data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
  /**
   * Phones: a bottom sheet (rounded top, handle, at most 92% of the screen, body scrolling under a pinned
   * header and Save bar). From sm: the right-hand side sheet, exactly as `right`.
   */
  auto: cn(
    "max-sm:inset-x-0 max-sm:bottom-[var(--sheet-keyboard,0px)] max-sm:max-h-[var(--sheet-max,92svh)] max-sm:gap-0 max-sm:rounded-t-xl max-sm:border-2 max-sm:border-b-0 max-sm:border-border",
    "max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=closed]:duration-200 max-sm:data-[state=open]:duration-300",
    "sm:inset-y-0 sm:right-0 sm:h-full sm:w-full sm:max-w-md sm:border-l-2 sm:border-border sm:data-[state=closed]:slide-out-to-right sm:data-[state=open]:slide-in-from-right"
  ),
} as const

function SheetContent({
  ref,
  className,
  children,
  side = "right",
  showCloseButton = true,
  onEscapeKeyDown,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  style,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  /** `auto`: a bottom sheet on phones, the right-hand sheet from sm (admin forms and panels). */
  side?: "top" | "right" | "bottom" | "left" | "auto"
  showCloseButton?: boolean
}) {
  const dismiss = useOverlayEscape(onEscapeKeyDown)
  const auto = side === "auto"
  const keyboard = useKeyboardInset(auto)
  const { setRef, handlers } = useDragToClose(auto, dismiss, ref)
  const keyboardStyle = keyboard.bottom
    ? ({ "--sheet-keyboard": `${keyboard.bottom}px`, "--sheet-max": `${Math.max(240, keyboard.height - 8)}px` } as React.CSSProperties)
    : undefined
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        ref={setRef}
        data-slot="sheet-content"
        data-side={side}
        onEscapeKeyDown={onEscapeKeyDown}
        onPointerDown={(event) => {
          onPointerDown?.(event)
          handlers.onPointerDown(event)
        }}
        onPointerMove={(event) => {
          onPointerMove?.(event)
          handlers.onPointerMove(event)
        }}
        onPointerUp={(event) => {
          onPointerUp?.(event)
          handlers.onPointerUp(event)
        }}
        onPointerCancel={(event) => {
          onPointerCancel?.(event)
          handlers.onPointerCancel(event)
        }}
        style={keyboardStyle || style ? { ...keyboardStyle, ...style } : undefined}
        className={cn(
          "group/sheet fixed z-50 flex flex-col gap-4 bg-background font-normal text-foreground transition ease-in-out data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:animate-in data-[state=open]:duration-500 motion-reduce:animate-none",
          // Phones: the handle and header drag the sheet down, so the browser mustn't pan or refresh there.
          auto && "max-sm:[&>[data-slot=sheet-handle]]:touch-none max-sm:[&>[data-slot=sheet-header]]:touch-none",
          sideClasses[side],
          className
        )}
        {...props}
      >
        {auto && (
          // The grab handle: drag it (or the title) down, tap outside, press Back or ✕ to close.
          <div aria-hidden data-slot="sheet-handle" className="flex shrink-0 justify-center pt-2 pb-1.5 sm:hidden">
            <span className="h-1.5 w-10 rounded-full bg-muted-foreground/35" />
          </div>
        )}
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            className={cn(
              "absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-secondary pointer-coarse:top-1 pointer-coarse:right-1 pointer-coarse:flex pointer-coarse:size-11 pointer-coarse:items-center pointer-coarse:justify-center",
              // Phones (bottom sheet): a 44px round icon button with the ink outline of the other icon buttons, on
              // the content's 16px margin and centred on the title; its ring shows for keyboard focus only (a
              // sheet opened by a tap puts focus here without one).
              "group-data-[side=auto]/sheet:max-sm:top-3 group-data-[side=auto]/sheet:max-sm:right-4 group-data-[side=auto]/sheet:max-sm:flex group-data-[side=auto]/sheet:max-sm:size-11 group-data-[side=auto]/sheet:max-sm:items-center group-data-[side=auto]/sheet:max-sm:justify-center group-data-[side=auto]/sheet:max-sm:rounded-full group-data-[side=auto]/sheet:max-sm:border-2 group-data-[side=auto]/sheet:max-sm:border-border group-data-[side=auto]/sheet:max-sm:bg-card group-data-[side=auto]/sheet:max-sm:opacity-100 group-data-[side=auto]/sheet:max-sm:active:bg-muted group-data-[side=auto]/sheet:max-sm:data-[state=open]:bg-card",
              "group-data-[side=auto]/sheet:max-sm:focus:ring-0 group-data-[side=auto]/sheet:max-sm:focus:ring-offset-0 group-data-[side=auto]/sheet:max-sm:focus-visible:ring-2 group-data-[side=auto]/sheet:max-sm:focus-visible:ring-offset-2"
            )}
          >
            <XIcon className="size-4 group-data-[side=auto]/sheet:max-sm:size-5" strokeWidth={2.5} />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn(
        "flex flex-col gap-1.5 p-4",
        // Phones: room for the close button (and a SheetCorner menu) beside the title; never squeezed by a long body.
        "group-data-[side=auto]/sheet:max-sm:shrink-0 group-data-[side=auto]/sheet:max-sm:pt-1 group-data-[side=auto]/sheet:max-sm:pr-18 group-data-[side=auto]/sheet:max-sm:pb-3 group-data-[side=auto]/sheet:max-sm:group-has-[[data-slot=sheet-corner]]/sheet:pr-31",
        className
      )}
      {...props}
    />
  )
}

/**
 * Phones only: a slot beside the close button for the sheet's own "…" menu, holding what a row's menu holds
 * on a desktop (archive, delete…), well away from the Save bar at the bottom. Hidden from sm. Same outlined
 * 44px circle as the close button, 8px to its left.
 */
function SheetCorner({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-corner"
      className={cn(
        "absolute top-3 right-17 z-10 flex sm:hidden [&>button]:size-11 [&>button]:rounded-full [&>button]:border-2 [&>button]:border-border [&>button]:bg-card [&>button]:active:bg-muted [&>button_svg]:size-5",
        className
      )}
      {...props}
    />
  )
}

/**
 * The scrolling middle of a sheet (the house scrollbar), padded to line up with the header. Put the content
 * here and its submit row in `SheetActions`, which stays in view at the bottom on phones.
 */
function SheetBody({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    // A flex column whose viewport flexes (not height: 100%), so it scrolls inside a sheet that is only as
    // tall as its content (up to 92% of the screen) as well as in a full-height side sheet.
    <ScrollArea
      data-slot="sheet-body"
      className="flex min-h-0 flex-1 flex-col [&>[data-slot=scroll-area-viewport]]:h-auto [&>[data-slot=scroll-area-viewport]]:min-h-0 [&>[data-slot=scroll-area-viewport]]:flex-1 group-data-[side=auto]/sheet:max-sm:[&>[data-slot=scroll-area-viewport]]:overscroll-contain"
    >
      <div
        className={cn(
          "px-4 pb-8",
          // Phones: a Save bar pinned to the bottom edge needs no space under it; anything else clears the home indicator.
          "group-data-[side=auto]/sheet:max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] group-data-[side=auto]/sheet:max-sm:has-[[data-slot=sheet-actions]]:pb-0",
          className
        )}
        {...props}
      >
        {children}
      </div>
    </ScrollArea>
  )
}

/**
 * A form's submit row: right-aligned from sm. On phones, in a bottom sheet, a bar pinned to the bottom of the
 * sheet while its form is on screen, its buttons 48px tall and sharing the width (one alone is full width), so
 * Save is always one tap away.
 */
function SheetActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-actions"
      className={cn(
        "flex flex-wrap items-center justify-end gap-3",
        "group-data-[side=auto]/sheet:max-sm:sticky group-data-[side=auto]/sheet:max-sm:bottom-0 group-data-[side=auto]/sheet:max-sm:z-10 group-data-[side=auto]/sheet:max-sm:-mx-4 group-data-[side=auto]/sheet:max-sm:mt-2 group-data-[side=auto]/sheet:max-sm:gap-2 group-data-[side=auto]/sheet:max-sm:border-t-2 group-data-[side=auto]/sheet:max-sm:border-border group-data-[side=auto]/sheet:max-sm:bg-background group-data-[side=auto]/sheet:max-sm:px-4 group-data-[side=auto]/sheet:max-sm:pt-3 group-data-[side=auto]/sheet:max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        "group-data-[side=auto]/sheet:max-sm:[&>[data-slot=button]]:h-12 group-data-[side=auto]/sheet:max-sm:[&>[data-slot=button]]:min-w-0 group-data-[side=auto]/sheet:max-sm:[&>[data-slot=button]]:flex-1 group-data-[side=auto]/sheet:max-sm:[&>[data-slot=button]]:text-base",
        "group-data-[side=auto]/sheet:max-sm:[&>p]:basis-full",
        className
      )}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-display text-xl leading-none text-foreground uppercase", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      // Pretty wrapping: a subtitle that wraps never leaves one word alone on its last line.
      className={cn("text-sm text-pretty text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetCorner,
  SheetBody,
  SheetActions,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
