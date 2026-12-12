import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/*
 * Phones and tablets (below lg) get a calmer button set without touching the desktop look. One style per
 * job there (decision 3 of .mobile-ux/R3-SPEC.md):
 *  - `default`: the screen's primary action (Save, Add expense): lime, display capitals, hard shadow.
 *  - `outline`: every secondary action: ink outline, sentence case in Work Sans, no shadow.
 *  - `link`: a text link: ink text on an ink underline in light mode, a lime one in dark mode (lime is 1.2:1 on
 *    paper, too faint to mark anything). Its own line, 44px tall on touch; inside a sentence use size `inline`.
 *    A route that matters (All accounts, See all…) is a `RowLink` (components/ui/row-link.tsx), not a text link.
 *  - `ghost`: a text button (Dismiss, Cancel) in body type.
 *  - `chip`: filters. A pill with a thin ink outline; the chosen one lime with a leading check (put a
 *    <Check /> in a <span className="flex lg:hidden"> first; `FilterLinks` does it). Chosen =
 *    aria-current="true"/"date" (links) or aria-pressed="true" (buttons). A removable filter is a chosen chip
 *    whose whole surface removes it, with a trailing <X /> and aria-label="Remove filter: …".
 *  - `segment`: one option of a view switch made of links (`SegmentedLinks`): from lg a chip; below lg a joined
 *    segment, the chosen one (aria-current="page" or "true") lime with a leading check, the same look as
 *    `ToggleGroup` with spacing 0. Siblings join on their own (first/last round the ends).
 *  - `bar` + size `bar`: the app bar's icon buttons (outline `sm` from lg, a 44px borderless icon below).
 *  - `tab`: section tabs (Portfolio's views): ink type over an ink bar below lg (a lime one in dark mode: the bar
 *    needs 3:1 against the page, and lime on paper is 1.2:1); aria-current="page".
 *  - size `add`: the Add entry trigger. A `sm` button in the header from lg; below lg the bottom bar's raised
 *    centre item: a 56px lime circle (the child with data-slot="add-mark", holding the +) over its label,
 *    fixed over the bar's middle slot. Same element at every width, so focus comes back to it.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-display text-sm tracking-wide whitespace-nowrap uppercase transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        studio: "studio-link",
        screen: "screen-link",
        power: "tv-power",
        recipes: "recipes-link",
        chef: "chef-replay",
        cookbook: "cookbook-control",
        model: "cookbook-model",
        default:
          "border-2 border-border bg-primary text-primary-foreground shadow-sm hover:-translate-0.5 hover:shadow-md active:translate-0.5 active:shadow-none",
        destructive:
          "border-2 border-border bg-destructive text-white shadow-sm hover:-translate-0.5 hover:shadow-md focus-visible:ring-destructive/20 active:translate-0.5 active:shadow-none",
        /** Secondary actions. Below lg: sentence case in Work Sans, no shadow. */
        outline:
          "border-2 border-border bg-card text-card-foreground shadow-sm hover:-translate-0.5 hover:bg-accent hover:text-accent-foreground hover:shadow-md active:translate-0.5 active:shadow-none max-lg:font-sans max-lg:font-semibold max-lg:tracking-normal max-lg:normal-case max-lg:shadow-none max-lg:active:translate-0 max-lg:active:bg-muted",
        secondary:
          "border-2 border-border bg-foreground text-background shadow-sm hover:-translate-0.5 hover:shadow-md active:translate-0.5 active:shadow-none",
        ghost:
          "border-2 border-transparent hover:border-border hover:bg-accent hover:text-accent-foreground max-lg:font-sans max-lg:text-sm max-lg:font-semibold max-lg:tracking-normal max-lg:normal-case max-lg:active:bg-muted",
        /**
         * Ink text on an ink underline in light mode (lime on paper is 1.2:1, too faint to mark a link), a lime one in dark
         * mode (13:1 there); hovering swaps them. Lime text on paper is 1.3:1, so the text is always ink.
         */
        link: "text-foreground underline decoration-foreground decoration-[3px] underline-offset-4 hover:decoration-primary dark:decoration-primary dark:hover:decoration-foreground max-lg:font-sans max-lg:font-semibold max-lg:tracking-normal max-lg:normal-case",
        /** Quiet inline control in body type (e.g. a row's category picker): no border or caps until hovered. */
        subtle:
          "border-2 border-transparent font-sans font-normal tracking-normal normal-case text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        /** The app bar's icon buttons: outline from lg, a borderless icon below (pair with size `bar`). */
        bar:
          "border-2 border-border bg-card text-card-foreground shadow-sm hover:-translate-0.5 hover:bg-accent hover:text-accent-foreground hover:shadow-md active:translate-0.5 active:shadow-none max-lg:border-transparent max-lg:bg-transparent max-lg:text-foreground max-lg:shadow-none max-lg:active:translate-0 max-lg:active:bg-muted",
        /** Section tabs (links; the current one has aria-current="page"). Use with size `sm`. */
        tab:
          "border-2 border-border bg-card text-card-foreground shadow-sm hover:-translate-0.5 hover:bg-accent hover:text-accent-foreground hover:shadow-md active:translate-0.5 active:shadow-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground " +
          "max-lg:relative max-lg:h-11 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-3 max-lg:font-sans max-lg:text-sm max-lg:font-medium max-lg:tracking-normal max-lg:text-muted-foreground max-lg:normal-case max-lg:shadow-none max-lg:active:translate-0 max-lg:aria-[current=page]:bg-transparent max-lg:aria-[current=page]:font-bold max-lg:aria-[current=page]:text-foreground " +
          "max-lg:after:absolute max-lg:after:inset-x-2 max-lg:after:bottom-0 max-lg:after:h-1 max-lg:after:rounded-full max-lg:aria-[current=page]:after:bg-foreground max-lg:dark:aria-[current=page]:after:bg-primary",
        /** Filter chips (links with aria-current="true" or "date", or toggle buttons with aria-pressed). Use with size `sm`. */
        chip:
          "border-2 border-border bg-card text-card-foreground shadow-sm hover:-translate-0.5 hover:bg-accent hover:text-accent-foreground hover:shadow-md active:translate-0.5 active:shadow-none aria-[current=true]:bg-primary aria-[current=true]:text-primary-foreground aria-[current=date]:bg-primary aria-[current=date]:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground " +
          "max-lg:rounded-full max-lg:border-[1.5px] max-lg:bg-transparent max-lg:px-3.5 max-lg:font-sans max-lg:text-sm max-lg:font-medium max-lg:tracking-normal max-lg:text-foreground max-lg:normal-case max-lg:shadow-none max-lg:active:translate-0 max-lg:active:bg-muted max-lg:has-[>svg:last-child]:pr-3 " +
          "max-lg:aria-[current=true]:bg-primary max-lg:aria-[current=true]:font-semibold max-lg:aria-[current=true]:text-primary-foreground max-lg:aria-[current=date]:bg-primary max-lg:aria-[current=date]:font-semibold max-lg:aria-[current=date]:text-primary-foreground max-lg:aria-pressed:bg-primary max-lg:aria-pressed:font-semibold max-lg:aria-pressed:text-primary-foreground max-lg:[&>[data-slot=chip-check]]:-ml-1",
        /**
         * One option of a view switch made of links (inside `SegmentedLinks`). From lg the chip look; below lg
         * joined segments in one ink outline, the unchosen muted, the chosen lime with its check. Every segment keeps
         * room for the check (an unchosen one has the check's 22px as padding, 11px a side, so its label stays
         * centred) and every label one weight, so a segment is as wide chosen as not and nothing moves when the
         * choice does (decision 5 of .mobile-ux/R5-SPEC.md); `SegmentedLinks` makes the segments equal widths.
         */
        segment:
          "border-2 border-border bg-card text-card-foreground shadow-sm hover:-translate-0.5 hover:bg-accent hover:text-accent-foreground hover:shadow-md active:translate-0.5 active:shadow-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground aria-[current=true]:bg-primary aria-[current=true]:text-primary-foreground " +
          "max-lg:h-11 max-lg:min-w-0 max-lg:gap-1.5 max-lg:rounded-none max-lg:bg-transparent max-lg:px-5.75 max-lg:font-sans max-lg:text-sm max-lg:font-semibold max-lg:tracking-normal max-lg:text-muted-foreground max-lg:normal-case max-lg:shadow-none max-lg:first:rounded-l-md max-lg:last:rounded-r-md max-lg:[&:not(:first-child)]:border-l-0 max-lg:active:translate-0 max-lg:active:bg-muted " +
          "max-lg:aria-[current=page]:bg-primary max-lg:aria-[current=page]:px-3 max-lg:aria-[current=page]:text-primary-foreground max-lg:aria-[current=true]:bg-primary max-lg:aria-[current=true]:px-3 max-lg:aria-[current=true]:text-primary-foreground",
      },
      size: {
        studio: "min-h-11",
        screen: "min-h-11",
        power: "min-h-11 min-w-11",
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
        /** `sm` from lg; a 44px round icon button below (the app bar). */
        bar: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5 max-lg:size-11 max-lg:rounded-full max-lg:px-0 max-lg:has-[>svg]:px-0 max-lg:[&_svg:not([class*='size-'])]:size-5",
        /** An ⓘ beside a figure's label (`InfoNote variant="icon"`): `icon-xs` from lg; below lg a 44px round target with a 20px glyph. */
        info: "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3 max-lg:size-11 max-lg:rounded-full max-lg:[&_svg:not([class*='size-'])]:size-5",
        /** A link inside a sentence (with variant `link`): no box of its own; a 44px touch area around it on touchscreens. */
        inline:
          "relative inline h-auto rounded-sm p-0 align-baseline text-[length:inherit] leading-[inherit] whitespace-normal pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3",
        /**
         * The Add entry trigger: `sm` from lg (the header's "+ Add"); below lg the raised centre item of the
         * bottom bar (its slot is the middle fifth of the bar, which has 0.25rem side padding): a 56px lime
         * circle with the hard shadow, half above the bar's top edge, and the label under it on the same
         * line as the other items' labels, set like an unselected tab's ("Add": sentence case, medium, muted), so
         * only the current tab looks selected (decision 4 of .mobile-ux/R5-SPEC.md). In dark mode on phones the
         * circle is the hero's lime, flat, outlined in the cards' tone (globals.css, card.tsx).
         */
        add:
          "h-8 gap-1.5 rounded-md px-3 has-[>[data-slot=add-mark]]:px-2.5 lg:[&>[data-slot=add-mark]]:contents " +
          "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[env(safe-area-inset-bottom)] max-lg:z-10 max-lg:mx-auto max-lg:h-auto max-lg:w-[calc((100%-0.5rem)/5)] max-lg:flex-col max-lg:gap-1 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-0 max-lg:pt-0 max-lg:pb-1.5 max-lg:font-sans max-lg:text-xs max-lg:leading-4 max-lg:font-medium max-lg:tracking-normal max-lg:text-muted-foreground max-lg:normal-case max-lg:shadow-none max-lg:has-[>[data-slot=add-mark]]:px-0 " +
          "max-lg:hover:translate-none max-lg:hover:shadow-none max-lg:active:translate-none max-lg:active:shadow-none max-lg:focus-visible:ring-0 max-lg:focus-visible:ring-offset-0 " +
          "max-lg:[&>[data-slot=add-mark]]:flex max-lg:[&>[data-slot=add-mark]]:size-14 max-lg:[&>[data-slot=add-mark]]:items-center max-lg:[&>[data-slot=add-mark]]:justify-center max-lg:[&>[data-slot=add-mark]]:rounded-full max-lg:[&>[data-slot=add-mark]]:border-2 max-lg:[&>[data-slot=add-mark]]:border-border max-lg:[&>[data-slot=add-mark]]:bg-primary max-lg:[&>[data-slot=add-mark]]:text-primary-foreground max-lg:[&>[data-slot=add-mark]]:shadow-md max-lg:[&>[data-slot=add-mark]]:transition-[translate,box-shadow] " +
          "max-lg:active:[&>[data-slot=add-mark]]:translate-0.5 max-lg:active:[&>[data-slot=add-mark]]:shadow-xs max-lg:focus-visible:[&>[data-slot=add-mark]]:ring-[3px] max-lg:focus-visible:[&>[data-slot=add-mark]]:ring-ring/50 max-lg:[&_svg:not([class*='size-'])]:size-6",
      },
      /** Comfortable targets on touchscreens by default, without changing desktop density. */
      touch: {
        true: "pointer-coarse:min-h-11 pointer-coarse:min-w-11",
        false: "",
      },
    },
    compoundVariants: [
      // A text link lines up with the text around it on phones instead of sitting inside padding.
      { variant: "link", class: "max-lg:px-0 max-lg:has-[>svg]:px-0" },
      // A link in a sentence keeps the line's height: its touch area is the overlay, not a min-height.
      { size: "inline", touch: true, class: "pointer-coarse:min-h-0 pointer-coarse:min-w-0" },
      { variant: "link", size: "inline", class: "font-sans font-semibold tracking-normal normal-case decoration-2" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
      touch: true,
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  touch,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, touch, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
