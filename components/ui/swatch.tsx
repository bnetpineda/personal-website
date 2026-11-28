"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { CheckIcon } from "lucide-react"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { categoryColor, categoryColorName } from "@/lib/finance/constants"

/*
 * Data-color primitives. App code never sets colors with inline styles — pass the
 * color (a token like "var(--chart-2)" or a category's stored hex) to these components.
 * A category's stored hex is drawn in its palette colour (`categoryColor`), so every page
 * shows the same, theme-aware category colours; tokens and worked-out colours pass through.
 */

const swatchVariants = cva(
  "inline-block shrink-0 rounded-full border-2 border-border max-lg:border",
  {
    variants: {
      size: {
        sm: "size-2.5",
        default: "size-3",
        lg: "size-4",
      },
    },
    defaultVariants: {
      size: "default",
    },
  }
)

/** A color dot for a category, asset class or chart series. */
function Swatch({
  color,
  size,
  className,
  ...props
}: Omit<React.ComponentProps<"span">, "color"> &
  VariantProps<typeof swatchVariants> & { color: string }) {
  return (
    <span
      data-slot="swatch"
      aria-hidden
      className={cn(swatchVariants({ size }), className)}
      style={{ backgroundColor: categoryColor(color) }}
      {...props}
    />
  )
}

/**
 * Radio group of color dots; submits the chosen color (the stored hex) under `name` in forms,
 * showing each as it is drawn and naming it ("Rose") for screen readers.
 */
function SwatchPicker({
  colors,
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root> & { colors: readonly string[] }) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="swatch-picker"
      className={cn("flex flex-wrap gap-2", className)}
      {...props}
    >
      {colors.map((color) => (
        <RadioGroupPrimitive.Item
          key={color}
          value={color}
          aria-label={categoryColorName(color)}
          className="flex size-8 items-center justify-center rounded-full border-2 border-border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:shadow-sm"
          style={{ backgroundColor: categoryColor(color) }}
        >
          <RadioGroupPrimitive.Indicator className="flex size-5 items-center justify-center rounded-full border-2 border-border bg-background">
            <CheckIcon className="size-3" />
          </RadioGroupPrimitive.Indicator>
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}

export { Swatch, swatchVariants, SwatchPicker }
