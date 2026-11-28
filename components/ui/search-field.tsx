"use client"

import * as React from "react"
import Link from "next/link"
import { useFormStatus } from "react-dom"
import { Search, X } from "lucide-react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"

/*
 * One search bar for every list (the Overview's Activity, History, Bank activity). Put it in a <form role="search">:
 *
 *   <SearchField>
 *     <SearchFieldInput name="q" defaultValue={q} placeholder="Search…" aria-label="Search history" clearHref={…} />
 *     <Button variant="outline" size="icon" className="relative" aria-label="Filters">
 *       <ListFilter /><SearchFieldCount count={2} />
 *     </Button>
 *     <SearchFieldSubmit />
 *   </SearchField>
 *
 * Below lg: a 48px field with the search icon inside and a clear ✕ at its end; Enter (the keyboard's search key)
 * submits, so there is no search button; the icon buttons beside it (filters, ⋯) are 48px squares 8px away, the
 * same height as the field, so no edge steps at a seam. From lg: the dense desktop group, the field and its buttons
 * joined in one outline with a search button (SearchFieldSubmit). Keep a control that only shows from lg last, so
 * the group's outer corners stay round.
 */
function SearchField({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="search-field"
      className={cn(
        "flex w-full min-w-0 items-stretch gap-2",
        "max-lg:[&>:not([data-slot=search-field-control])]:size-12 max-lg:[&>:not([data-slot=search-field-control])]:shrink-0",
        "lg:gap-0 lg:*:shadow-none lg:[&>*:not(:first-child)]:rounded-l-none lg:[&>*:not(:first-child)]:border-l-0 lg:[&>*:not(:last-child)]:rounded-r-none",
        "lg:[&>[data-slot=search-field-control]:not(:last-child)>input]:rounded-r-none [&>*]:focus-visible:relative [&>*]:focus-visible:z-10 [&>[data-slot=search-field-control]]:focus-within:z-10",
        className
      )}
      {...props}
    />
  )
}

/**
 * The field. `clearHref`: a search is on (it came from the URL), so the ✕ is a link back to the list without it;
 * otherwise the ✕ empties what was typed and shows only while there is something to clear.
 */
function SearchFieldInput({
  className,
  clearHref,
  clearLabel = "Clear search",
  defaultValue,
  onChange,
  ref,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & { clearHref?: string; clearLabel?: string }) {
  const input = React.useRef<HTMLInputElement | null>(null)
  const [filled, setFilled] = React.useState(defaultValue != null && String(defaultValue) !== "")
  const { pending } = useFormStatus()
  const setRef = (node: HTMLInputElement | null) => {
    input.current = node
    if (typeof ref === "function") ref(node)
    else if (ref) ref.current = node
  }
  const clear = () => {
    if (!input.current) return
    input.current.value = ""
    setFilled(false)
    input.current.focus()
  }
  const clearClass =
    "absolute inset-y-0.5 right-0.5 flex w-11 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hidden [&_svg]:size-5"
  return (
    <div data-slot="search-field-control" className="relative min-w-0 flex-1">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted-foreground lg:hidden [&_svg]:size-5">
        {pending ? <Spinner /> : <Search />}
      </span>
      <Input
        ref={setRef}
        type="search"
        defaultValue={defaultValue}
        onChange={(event) => {
          setFilled(event.currentTarget.value !== "")
          onChange?.(event)
        }}
        className={cn("max-lg:pr-12 max-lg:pl-11 max-lg:[&::-webkit-search-cancel-button]:hidden", className)}
        {...props}
      />
      {clearHref ? (
        <Link href={clearHref} aria-label={clearLabel} className={clearClass}>
          <X />
        </Link>
      ) : (
        filled && (
          <button type="button" aria-label={clearLabel} onClick={clear} className={clearClass}>
            <X />
          </button>
        )
      )}
    </div>
  )
}

/** The search button: from lg only (below lg Enter submits). It stays the form's default button, so Enter works with other fields on the form too. */
function SearchFieldSubmit({ className, label = "Search", ...props }: Omit<React.ComponentProps<typeof Button>, "type" | "children"> & { label?: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="outline" size="icon" aria-label={label} disabled={pending} className={cn("max-lg:hidden", className)} {...props}>
      {pending ? <Spinner /> : <Search />}
    </Button>
  )
}

/** How many filters are on, as a small ink count in the corner of the button beside the field (below lg). */
function SearchFieldCount({ count }: { count: number }) {
  if (!count) return null
  return (
    <span
      aria-hidden
      data-slot="search-field-count"
      className="pointer-events-none absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 font-sans text-xs leading-none font-bold text-background tabular-nums ring-2 ring-background lg:hidden"
    >
      {count}
    </span>
  )
}

export { SearchField, SearchFieldCount, SearchFieldInput, SearchFieldSubmit }
