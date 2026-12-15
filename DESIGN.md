# Design system

UI is built from **shadcn/ui components (Radix) in `components/ui`**. App code composes those components and styles itself
only with **theme tokens** and **layout utilities**. These rules are enforced by
[`@shadcn/lint`](https://github.com/shadcn-ui/lint) via `design-system.lint.json` (run `bun run lint`).

The rules apply to `app/(site)/**`, `app/admin/**` and new UI. The public portfolio uses a fixed
cream and navy palette scoped to `[data-portfolio]` in `app/portfolio.css`. Use the `channels`
Tabs variant for navigation and the `studio`, `screen` and `power` Button variants for its controls.
The 3D cabinet and the static fallback share the same 900 × 770 front view. Position its controls
relative to that view so they stay aligned as the television rotates.

The TV has four text-only keys: Home, LightPhrase, About and Contact. The key widths in
`tv/geometry.ts` match the `tv-channels` grid, and `public/tv/cabinet.webp` is a capture of the
renderer's canvas (960px stage, TV off), so moving a key means capturing it again. Retake
`app/opengraph-image.jpg` when the keys or the Home screen change. About shows the photos and clips
listed in `lib/data/about.ts`. Clips are silent, play on their own only while About is on screen
and motion is allowed, and always have a Pause/Play button.

The `recipes` Button opens the `kitchen` Dialog inside the public theme, outside the rotating TV.
Its `chef` replay, `cookbook` controls and `model` rows use the tokens in `app/kitchen.css`.
Keep model names, tokens and estimated USD costs for the selected period as accessible text.
Load the Blender artwork when the book opens. Reduced motion uses the still chef and lettering
and keeps manual navigation available.

The admin keeps the "Still Building" palette and light/dark themes described below.

## 1. Tokens (app/globals.css)

Semantic shadcn tokens map onto the palette (`--paper`, `--ink`, `--accent`, …), so light/dark
switch automatically with the `.dark` class. Never use raw colors (`bg-red-500`, `#fff`, `bg-[#…]`).

| Token | Use | Light / Dark |
| --- | --- | --- |
| `background` / `foreground` | page surface / text | paper / ink |
| `card`, `popover` (+ `-foreground`) | raised surfaces, menus | paper-2 |
| `primary` / `primary-foreground` | main action, **active/selected state** | lime / ink (both themes) |
| `secondary` | ink-filled button | ink / paper |
| `muted` / `muted-foreground` | subtle fills, secondary text | ink 7–10% / ink-soft |
| `accent` / `accent-foreground` | hover + highlighted items | lime / ink |
| `destructive` | errors, losses, delete | `--danger` |
| `success` | gains, positive P/L | green |
| `warning` / `warning-foreground` | stale data, budgets ≥ 85% (a **fill**: badges, alerts, bars) | amber / ink |
| `warning-text` | amber **text or icons** on paper (`text-warning-text`); `text-warning` is 1.7:1 in light mode | dark amber / amber |
| `border`, `input`, `ring` | 2px ink outlines, focus | ink |
| `chart-1 … chart-9` | data series, asset classes, category palette | fixed hues |

- **Active states are always `bg-primary text-primary-foreground`** (lime + ink) — readable in both
  themes. Never pair `bg-foreground`/`bg-ink` with inherited text color. Lime alone is ~1.2:1 on cream, so a
  state indicator also carries an ink edge, a check or weight (§5 Phones).
- **Radius**: `rounded-sm` 6px · `rounded-md` 10px (controls) · `rounded-lg` 14px (cards) ·
  `rounded-full` (badges, bars).
- **Shadows are hard offsets**: `shadow-xs` 2px · `shadow-sm` 3px (buttons) · `shadow-md` 4px
  (cards) · `shadow-lg` 6px · `shadow-xl` 8px — all `var(--border)`. No soft/blurred shadows.
- **Borders**: components use `border-2 border-border`.
- **Type**: `font-display` (Archivo Black — titles, buttons, big numbers; uppercase) ·
  `font-sans` (Work Sans — body) · `font-mono` (Space Mono — labels, eyebrows, numbers in tables;
  uppercase + `tracking-wider` for labels). Use `tabular-nums` for amounts. Below `lg` the roles are
  `type-eyebrow`, `type-meta`, `type-amount` and `text-row` instead (§5 Phones). Both stacks start with a
  ₱-only face cut from Work Sans (`app/fonts/`), so every amount has a full-size peso sign; signs are a true
  minus or plus set apart from the ₱ (`typesetSign`).
- Custom utilities live in `globals.css` as `@utility`: `pb-safe` / `mb-safe` (bottom edges and
  floating buttons clear the iOS home indicator; admin `<main>` uses `mb-safe`, there is no footer) and `pt-safe`
  (sticky headers clear the notch). They only take effect because `app/admin/layout.tsx` sets
  `viewportFit: "cover"` for the installed app. Don't add plain CSS classes for new UI.

## 2. Components

Use the component that fits; don't rebuild it from `div`s.

| Need | Use |
| --- | --- |
| Action | `Button` — `default` (lime), `outline` (paper), `secondary` (ink), `ghost`, `destructive`, `link`, `subtle` (body type, no caps: inline pickers in rows); sizes `xs sm default lg icon icon-sm …` |
| Link that looks like a button | `<Button asChild><Link …/></Button>` |
| Surface / KPI tile | `Card` (+ `variant="primary"` for the lime highlight, `variant="quiet"` + `size="sm"` for dense dashboard panels), `CardHeader/Title/Description/Action/Content` |
| Form field | `Field` + `FieldLabel` + `Input`/`Select`/`Textarea` + `FieldError`/`FieldDescription`, grouped in `FieldGroup` |
| Choice from a list | `Select` (gives a hidden native `<select name>` for FormData) |
| Date | `DatePicker` — `Popover` + `Calendar`; submits `YYYY-MM-DD` under `name` (hidden input) |
| Segmented choice | `ToggleGroup` (single) · content panels → `Tabs` · pick one of many (categories) → `ToggleGroup spacing={2} className="flex-wrap"` + hidden input |
| On/off | `Toggle` |
| Status label | `Badge` — `default outline secondary destructive success warning` |
| Progress / budget / utilization | `Progress` — `variant` `default success warning destructive`, or `indicatorColor` for data colors |
| Data color dot / color picker | `Swatch` / `SwatchPicker` (components/ui/swatch.tsx) |
| Lists of records | `ItemGroup` + `Item` (`ItemMedia`, `ItemContent`, `ItemTitle`, `ItemDescription`, `ItemActions`); in dense panels `Item size="xs"` and, for feeds, `ItemDescription clamp={1} title={fullText}` |
| Tappable record (opens its edit sheet) | `EditableRow` (list) / `EditableTableRow` (table) / `EditableCardHeader` (card) in `app/admin/_components/row-actions.tsx` — `Item variant="interactive"` + a real `<button>` whose `after:` overlay covers the row |
| Tables | `Table` inside `Card` (`className="gap-0 overflow-hidden py-0"`) |
| Row actions | `DropdownMenu` → edit in `Sheet` (+ extra `sheets`/`actions`), destructive confirm in `AlertDialog` or delete-with-Undo (see `RowActions`) |
| Feedback after an action | Toast — `notify(state, undo?)` from `app/admin/_components/form.tsx` (sonner `Toaster`, mounted once in `Shell`) |
| Keyboard hint | `Kbd` |
| Checkbox | `Checkbox` inside `Field orientation="horizontal"` |
| Create / edit forms | `Sheet` — `FormSheet` in admin: `side="auto"` is a bottom sheet below `sm` (handle, ≤ 92svh, `SheetBody` scrolls, `FormFooter` / `SheetActions` pin Save) and the right-side sheet from `sm` |
| Empty / zero state | `Empty` (`EmptyHeader`, `EmptyTitle`, `EmptyDescription`); `size="sm"` (or `EmptyState size="sm"`) inside dense panels |
| Notices | `Alert` — `default warning destructive` |
| Loading | `Skeleton`, `Spinner` |
| Scrolling region (panel bodies) | `ScrollArea` — the house scrollbar; `Panel fill` keeps it visible whenever there's more to see (never the browser's own scrollbar) |
| Hints on icon buttons | `Tooltip` (admin is wrapped in `TooltipProvider`) |
| Comfortable controls on a touchscreen | `Button`, `Input`, `Select`, `Toggle`, `Tabs`, `Checkbox` and the sheet close button grow to 44px on coarse pointers by default, without changing desktop density |
| Search / jump / run anything | `CommandDialog` (cmdk) — the admin's ⌘K / Ctrl+K `CommandMenu`, mounted once in `Shell` |
| Explanation + fix next to a marker | `Popover` (e.g. `CoverageBadge`) |
| The small print behind a page | `InfoNote` (a labelled `Popover`), not a paragraph on the page |
| An account's state | `connectionStatus`: one vocabulary (Sync failed, History failed, Out of date, Up to date, Paused, Syncing) on every page |
| Main navigation | `SideNav` (rail, `lg` up) / `BottomNav` (below `lg`: Overview · Portfolio · Add · Recurring · Accounts), both from `NAV_DESTINATIONS`; More (⋯) in the phone app bar; Portfolio's four views (Holdings, Earnings, History, Goals) use `PortfolioSections`, pinned under the app bar on phones |
| A route that matters on a phone | `RowLink` / `RowButton` (48px row with a chevron), never a bare text link |
| A row's meta line | `MetaList` (fragments never leave a dangling "·") |
| A list row's amount | `RowAmount` + `FlowAmount` (pesos at the recorded rate, original currency beneath) |
| A figure we don't have | `NoFigure` (a muted dash, the reason in the line below; never a zero) |
| Search a list | `SearchField` inside `<form role="search">` |
| A dated list | `DayHeader` (`count` hides a one-entry total on phones), `ListCard` (`variant="page"` for long feeds) |
| An account's state, anywhere | `StatusLabel` / `StatusButton` / `StatusLine` (tier from `statusTier`) |
| Charts (trend, allocation, sparkline, tile mini bars) | `ChartContainer` + Recharts; series colors from `ChartConfig` (`var(--chart-N)`), per-row data colors via `<Cell fill>` |

Admin-specific compositions live in `app/admin/_components` (`PageHeader`, `InfoNote`, `StatCards`, `Panel`
(`fill` = the dashboard's dense, self-scrolling panel), `Money`, `MonthPicker`, `FormField`,
`FormSheet`, `RowActions`, the recurring `OccurrenceList` / `DueList` / `DuePanel` / `DueActions`,
`EditableRow` (+ `extra` controls), `AddEntry`, `BudgetsForm`, `TeachList`, `PortfolioAccounts`,
the dashboard's `KpiStrip` / `CoverageBadge` / `NeedsYou` / `AccountsPanel` (dashboard.tsx),
`ActivityFeed`, `CategoryBreakdown`, `CategoryPicker`, `MonthNav`, `CommandMenu` (⌘K), the
`AdminHeader` frame, `SyncNowButton`, and the charts `PortfolioChart`,
`CashFlowChart` (+ `CashFlowLegend`), `AllocationChart`, `Sparkline`, `MiniBars`) — reuse them before writing
new ones.

## 3. Rules (enforced — `design-system.lint.json`)

1. **Don't restyle components with `className`** (`shadcn/no-restyle`). Only **layout** classes
   (margin, width/height, flex/grid placement, position, display) are allowed on a component.
   Need a different look? Use a `variant`/`size`, or **add a variant to the component in
   `components/ui` with `cva`**. Contracts (the only exceptions):
   - `Card`, `CardHeader`, `CardContent`, `CardFooter`, `FieldGroup`, `SheetHeader`, `SheetFooter`: layout + spacing
   - `CardTitle`, `CardDescription`, `TableHead`, `TableCell`: layout + typography
2. **Theme tokens only** (`shadcn/no-raw-colors`) — no palette colors, hex, or arbitrary colors.
3. **No arbitrary values** (`shadcn/no-arbitrary-values`) — use the scale (`p-3`, not `p-[13px]`).
4. **No inline styles in app code** (`shadcn/no-inline-styles`). Data-driven colors/widths go
   through `Swatch`, `SwatchPicker`, `Progress indicatorColor`, or chart fills (`ChartConfig`,
   Recharts `fill`/`<Cell fill>`).
5. **Only classes Tailwind can generate** (`shadcn/no-unknown-classes`) — no ad-hoc CSS classes.
6. **Static class strings on components** (`shadcn/require-static-classes`) — conditional styling
   goes through props/variants (`variant={active ? "default" : "ghost"}`), or `cn()` with literal
   strings on plain elements.

`components/ui/**` is exempt: components define their own look. When you add one:

```bash
bunx --bun shadcn@latest add <component>   # official registry, Radix; imports `cn` from "cn"
```

then give it the house style: `border-2 border-border`, token colors, `shadow-sm`/`shadow-md`,
`font-display` + `uppercase` for titles/buttons, `font-mono` + `uppercase tracking-wider` for
labels, `font-normal` on portalled content (sheets, menus, dialogs). Don't overwrite existing
components without re-applying these (`--overwrite` replaces the house style).

## 4. Patterns

- **Money**: always `<Money value currency tone? signed?>` — formats with `Intl` and blurs in
  privacy mode (`group-data-[private=true]/shell:blur-sm`); while amounts are hidden its digits also turn to dots
  (`Masked`, from `PrivacyHiddenContext`), so they leave the page text too. Quantities and other private figures use
  `PrivateFigure`; chart axes and tooltips mask theirs the same way. Portals do not inherit the shell's CSS
  ancestor: read-only amounts in a sheet need a live privacy boundary inside the portal, as in
  `CashFlowHistoryDetails` (`group/shell` + `data-private` from `useAdminUi().privacy.hidden`).
- **Forms**: Server Action + `useFormAction` (admin) → errors from the returned `FormState`,
  `aria-invalid` on the control, message in `FieldError`, focus moved to the first invalid field. Success
  closes the sheet, resets, and toasts the message; pass `undo` to add an "Undo" button (e.g. a new entry);
  a `data-stay` submit button keeps the sheet open to add another (keeping the date, currency, category and account). A sheet with any field changed (typed, picked or toggled) ignores
  clicks outside, and Escape or its close button ask before discarding.
- **Plain words on screen**: no status codes, internal names or raw ISO dates. Words shared across pages (Spending, No data,
  Value due, Balance due, entry kinds and statuses) come from `labels.ts` (`TERMS`, `entryKindLabel`, `entryStatusLabel`). Show saved sync errors through
  `plainSyncError`, dates through `dayLabel`/`dayRangeLabel`. A failing account's alert offers Reconnect, not just Sync.
- **Destructive actions**: confirm in `AlertDialog`; never `window.confirm`. Exception: cheap,
  fully reversible deletes (single cash-flow entries) run straight away with an "Undo" toast
  (`RowActions onRestore`), and Skip / Post on recurring items (Undo puts the entries and next date back). Undo
  toasts last 12 seconds and stay while hovered or focused; after a delete, focus moves to the next row.
- **Server filters** (History, Holdings, Earnings): `FilterLinks`, the active one lime with `aria-current`.
- **Errors**: `ErrorState`: a sentence, Try again, Go to Overview, and the error code behind a copy button;
  `app/admin/error.tsx` and `app/global-error.tsx` catch what the dashboard boundary can't.
- **Data credits**: "Crypto prices by CoinGecko · FX by Frankfurter" sits at the bottom of Portfolio, where
  those prices show in detail (CoinGecko's free API asks for it); the admin has no footer.
- **Toasts never show amounts** that weren't typed by the user — they aren't blurred by privacy mode.
- **One screen**: `/admin` (Overview) shows everything at once — net worth and the month's numbers
  (`KpiStrip`: the net-worth line covers the same span as the change beside it; desktop tiles carry `MiniBars`; phones show a compact net-worth
  hero, one recorded-month card, then a separate income estimate without mini charts),
  then categories, the month's activity, accounts, and 12-month cash-flow history.
  It renders its own `AdminHeader` (the month, its coverage badge, the Needs you bell, Sync,
  Add); other pages get the shared one from `Shell`. From `xl` (1280px) it fills exactly one
  viewport (`Shell` locks the height on `/admin`; under 800px tall it scrolls as a page) and each
  `Panel fill` scrolls inside; populated months keep Activity and the chart full-height, with
  categories above Accounts in the left column so chart headers cannot squeeze the plot away; the layout
  is the same every month, so nothing moves when the month changes. Below `xl` it
  stacks in DOM order: categories, Activity, accounts, history. Synced
  accounts, recurring items and AI filing do the data entry, so a new panel has to earn its place.
  It opens on the latest month with both income and spending (`openingMonth`), and says so next to the
  month; choosing a month keeps it in the URL, so this month stays one click away.
- **Fit at laptop size**: at 1440x900 every category and account shows without scrolling inside its panel (rows use dense `Item size="2xs"` and `Progress thin`); longer lists scroll with a visible scrollbar.
- **History reads first**: activity with account, type and word filters; imports and cost estimates live in sheets from the page header.
- **Say how sure a figure is**: recorded entries keep the rate from when they were recorded, while a total worked out at today's rate is labelled an estimate; with out-of-date sources, net worth reads "latest known" and "≈" with the exact sum in its detail; figures built on incomplete records are muted; nothing scheduled is a dash, not a zero.
- **Always visible navigation**: Overview, Portfolio, Recurring and Accounts are labelled links on
  every page: a rail from `lg`, a bottom bar below that. ⌘K is the fast way, never the only way. Accounts
  is the name everywhere (the route stays `/admin/connections`). There is no Settings page: categories and
  merchant rules live on `/admin/categories`, opened from the By category panel's Manage categories button
  (and ⌘K), with Budgets beside it on the Overview; backup, restore, Sign out everywhere and Log out sit in
  the account menu (`AccountMenu`: the rail's bottom on desktop, More on phones). Old `/admin/settings`
  links redirect to Categories. Every page has Add (in the header from `lg`; the bottom bar's raised centre
  item below it — the same element, never floating over figures), opening in
  place: the Overview preloads its data, other pages fetch it when opened (`AddEntryAnywhere`, and `NeedsYouAnywhere` for Needs you).
- **Quiet by default**: the headline tiles keep the hard border and offset shadow; panels are
  `Card variant="quiet"` (via `Panel fill`). Things that need a decision live behind the header's
  Needs you bell (a sheet): an account's alerts are grouped into one row (`groupAlerts`) with its fix
  in place (`SyncNowButton`, statement import) and a warning icon, not a badge per row; the Accounts
  panel shows no status badges: exclusions are persistent text beside the name, and statement balances
  carry their as-of dates and a stale marker. A month without full statement coverage gets a clear
  "Statement due" marker (`CoverageBadge`, with upload buttons; the same words as Accounts and the account rows), shown beside the month on
  desktop and in the recorded-month card on phones. Other panels use concise recorded-only context,
  not repeated provider paragraphs. Empty amounts are unknown (`—`), not zero; a net needs both sides, and charts keep
  unknown months as gaps (`dashboardMonth`). Rows show how the importer filed them as an icon
  (`filingNote`: AI, taught), not as text; inline pickers use `Button variant="subtle"`.
- **Variable income**: pay that changes with hours isn't scheduled or forecast. "Estimated income / mo"
  is each repeat payer's historical average plus active income schedules, with everyone's lowest and
  highest paid month as the estimated range (`typicalIncome`), not the selected month's actual earnings.
  Estimate/net-worth explanations use touch-accessible popovers. Cash-flow history has a read-only
  Details sheet as an alternative to hovering chart bars.
- **Filters**: Activity's type and category filters live in the URL but switch on the client
  (`useDashboardFilters`: `history.pushState`, so Back undoes them) because the month's entries are
  already on the page; month and search are links because they need new data. Activity's
  All/Spending/Income switch also decides which sections By category shows; a category only sets the category, so clearing it restores what was on. Choosing a month
  exits all-time search while keeping type/category. Search is labelled all months and offers an
  explicit return to the selected month. Empty states link to a month with records, not a blind prior month.
- **Adding entries**: manual entry is the exception. One `AddEntry` sheet in the Overview header
  (⌘K → Add expense/income opens it from anywhere via `?add=`) — don't build other add forms for
  cash flows. Changing just an entry's category goes through the row's `CategoryPicker`.
- **Write scope**: new entries still default to today; a date outside the viewed month gets a visible
  explanation. Budgets are category defaults for every month, and a month can set its own (`category_budgets`,
  the Budgets sheet's "Only <month>" view: blank uses the default, 0 means none that month); alerts use the month's own.
- **Net worth is everything**: synced accounts, statement balances and manual accounts (`holdings`), minus debts
  (`liabilities`), all managed on Accounts. Archived ones are left out; values entered by hand over 60 days ago are
  marked as due, like an old statement. A net needs both sides: the Net tile is a dash until every statement is in.
- **Returns leave transfers out**: Portfolio's Return (and each account card's) is the balance change minus imported
  deposits and withdrawals (Modified Dietz), so the cards add up to the total over the same 30 days. Coins moved in
  or out are valued at today's prices from the accounts' own balances; ones without a price make it "partial".
- **AI feedback** sits under the cash-flow chart on the Overview (`AiSummaryPanel`). It never scrolls: it takes the
  height its few lines need and the chart stretches into the rest of the right column; the answer is kept to a
  glance (a headline, up to three one-line points, two steps) to fit. It is written from totals only (`buildSummaryFacts`: no payees, descriptions or notes), saved in
  `ai_summaries`, refreshed by its button or by the daily cron when the facts' hash changed, and says how old it
  is. Its text quotes amounts, so all of it follows Hide amounts.
- **Goals** are a Portfolio view (`/admin/goals`): live measures (emergency fund in months of spending, net worth,
  cash, investments) or an amount entered by hand; unknown progress is a dash, never zero.
- **Accessibility**: every control has a label (`FieldLabel htmlFor` or `aria-label` on icon
  buttons); status text uses `role="status"`; don't remove focus rings. Panels have semantic headings
  and named regions. Category jumps move focus to Activity and respect reduced motion. Controlled
  row overlays and command dialogs restore the invoking control unless navigation took focus elsewhere.
  Mobile navigation stays visible; secondary utilities sit in More.
- **Dark mode**: never hard-code light/dark values in app code — tokens flip automatically.

## 5. Phones (below `lg`)

The phone UI was rebuilt for a Pixel 10 (412px) against §7's mobile score. Desktop keeps its tuned layout;
phone rules are scoped with `max-lg:` / `max-sm:` (or a phone version beside the desktop one with `lg:hidden`).

- **Frame**: a 56px sticky app bar on every page (title from `pageFrame()` in `nav.ts`, a back arrow on
  sub-pages; right side Needs you · Search · More). Bottom bar with Add as its raised centre item. More is a
  bottom sheet: Categories and rules, Tax estimate, Hide amounts and Dark theme (menu checkbox rows),
  backup and sign-out. Every page lights a parent tab: Portfolio's views → Portfolio, Categories → Overview,
  Bank activity → Accounts, Tax → Recurring.
- **Lime** has three jobs: the screen's primary action, the selected state (with an ink edge or a check —
  never lime alone), and one hero card per page. Page titles are ink type, never stickers.
- **Controls, one per job**: view switch = `ToggleGroup` (spacing 0) or `SegmentedLinks`, equal segments, a
  check on the chosen one; filters = chips (`FilterLinks`, `Button variant="chip"`) in one scrolling row, or a
  Filters sheet with removable chips; section tabs = `Button variant="tab"`; secondary action = `outline`,
  named for what it adds ("New goal"); text link = ink with an ink underline in light mode.
- **Grids**: a grid whose columns start at a breakpoint (`lg:grid-cols-5`) also sets `grid-cols-1` below it
  (`app/admin/phone-grids.test.ts`). An implicit column grows to fit the longest one-line text (a truncated
  name), and the whole page then scrolls sideways.
- **Spacing**: 16px page padding, 16px between cards, 16px card inset, 16px header → content, 4px title →
  subtitle. Hard offset shadows only on the hero, primary buttons and Add; none in dark mode on phones.
- **Type**: row titles and row amounts 15px (`text-row`, `type-amount`: Work Sans semibold, tabular, ink);
  meta 13px (`type-meta`); labels `type-eyebrow` (Work Sans 12px semibold capitals). No 11px mono capitals.
- **Money**: recorded money keeps centavos (entries, month totals, account balances); estimates and
  today's-price conversions are whole pesos (`Money whole`), "≈" only on headline estimates (`Money estimate`),
  never compact "K" figures on phones. Lists: `tone="flow"` (in green with +, out ink); `tone="pl"` for gains
  and losses only; `tone="muted"` for lines left out of totals. Deposits and transfers are ink, never green.
- **Lists**: a clean title (`displayTitle`; the raw text stays in the entry's sheet as "Bank description"),
  pesos first, meta "category · account"; a mark only when a row needs you ("Needs review"). Long feeds
  (History, Bank activity, search) are full-bleed with sticky day headers; previews stay in cards.
- **Sheets**: bottom sheets with Save pinned; Android Back closes the top sheet or dialog without leaving the
  page (`overlay-history.ts`); a trigger handed to an `asChild` sheet/popover trigger is built in a client
  component (a server-made one can arrive late in a large streamed page and the view fails to load).
- **Overview**: app bar "Overview"; hero "Net worth · today"; the month card is the month's own header (the
  "Choose month" button and ‹ ›), "so far" while statements are missing, and "See <month> so far" when the
  page opened on an earlier month; then lighter open sections: By category, an Activity preview (Search opens
  a focused field; "All activity"), Cash flow (income and spending rows on their own scales, partial months
  hatched), AI feedback (says when it was written and from what).
- **Charts** draw only what the data supports: straight lines between saved days, broken across gaps of a
  week or more, the real span named, no projection from a short or jumpy window, and no chart whose own
  caption says it's wrong (`chart-span.ts`).
- **Small print**: page help is the row that ends the page; card help is an `InfoNote variant="icon"` at
  the card's top right (44px), a popover from `sm` and a bottom sheet below.

## 6. Usability score

`bun run ux:score` reports how much of a hassle the admin is, out of 10, from numbers measured in the
real UI rather than marked by hand: actions per task against a budget (3), finding things (1.5),
reading load, wording and accessibility (contrast, visible focus, no raw values in sheets) (1.5), trust that the app
agrees with itself (1.5), forgiveness and feedback (1),
phone (1), speed (0.5). The overall score is the lower of that and an independent cold test
(`admin-usability.cold-test.json`): someone new to the admin trying its main jobs and rating it, because
the measured score alone once read 10/10 next to a tester's 6.5. Acceptance needs both at 9 or more, 70% in
every area, every task completable, and the data-trust guards: the month on show is visible and explained,
Hide amounts blurs everything, missing data never reads as zero.

`scripts/admin-usability-probe.js` measures a production build in BrowserOS neo and writes
`admin-usability.json` through `bun run ux:bridge` (re-run with the `/neo-admin-ux-score` task);
`scripts/admin-usability.ts` scores it. `scripts/admin-usability-cold-test.md` is the cold test's script. A measurement or cold test counts only for the source it was taken from, so any change to the admin
marks the score STALE until it is done again. `admin-usability.baseline.json` is the first measurement,
taken before the improvements. The probe never finishes a write on live data. Its `recovery-picker` (a picker-only
change still asks before discarding; focus survives a closed sheet) and `access` sections feed the newer checks: a
measurement without them, or one missing a page or task, scores those as failed and lists them under Blockers.

It measures effort and wording, not feelings: it can't replace real-device testing or your own opinion.

`ux-scorecard.json` (`bun run ux:trust`) is the older hand-recorded council review of data clarity and
accessibility, kept for its evidence. Its build-specific notes predate the visible navigation.

## 7. Mobile score (Pixel 10)

`bun run ux:mobile` scores the admin on a phone out of 10, and the overall is the lower of two halves:

- **Measured** — `bun run ux:mobile:probe -- --base=<admin>` drives the real UI in an emulated Pixel 10
  (412x915, 2.625 DPR, touch) and writes `mobile-ux.json`: layout (sideways scroll, clipped tables, wrapped
  controls, overlaps), touch (≥ 44/48px targets, crowding, sheet ergonomics), readability (text under 12px,
  mono prose, contrast in light and dark), visual calm (hard shadows and boxes per screen, where content starts,
  bar height), 15 phone tasks against tap budgets plus checks (Back closes a sheet, focus returns, half-filled
  sheets survive a tap outside), and stability/speed (layout shift; tab switches, production builds only).
  It never writes data. `--pages=…` runs a quick partial check without touching `mobile-ux.json`.
- **Judged** — a panel of five independent judges (fresh agents or people, never the ones who made the
  change) rates the probe's screenshots with `scripts/mobile-ux-judge.md`; `--record-panel=<dir>` writes
  `mobile-ux.panel.json`. The median counts and one judge under 8 blocks acceptance. One panel per source.

Acceptance needs both at 9 or more, every measured area at 70%, and a production measurement. Screenshots
go to `.mobile-ux/`; they, `mobile-ux.json` and `mobile-ux.panel.json` stay local (git-ignored: they describe real
finances). It measures and samples opinions; it can't replace
using the app on the phone.
