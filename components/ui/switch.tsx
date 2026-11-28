"use client"

import * as React from "react"
import { cn } from "cn"
import { Switch as SwitchPrimitive } from "radix-ui"

const TRACK =
  "inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-border bg-muted p-0.5 transition-colors data-[state=checked]:bg-primary"
const THUMB =
  "pointer-events-none block size-5 rounded-full border-2 border-border bg-background transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0"

/**
 * An on/off setting (role="switch"). On is lime with the thumb at the right, so the state never rests
 * on colour alone. Label it with a <label htmlFor> around or beside it; a 48px row is the touch target.
 */
function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
        TRACK,
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb data-slot="switch-thumb" className={THUMB} />
    </SwitchPrimitive.Root>
  )
}

/**
 * The switch's look without its behaviour, for a row that is itself the control (a menu's
 * role="menuitemcheckbox" row, which carries aria-checked): decorative, hidden from assistive tech.
 */
function SwitchIndicator({ checked, className }: { checked: boolean; className?: string }) {
  const state = checked ? "checked" : "unchecked"
  return (
    <span aria-hidden data-slot="switch-indicator" data-state={state} className={cn(TRACK, className)}>
      <span data-state={state} className={THUMB} />
    </span>
  )
}

export { Switch, SwitchIndicator }
