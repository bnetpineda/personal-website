"use client"

import * as React from "react"
import { cn } from "cn"
import { CircleIcon } from "lucide-react"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

/** `list`: rows (RadioGroupRow) divided by hairlines, for picking one of many in a sheet. */
function RadioGroup({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root> & { variant?: "default" | "list" }) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      data-variant={variant}
      className={cn("grid gap-3", variant === "list" && "gap-0", className)}
      {...props}
    />
  )
}

function RadioGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "relative aspect-square size-4 shrink-0 rounded-full border-2 border-input text-foreground dark:text-primary pointer-coarse:size-5 pointer-coarse:after:absolute pointer-coarse:after:-inset-3 transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="relative flex items-center justify-center"
      >
        {/* The chosen dot is ink in light mode (lime on paper is 1.2:1, under the 3:1 a state needs), lime in dark mode. */}
        <CircleIcon className="absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 fill-current pointer-coarse:size-2.5" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  )
}

/**
 * One choice as a full-width row at least 48px tall: its content, then the radio at the end. The whole row
 * is the target; the chosen row is bold as well as checked.
 */
function RadioGroupRow({
  value,
  disabled,
  children,
  className,
}: {
  value: string
  disabled?: boolean
  children: React.ReactNode
  className?: string
}) {
  const id = React.useId()
  return (
    <label
      htmlFor={id}
      data-slot="radio-group-row"
      className={cn(
        "flex min-h-12 cursor-pointer items-center gap-3 border-b border-border/15 py-2 text-base select-none last:border-b-0 has-[[data-state=checked]]:font-semibold has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        className
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-3">{children}</span>
      <RadioGroupItem id={id} value={value} disabled={disabled} />
    </label>
  )
}

export { RadioGroup, RadioGroupItem, RadioGroupRow }
