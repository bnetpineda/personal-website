import * as React from "react"
import { cn } from "cn"

/**
 * Multi-line text. `size="line"`: a one-line field (an `Input`'s height at every width) that grows with what's in
 * it, so a long description wraps onto a second line instead of being cut off in a one-line box.
 */
function Textarea({ className, size = "default", ...props }: React.ComponentProps<"textarea"> & { size?: "default" | "line" }) {
  return (
    <textarea
      data-slot="textarea"
      data-size={size}
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-md border-2 border-input bg-background px-3 py-2 text-base transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-card focus-visible:shadow-sm focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:ring-destructive/40",
        "max-lg:min-h-24 max-lg:px-3.5 max-lg:py-3 max-lg:placeholder:text-muted-foreground/80 max-lg:focus-visible:shadow-none max-lg:focus-visible:ring-2 max-lg:focus-visible:ring-ring max-lg:focus-visible:ring-offset-0",
        size === "line" && "min-h-9 resize-none py-1.5 lg:pointer-coarse:min-h-11 max-lg:min-h-12 max-lg:py-2.5",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
