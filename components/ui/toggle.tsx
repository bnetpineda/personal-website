"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Toggle as TogglePrimitive } from "radix-ui"

/*
 * Below lg labels are set in body type (sentence case, 14px) and an "on" toggle is bold as well as
 * lime, so the state never rests on colour alone.
 */
const toggleVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md pointer-coarse:min-h-11 pointer-coarse:min-w-11 font-mono text-xs font-bold tracking-wider whitespace-nowrap uppercase transition-[color,box-shadow] outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 " +
    "max-lg:font-sans max-lg:text-sm max-lg:font-medium max-lg:tracking-normal max-lg:normal-case max-lg:data-[state=on]:font-bold",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "border-2 border-border bg-card hover:bg-accent hover:text-accent-foreground",
      },
      size: {
        default: "h-9 min-w-9 px-2",
        sm: "h-8 min-w-8 px-1.5",
        lg: "h-10 min-w-10 px-2.5",
        /** The app bar's icon toggles: `default` from lg, a 44px round icon below. */
        bar: "h-9 min-w-9 px-2 max-lg:size-11 max-lg:rounded-full max-lg:px-0 max-lg:[&_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
