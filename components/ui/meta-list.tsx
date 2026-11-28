import * as React from "react"
import { cn } from "cn"

/*
 * A meta line made of fragments, "Card payment · Other · GoTyme", that never leaves a "·" dangling at the end of a
 * line (decision 4 of .mobile-ux/R4-SPEC.md). Each fragment stays on one line and owns the dot before it, so a line
 * can only break before a dot; the dot of a fragment that starts a line falls into a clipped gutter left of the
 * text, so a wrapped line starts with words, not a dot. A fragment wider than the whole line ends in an ellipsis.
 *
 *   <MetaList items={["Card payment", category, account]} />          empty items (null, false, "") are left out
 *   <MetaList><MetaItem><StatusLabel>Sync failed</StatusLabel></MetaItem><MetaItem>66 days</MetaItem></MetaList>
 *
 * It takes its type and colour from where it sits (an ItemDescription's muted 13px on phones, `type-meta`…). It is a line of its
 * own (a block): put a leading icon inside the first item, not before the list. Screen readers hear the fragments as
 * a list with commas; the dots are drawn for the eye only.
 */
function MetaList({
  className,
  items,
  children,
  ...props
}: React.ComponentProps<"span"> & {
  /** The fragments in order; null, false and "" are skipped (or pass <MetaItem>s as children). */
  items?: React.ReactNode[]
}) {
  const parts = items
    ? items.filter((item) => item != null && item !== false && item !== "").map((item, i) => <MetaItem key={i}>{item}</MetaItem>)
    : children
  return (
    <span
      data-slot="meta-list"
      className={cn(
        // The list starts 1em left of its box: the first fragment of every line puts its dot there, and the clip
        // (generous above, below and to the right, for focus rings and touch areas) hides exactly that gutter.
        "-ml-[1em] flex min-w-0 flex-wrap items-baseline [clip-path:inset(-1.5rem_-1.5rem_-1.5rem_1em)]",
        className
      )}
      {...props}
    >
      {parts}
    </span>
  )
}

/**
 * One fragment of a `MetaList`: kept on one line, with its dot in front (drawn only) and a comma after it for screen
 * readers (the last fragment's is left out).
 */
function MetaItem({ className, children, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="meta-item"
      className={cn("max-w-full min-w-0 overflow-x-clip text-ellipsis whitespace-nowrap [&:last-child>[data-slot=meta-separator]]:hidden", className)}
      {...props}
    >
      <span aria-hidden className="inline-block w-[1em] text-center">
        ·
      </span>
      {children}
      <span data-slot="meta-separator" className="sr-only">
        ,{" "}
      </span>
    </span>
  )
}

export { MetaItem, MetaList }
