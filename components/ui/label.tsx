"use client"

import * as React from "react"
import { cn } from "cn"
import { Label as LabelPrimitive } from "radix-ui"

/**
 * Field label: mono capitals from lg; below lg plain words in body type (14px semibold, sentence case),
 * which read faster on a phone than letter-spaced 12px capitals.
 */
function Label({
  className,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        "flex items-center gap-2 font-mono text-xs leading-none font-bold tracking-wider uppercase select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        "max-lg:font-sans max-lg:text-sm max-lg:leading-snug max-lg:font-semibold max-lg:tracking-normal max-lg:normal-case",
        className
      )}
      {...props}
    />
  )
}

export { Label }
