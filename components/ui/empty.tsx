import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/*
 * Below lg an empty state sits inside a card like any other content: no dashed box, and on the card's text
 * edge, left-aligned with its title and text (centred text in a left-aligned card read as a different component).
 */
const emptyVariants = cva(
  "group/empty flex min-w-0 flex-1 flex-col items-center justify-center rounded-lg border-2 border-dashed border-border text-center text-balance max-lg:items-start max-lg:border-0 max-lg:text-left",
  {
    variants: {
      /** `sm`: inside dense dashboard panels. */
      size: {
        default: "gap-6 p-6 md:p-12 max-lg:gap-4 max-lg:px-0 max-lg:py-6",
        sm: "gap-2 p-4 max-lg:px-0 max-lg:py-3",
      },
    },
    defaultVariants: {
      size: "default",
    },
  }
)

function Empty({
  className,
  size,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyVariants>) {
  return (
    <div
      data-slot="empty"
      data-size={size ?? "default"}
      className={cn(emptyVariants({ size }), className)}
      {...props}
    />
  )
}

function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-header"
      className={cn(
        "flex max-w-sm flex-col items-center gap-2 text-center max-lg:items-start max-lg:text-left",
        className
      )}
      {...props}
    />
  )
}

const emptyMediaVariants = cva(
  "mb-2 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground [&_svg:not([class*='size-'])]:size-6",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function EmptyMedia({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyMediaVariants>) {
  return (
    <div
      data-slot="empty-icon"
      data-variant={variant}
      className={cn(emptyMediaVariants({ variant, className }))}
      {...props}
    />
  )
}

function EmptyTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-title"
      className={cn("text-lg font-medium tracking-tight group-data-[size=sm]/empty:text-base max-lg:font-semibold", className)}
      {...props}
    />
  )
}

function EmptyDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <div
      data-slot="empty-description"
      className={cn(
        "text-sm/relaxed text-muted-foreground [&>a]:relative [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-foreground pointer-coarse:[&>a]:after:absolute pointer-coarse:[&>a]:after:inset-x-0 pointer-coarse:[&>a]:after:-inset-y-3",
        className
      )}
      {...props}
    />
  )
}

function EmptyContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-content"
      className={cn(
        "flex w-full max-w-sm min-w-0 flex-col items-center gap-4 text-sm text-balance max-lg:items-start",
        className
      )}
      {...props}
    />
  )
}

export {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
}
