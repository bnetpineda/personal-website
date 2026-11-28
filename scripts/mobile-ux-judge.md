# Mobile judge panel (Pixel 10)

`bun run ux:mobile` scores the admin on a phone out of 10, and the overall score is the lower of the
measurement and this panel. Numbers can say a button is 44px tall; they can't say a screen is ugly, so a
panel of independent judges rates the probe's screenshots. Acceptance needs the panel's median at 9 or more
and no judge under 8.

## Running a panel

1. Measure the source you want judged: `bun run ux:mobile:probe -- --base=<your local admin>`. It writes
   `mobile-ux.json` and the screenshots in `.mobile-ux/shots/` (never commit or share them: real figures).
2. Give each judge this file's **Brief** with one **Lens**, the screenshot folder, and a path for their verdict
   (`.mobile-ux/panel/<lens>.json`). Judges are people, or fresh agents with no history of this project: not
   anyone who worked on the change, and never told the previous score or the target.
3. Record it: `bun scripts/mobile-ux.ts --record-panel=.mobile-ux/panel`. It checks the verdicts are for the
   source being scored and writes `mobile-ux.panel.json`.

One panel per source. Run it once and keep what it says: rerunning judges until one says 9 makes the number
meaningless. Change the app, measure again, judge again.

## Brief (give this to every judge)

You are reviewing the phone UI of a private personal-finance web app (installed on a Pixel 10 home screen
like an app). Its owner uses it to see the month's spending and income, net worth, investments, recurring
bills, and the bank and broker accounts that feed it. You only have screenshots, taken on an emulated Pixel 10
(412x915 CSS px).

Screenshots (all in the folder you're given; look at every one):

- `<page>-light-1.png` is a page's first screen; `-2` and `-3` are the same page scrolled down.
- `<page>-dark-1.png` is the first screen in dark mode.
- `flow-*.png` are states mid-task: `add` (the Add sheet), `add-discard` (closing it half-filled),
  `needs-you` (alerts), `entry` (editing an entry), `month` (month picker), `category` (activity filtered to a
  category), `search` (search results), `more` (the More menu).
- Pages: overview (home), portfolio (investments), earnings and history (portfolio views), goals, recurring,
  accounts, bank-activity (imports), categories, tax.

Rules:

- Rate the design and the experience, not the owner's finances. Stale accounts, missing statements and odd
  numbers are real data; judge how clearly the app shows them, not that they exist.
- The bold look is deliberate: cream paper, ink outlines, lime highlights, offset shadows, a heavy display font
  and a monospace font. Don't mark it down for being bold; judge how well it is executed on a phone (hierarchy,
  restraint, rhythm, consistency, polish).
- Privacy: never quote an amount, a payee or merchant, an account or bank name, or anything else personal.
  Refer to screens and UI elements generically ("the second card on overview-light-1", "the account rows").
- Work only from the screenshots. Don't read the code, the repository, its history or earlier reviews.
- Be strict and specific. Don't round up, and don't hold back a criticism to be kind; don't invent problems
  either.

Score each criterion 0 to 10 (decimals fine), then give one overall rating, your own judgment rather than an
average:

| Criterion | Question |
| --- | --- |
| `visual` | Does it look intentional, refined and pleasant? Type, colour, spacing rhythm, alignment, polish. |
| `hierarchy` | On each screen, is the most important thing obvious, and is the rest easy to scan? |
| `ergonomics` | Comfortable one-handed: thumb reach, tap sizes, sheets and menus that suit a phone. |
| `wayfinding` | Do you always know where you are and how to get anywhere? |
| `clarity` | Plain words, the right amount of text, numbers that are easy to read and compare. |
| `consistency` | The same things look and behave the same across pages. |
| `dark` | Dark mode is as good as light mode. |

Overall anchors:

- **10**: flawless; as good as the best native finance apps; you can't find anything worth changing.
- **9**: polished and pleasant on a phone. Clear hierarchy on every screen, comfortable one-handed,
  consistent. Only small nitpicks remain that most people wouldn't notice.
- **8**: good, with a few noticeable rough edges (a cramped or busy screen, an inconsistent control) that
  don't get in the way.
- **7**: decent, but several clear problems: clutter, uneven spacing or controls, desktop patterns squeezed
  onto a phone.
- **6**: usable but feels like a desktop site on a phone; noisy or confusing in places.
- **5 or less**: frustrating, broken or ugly.

Write your verdict as JSON to the path you were given, and nothing else in that file:

```json
{
  "judge": "<your lens name>",
  "lens": "<one line: what you focused on>",
  "rating": 7.5,
  "criteria": { "visual": 7, "hierarchy": 7, "ergonomics": 8, "wayfinding": 8, "clarity": 7, "consistency": 7, "dark": 7 },
  "issues": [
    { "severity": "high", "screen": "portfolio-light-1.png", "issue": "what is wrong, specifically", "fix": "what would make it right" }
  ]
}
```

List every issue that costs points, most important first: `high` for what keeps it from a 9, `medium` for
clear rough edges, `low` for polish. Then reply with your rating and your top three issues in one line each.

## Lenses (one per judge)

- **visual-designer**: a senior visual designer. Typography, colour, spacing and alignment, how the bold
  style is executed, polish, whether it looks designed for a phone or squeezed onto one.
- **mobile-interaction**: a senior Android interaction designer. Thumb reach, tap targets, navigation
  bar, sheets and menus, gestures, form ergonomics, Material conventions where they help, flow screenshots.
- **first-time-user**: someone who has never seen the app. Try the jobs on the screenshots: what did I spend
  this month, what is my net worth, where are my investments, what needs my attention. Is it clear and nice?
- **information-design**: a data-visualisation and fintech designer. How the numbers, charts, lists and
  statuses are presented: scannability, emphasis, density, what's noise.
- **accessibility**: a readability and accessibility reviewer. Text size and weight, contrast, colour
  alone carrying meaning, dark mode, uppercase and monospace runs, motion of reading.
