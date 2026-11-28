import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/*
 * Below lg a badge is a small borderless fill in body type (12px, sentence case), so a status reads
 * as a label and not as a button; from lg it keeps the outlined mono pill. A badge that is a link
 * or a button (e.g. a popover trigger) gets a 44px touch area around it on touchscreens without
 * growing, so it needs no min-height of its own.
 */
const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border-2 border-border px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider whitespace-nowrap uppercase transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3 " +
    "max-lg:border-0 max-lg:px-2 max-lg:font-sans max-lg:text-xs max-lg:leading-5 max-lg:font-semibold max-lg:tracking-normal max-lg:normal-case " +
    "pointer-coarse:[:is(a,button)&]:relative pointer-coarse:[:is(a,button)&]:overflow-visible pointer-coarse:[:is(a,button)&]:after:absolute pointer-coarse:[:is(a,button)&]:after:inset-x-0 pointer-coarse:[:is(a,button)&]:after:-inset-y-3",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary:
          "bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90 max-lg:bg-muted",
        destructive:
          "bg-destructive text-white focus-visible:ring-destructive/20 [a&]:hover:bg-destructive/90",
        success: "bg-success text-background",
        /** Something that failed and needs fixing (a sync): red, with text that stays readable on dark mode's brighter red. */
        failure:
          "bg-destructive text-background focus-visible:ring-destructive/20 [a&]:hover:bg-destructive/90",
        warning: "bg-warning text-warning-foreground",
        outline:
          "bg-transparent text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground max-lg:bg-muted",
        ghost: "border-transparent [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        link: "border-transparent text-foreground underline-offset-4 [a&]:hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
