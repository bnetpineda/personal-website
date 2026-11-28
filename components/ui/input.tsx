import * as React from "react"
import { cn } from "cn"

/**
 * Text field. Below lg (phones, tablets) it is 48px tall with 16px text, its placeholder a clearly lighter
 * tone than what's typed, and focus doubles its ink outline into one 4px line (a lime halo was 1.2:1 on cream; no
 * gap between outline and ring, which read as two rings); from lg it keeps the dense desktop size (44px on a
 * touchscreen).
 *
 * `variant="amount"`: a money amount as the hero of a form. On phones it is set in the display face at 30px
 * (inside an `InputGroup`, which draws its outline); from sm it is an ordinary field.
 */
function Input({ className, type, variant = "default", ...props }: React.ComponentProps<"input"> & { variant?: "default" | "amount" }) {
  return (
    <input
      type={type}
      data-slot="input"
      data-variant={variant}
      className={cn(
        "h-9 w-full min-w-0 rounded-md border-2 border-input bg-background px-3 py-1 text-base transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm lg:pointer-coarse:h-11",
        "max-lg:h-12 max-lg:px-3.5 max-lg:placeholder:text-muted-foreground/80 max-lg:file:h-9",
        "focus-visible:border-ring focus-visible:bg-card focus-visible:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/30 max-lg:focus-visible:shadow-none max-lg:focus-visible:ring-2 max-lg:focus-visible:ring-ring max-lg:focus-visible:ring-offset-0",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        variant === "amount" && "max-sm:h-15 max-sm:font-display max-sm:text-3xl max-sm:tracking-tight max-sm:tabular-nums max-sm:placeholder:text-muted-foreground/60",
        className
      )}
      {...props}
    />
  )
}

/**
 * Controls that make one field: a currency picker (`SelectTrigger`) and the amount `Input` after it. On phones they
 * share one outline and one focus ring (the group's, while either has focus), the currency inline at the start behind
 * a hairline; from sm they are the joined desktop pair, each with its own outline, as in a `ButtonGroup`.
 */
function InputGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="group"
      data-slot="input-group"
      className={cn(
        "flex w-full items-stretch *:shadow-none [&>input]:flex-1 [&>[data-slot=select-trigger]]:w-fit",
        // From sm: the joined pair.
        "sm:[&>*:not(:first-child)]:rounded-l-none sm:[&>*:not(:first-child)]:border-l-0 sm:[&>*:not(:last-child)]:rounded-r-none sm:[&>*]:focus-visible:relative sm:[&>*]:focus-visible:z-10",
        // Phones: one field. The group draws the outline and the ring; its controls draw neither.
        "max-sm:items-center max-sm:rounded-md max-sm:border-2 max-sm:border-input max-sm:bg-background max-sm:transition-[color,box-shadow]",
        "max-sm:focus-within:border-ring max-sm:focus-within:bg-card max-sm:focus-within:ring-2 max-sm:focus-within:ring-ring max-sm:has-[[aria-invalid=true]]:border-destructive",
        "max-sm:*:rounded-none max-sm:*:border-0 max-sm:*:bg-transparent max-sm:*:ring-0 max-sm:*:ring-offset-0 max-sm:*:focus-visible:border-0 max-sm:*:focus-visible:bg-transparent max-sm:*:focus-visible:ring-0 max-sm:*:focus-visible:ring-offset-0",
        "max-sm:[&>[data-slot=select-trigger]]:min-h-11 max-sm:[&>[data-slot=select-trigger]]:border-r max-sm:[&>[data-slot=select-trigger]]:border-border/20 max-sm:[&>[data-slot=select-trigger]]:font-mono",
        className
      )}
      {...props}
    />
  )
}

export { Input, InputGroup }
