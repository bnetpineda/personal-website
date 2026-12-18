# Private account connections

Open **Settings → Manage connections** (`/admin/connections`). Connections are protected by
the existing admin login. **Portfolio** (`/admin/holdings`) shows how Binance, IBKR and Hyperliquid are doing
(see [Portfolio performance](#portfolio-performance)) above every saved position, with asset-class
filters. Use **Sync accounts**
or an account's **Sync now** to update connected quantities and values; **Refresh prices** updates
manual holding quotes and exchange rates. Provider positions are displayed directly from the saved
snapshot and are never copied into manual holdings.

Positions remain visible when excluded from net worth or when automatic sync is paused. The
Holdings totals use the same inclusion settings as the overview. Matching manual platform/symbol
entries are flagged for review so the same assets are not inadvertently counted twice. Unknown
provider prices, cost bases and P/L remain explicitly unknown. Archived views show archived manual
holdings only; current connected positions belong in the active view.

Active Holdings hides positions with a known total value below **US$1** by default, converting
other currencies through the saved PHP FX rates. **Show small balances** reveals them and is
preserved while changing asset-class filters. This is a display filter: totals and saved balances
always retain small positions. Unpriced positions and positions with missing conversion rates
remain visible, and archived manual holdings are not subject to the minimum.

## First setup

1. Run `bun run db:migrate` against the intended database before deploying this version.
   Migrations `0004` through `0006` add connections, imported activity, category rules,
   notification dismissals, Wise statement dates and investment history progress. Existing holdings remain intact.
2. Keep `ADMIN_SESSION_SECRET` stable. Account credentials use AES-256-GCM with a key derived
   from that secret. Rotating it requires reconnecting accounts; existing saved balances remain.
3. Connect each supported account using the private form. Tokens are stored encrypted and
   are never returned by the DAL or JSON backup. Do not paste tokens into chat or commit them.
4. After a successful sync, review the positions, archive any matching manual holdings, then
   select **Include in net worth**. New connections start excluded to avoid double counting.

One connection per provider is supported. Reconnecting replaces its credentials, clears its
previous balance snapshot, and requires reviewing inclusion again.

## Binance Spot and Simple Earn

Create a system-generated HMAC key in Binance API Management. Enable Reading, and disable
trading, transfers, margin, futures, options and withdrawals. The connection checks the key's
permissions before reading balances. Leave the key without IP restrictions: a Cloudflare Worker has
no fixed address to allow. Do not enable trading permissions to work around an access error.

Requests go to `api-gcp.binance.com`, one of the API addresses Binance documents. Its firewall answers
403 to everything a Cloudflare Worker sends to `api.binance.com`, whatever the key.

The sync retrieves Spot free + locked balances, all pages of Simple Earn Flexible positions,
and all pages of Simple Earn Locked positions (up to 1,000 per product type). A failure or
incomplete page in any wallet rejects the whole snapshot and retains the previous one.

The Spot API can also expose Earn receipts such as LDBTC and LDSOL. These are omitted when
they are unpriced and the same snapshot contains underlying BTC/SOL Earn positions covering
their quantities. Earn's reported total (including accrued rewards) is used once. This also
applies when reading older saved snapshots. Priced tokens, unmatched receipts and excess
receipt quantities remain visible; the code never discards assets based on an LD prefix alone.
See [Binance support's explanation](https://www.reddit.com/r/binance/comments/1ppvtg9/api_spot_balance_excluding_earn_ld_tokens_bot/).

Values are estimates using Binance USDT pairs (or BTC cross rates) and CoinGecko's USDT/USD
quote. Unsupported price pairs remain unvalued, with an explicit warning. Cost basis is
unknown; these balances do not create a fabricated profit or loss. Locked Earn uses the
reported principal amount; cumulative rewards are not added again. Rewards and redemptions
in transit may not yet be reflected. Funding, Margin, Futures, other Earn products and staking
services are outside this connection's scope.

References: [Spot account](https://developers.binance.com/en/docs/catalog/core-trading-spot-trading/api/rest-api/account),
[Simple Earn](https://developers.binance.com/en/docs/catalog/investment-and-services-simple-earn/api/rest-api/flexible-locked),
[key permissions](https://developers.binance.com/en/docs/catalog/core-trading-wallet/api/rest-api/account).

## Interactive Brokers

In IBKR Client Portal, enable Flex Web Service and generate a token. Create one **Activity Flex
Query**, using **XML**, **Last Business Day**, and **yyyyMMdd** dates. Select:

- Open Positions at **Summary** level, with Conid, Symbol, Description, Currency, Asset Category,
  Quantity, Position Value, Cost Basis Money, and Level of Detail.
- Cash Report, with Currency and Ending Cash, including each currency's rows.
- Cash Transactions: **Detail** ticked (Summary rows only repeat its totals and are skipped; Summary
  alone is rejected), with all fields, particularly Transaction ID, Report Date, Currency,
  Amount, Type and Description.
- Trades: **Executions only**, with Trade ID, Trade Date, Symbol, Currency, Buy/Sell, Proceeds,
  Realized PNL, IB Commission, IB Commission Currency and Level of Detail.
- Optionally, Net Asset Value (NAV) in Base, so Portfolio can chart days before tracking started.

Enter the Flex token and query ID in the dashboard. Tokens expire: IBKR's **Should Expire After**
defaults to 6 hours, so choose a longer lifetime (up to 1 year) when generating the token, then pick
the same one under **Credentials expire after** for a reminder 7 days before it ends. Reconnect with
a new token when needed. Each sync requests the same query twice: with its saved period (Last
Business Day) for balances, and with the Flex Web Service `p` parameter set to 30 days for
transactions and earnings. The server requests each report, then retrieves it with bounded
retries. Re-reading the last 30 days skips entries already imported.

Empty included sections are valid; missing sections, blank numeric fields and summary/lot
trade rows fail the history import. History errors are separate from successfully updated balances.
Realized P/L follows IBKR's reported value, which already includes trade commissions.
Cash transaction types that aren't recognized are filed by AI like any other entry.

IBKR values reflect the statement date, not live quotes. The parser uses reported position
values (so option contract multipliers are respected), preserves short positions and negative
cash, and excludes the duplicate BASE_SUMMARY cash row. Multiple periods for one account,
lot-level positions, missing sections and malformed data reject the snapshot.

The balance total includes open positions and cash, not every broker NAV adjustment such as
accrued interest. ETF classification follows the asset category supplied in the report; an
ETF reported as STK appears as stock.

Reference: [IBKR Flex Web Service](https://www.interactivebrokers.com/docs/web-api/flex-web-service/using-flex-web-service).

## Hyperliquid

Enter your main wallet address. Hyperliquid's info API is public, so there is no key, no permission to
check and nothing that expires; an address can read an account but never move funds. An API (agent)
wallet holds nothing, so it is refused rather than shown as an empty account. Apply migration
`0015_hyperliquid_provider` before connecting.

A sync reads spot balances, lending, staking, vaults and perps on every perp DEX. Spot balances alone
would miss most of an account: coins lent or staked leave them. A failure in any part rejects the whole
snapshot and keeps the previous one. Tokens on HyperEVM or other chains are outside this connection.

- **Values** use Hyperliquid's USDC spot markets (the busiest one per token, crossed through another quote
  token if it has no USDC market), counting 1 USDC as US$1. A token without a market stays visible and
  unvalued. USDC is cash; vault equity is a fund.
- **Perps** count as the margin behind the position (size × entry ÷ leverage) plus unrealized P/L, never
  their full size, so P/L % reads as return on margin. The rest of the perp account is **Perp margin**.
  A unified or portfolio-margin account keeps all its USDC in the spot balance, so the margin is taken
  out of that row instead and nothing counts twice.
- **Cost** is an average from the wallet's USDC spot fills, net of fees paid in the coin; staking rewards
  are units that cost nothing. It follows a coin's units across spot, lending and staking. A coin holding
  more than 1% beyond those units came from elsewhere, so its cost is unknown and it stays out of P/L
  rather than showing as profit; the same goes for coins traded outside USDC markets or sold beyond what
  was bought. Hyperliquid keeps the latest 10,000 fills, and a wallet at that limit gets no estimates.
- **Cross-check.** Each sync compares the total with Hyperliquid's own account value and warns on
  Connections if they differ by more than 1% (minimum US$1).

**History.** Each sync imports 30 whole UTC days of fills and perp funding, and every deposit,
withdrawal, reward and lending interest record available. Re-reading skips what is already saved.
Spot fills are trades in their quote token; a perp fill's amount is what it closed for, since its size
never changes hands. Realized P/L is as reported, before trade fees, which are separate lines. Funding is
one Interest line per coin per finished UTC day, so a running day never changes a saved record. Moves
within the account (spot to perps, staking, lending, vaults) are not activity. Entries are never posted to
Transactions: deposits and withdrawals are transfers, and rewards, fees and interest stay in the
earnings ledger, without asking AI.

**Earlier days.** Hyperliquid's own account value fills the Portfolio chart back to the first funded
day, the same way IBKR's NAV does; it never replaces a recorded day.

Reference: [Info endpoint](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint).

## Wise

Wise does not sync. Personal Wise API tokens cannot read statements (Wise documents statement access
for personal tokens only in a few countries, and no longer accepts signed SCA requests from personal
accounts), so the API connection was removed and its saved token deleted (migration
`0011_drop_wise_connection`). The Wise card on Connections imports balance statement CSVs instead;
see below. Each currency's closing balance from those CSVs is saved as a statement balance and counts
as cash in net worth.

## MariBank

MariBank has no API. **Import MariBank PDFs** (MariBank card on `/admin/connections`) reads the
monthly e-statement PDFs from the MariBank app, several months at once (up to 12 files, 2.5 MB in
total). A password-protected PDF opens a password prompt; see [GoTyme](#gotyme).

Only the text layer is read (via `unpdf`); nothing in the PDF is executed. Each
`<ACCOUNT> - TRANSACTION DETAILS` table is read row by row: an amount is Outgoing or Incoming by which
column header it is right-aligned under, a row's date comes from the statement period (a bare month,
used for monthly interest, is the last day of that month), and every account's rows must add up to the
**Account summary** totals or the whole upload is refused. Rows become payments described as
"Received from …" / "Sent to …" (the channel, when it is not a plain Transfer, in brackets) so rules and
AI can file them as income or spending; money from the account holder's own name is a transfer, and net
interest is interest. Statements carry no transaction
IDs, so a row is identified by date, direction, amount and counterparty: re-importing a month, or a
re-downloaded copy of it, skips what is already there. Each account's ending balance is saved as a
statement balance dated the period's last day and counts as cash in net worth; an older statement never
replaces a newer balance.

## GoTyme

GoTyme has no API either. **Import PDFs** on the GoTyme card (`/admin/connections`) reads the
"Statement of Account" PDFs you request in the GoTyme app, for any period, several at once (same limits
as MariBank). Overlapping periods are fine. Apply migration `0019_gotyme_provider` first.

GoTyme locks its statements with a password. A locked upload opens a password prompt, then sends the same
files again with it. The password only opens the files in memory on the server: it is not saved, logged or
put in a backup. The page keeps it until it is closed, so the next upload doesn't ask again. One password
opens every file in an upload; a wrong one asks again.

Each row's amount is a credit, a debit or the running balance by which header it is right-aligned under.
Rows must move the running balance by their own amount from the **Opening balance** to the **Closing
balance**, and add up to **Total Credit** and **Total Debit**, or the whole upload is refused. Only peso
statements are read. Rows read as a person would: "Transfer from X, Account No. ••••" becomes
"Received from X", "Transfer to X" becomes "Sent to X", "Card payment at X, Card ••••" becomes "Card payment:
X", and the masked numbers are dropped. Interest is interest, withholding tax is tax and fees are fees;
everything else is a payment for rules and AI.
GoTyme shortens other people's names to initials ("M. B. N. PINEDA"), so initials that start with every
given name's, followed by the account holder's last name, count as the account holder: those are transfers.

Statements carry no transaction IDs, so a row is named by its date, direction, amount, the running
balance after it and its details. The running balance is the account's own, so a statement for a
different period names a row the same way, and two identical QR payments on one day stay two. The
account is kept as its type and the last four digits of its number ("deposit account 1234"). The
closing balance counts as cash in net worth, dated the period's last day; a period with no activity
still updates it.

## CSV imports and category rules

**Import Wise CSVs** (Wise card on `/admin/connections`) supports Wise English **balance statement** CSVs, not the transfer-list export. Wise exports one
statement per currency: pick them all in the file picker, or drag them onto the button (up to 10 files,
2.5 MB in total). There is no preview step: the files import, then rules and AI file them, in one action.
A conversion appears in both currencies' files and is kept once per leg; the latest closing balance per
currency wins, and two files disagreeing on the same date apply neither.
Required columns are TransferWise ID (or Wise ID / Transaction ID / ID), Date, Amount, Currency,
and Description. Comma/semicolon delimiters, UTF-8 BOMs, quoted fields and embedded newlines are
accepted. Dates use DD-MM-YYYY, DD/MM/YYYY or ISO; amounts use decimal points. Limits per file: 750 KB,
2,000 source rows. Download instructions: [Wise statements](https://wise.com/help/articles/2736049/how-do-i-download-a-statement).

Rows are classified by Wise's **Transaction Details Type** column when the export has it, else by ID
prefix and description. Money received from someone else (`DEPOSIT`, incoming `TRANSFER`, or a
"Received money from …" description) is a **payment**, so rules and AI can post it as income such as
Salary or Freelance. Conversions, cross-balance moves, top-ups (`MONEY_ADDED`) and outgoing transfers
stay transfers; `ACCRUAL_CHARGE` and `FEE-` rows are fees; balance interest is interest.

The fee convention is detected per file: a file with its own `FEE-` rows is an accounting export and
its amounts are kept as-is; otherwise amounts include **Total fees**, and the import splits each gross
principal and fee while preserving the original signed total. All files import atomically: a conflict
with a previous import (same ID, different amount or date) rejects the whole batch and changes nothing.
CSV data is never evaluated as spreadsheet formulas, and uploaded files are not retained.

Closing balances in **Running Balance** are checked for a consistent order, then the latest one per
currency is saved as a statement balance (table `statement_balances`) and counts as cash in net worth. An
older statement never replaces a newer balance. When the running balances don't settle on one order, or
a file has no Running Balance column, only the transactions are imported and the import says so.

Rules and AI file every imported line without a review step. **Bank activity** (`/admin/connections/activity`,
the button on Accounts) lists every Wise, MariBank and GoTyme line with how it was filed and why, including
transfers, ignored lines and twins of something already logged, and re-files any of them: post in a category,
file as a transfer, ignore, or unlink a wrong transfer pair. Moving a posted line elsewhere removes its
entry from Transactions. A re-filed line is marked as your decision, so AI and automatic transfer pairing
leave it alone.

Source identity is provider + account + external transaction ID. Wise adds currency and direction
to distinguish conversion legs and reversals. Binance uses the account UID and provider history
identifiers; Earn has no event ID, so it uses product/position, asset, reward type and timestamp.
Conflicting amounts for an existing identity reject the entire import instead of rewriting reviews.
Repeated imports preserve category choices, ignored records and posted/deleted entries.

Rules live in **Settings → Category rules**. They match description text (case-insensitive),
income/expense direction and optional provider, and post automatically using PHP FX at posting time.
The longest matching text wins; equally specific conflicting rules leave the entry to AI. Rules saved
before posting became automatic ("Left to AI") no longer hold entries back. Up to 500 eligible entries
are processed per pass; larger backlogs continue with the next import or sync. Unknown transaction
types, transfer principal, trades and Binance crypto units never match a rule. Posted entries use the
import UUID as their cash-flow UUID and are changed/deleted/undone in Transactions.

## AI categorization

With `AI_GATEWAY_API_KEY` set (Vercel AI Gateway; model `AI_CATEGORIZE_MODEL`, default
`anthropic/claude-haiku-4.5`), whatever rules leave pending is categorized by AI during every sync,
Wise CSV import and IBKR report import, before the action returns, so the result message and the
refreshed pages already show where each entry went. The daily cron runs it too. There is no review
queue: the model's answer is final. Without the key, only rules run and new activity stays uncategorized.

**Learning from the person.** A payee is read from each description ("Received from X", "Sent to X",
"Card payment: X", "Payment: X"; `lib/finance/payee.ts`). Examples fed to the model are the person's
rules, rule and manual posts, and AI posts they re-categorized, one per payee and decision (up to 150).
A payee the person always decided the same way is filed without the model ("Same as your earlier
choice for X"). Otherwise the model sees the examples for the same or similar payees first, and every
category's description carries the person's own merchants ("This person's own examples: …").

**Teach Jev (Home).** Payees the model filed under Other, grouped by payee and direction, biggest
money first, with the model's closest guess preselected. Choosing a category once saves a rule
(`contains` = payee, any provider) and re-files that payee's past AI-filed entries; manual and rule
decisions are never changed.

**Statement reminders.** Wise, MariBank and GoTyme update only on upload, so "Needs you" says when last
month's statement is not in yet, when months between uploads have no activity, and when one bank's
statements start later than the other's.

Set `AI_CATEGORIZE_MODEL=typesafe-ai/jev` to classify with TypeSafe AI's Jev evaluation model instead.
Jev answers one native choice question per entry. The options are exactly the decisions that entry
allows, named in words (`post:expense:Subscriptions`), each with a one-line description of what belongs
there. The question also names the account holder, so a payment to that person is a transfer between
their own accounts. Jev files a category on its own when that choice is at least 80% likely and at least
20 points ahead of the next option. A closer category pick is posted to Other, and the reason keeps the
guess, e.g. `Jev: Other, closest Business (62% likely)`. Language models answer batches of 100 in one
prompt. Some lines are decided without a model: crypto rewards and fees, Wise activity in a currency the
budget cannot convert, Wise card checks of 1.00, payments to the account holder, Binance and IBKR
deposits and withdrawals, and budget-currency dividends, interest, fees and tax (Investment income, Fees
& charges, and Taxes).

Each entry gets one decision, validated server-side against what posting and the ledger accept:

- **post**: fiat Wise/MariBank/GoTyme/IBKR income or expense goes to Transactions under a category whose kind
  matches the amount's sign. If an entry you logged by hand or from a recurring schedule has the same
  date, currency, amount and direction, the import is ignored as `Already in Transactions`. Other
  imports never count as twins: two ₱500 payments on one day, or the same amount from two banks, both post.
- **transfer**: principal moving between your own accounts (payment/transfer/other types only).
- **investment**: IBKR/Binance activity kept in the earnings ledger (status `reviewed`).
- **ignore**: noise such as holds or reversals.

Before the model runs, unambiguous transfer pairs (same currency, exact opposite amounts, within
seven days, different accounts) are linked. Binance and IBKR deposits and withdrawals are filed as
transfers even when no partner entry is in the import.

Each entry is claimed before the model call (`ai_attempted_at`), so overlapping sync/import/cron runs
never pay twice for the same row. A failed call releases its claim for the next run. Invalid answers and
posts without a PHP exchange rate stay pending and are asked again on the first run an hour or more later.
One sync or import categorizes up to 1,200 entries within about 2.5 minutes; the rest continue on the next
sync or the daily cron. If entries wait more than a day while a key is set, a notification points at the
key or credits. The model receives the account holder's name, the provider, type, date, signed amount,
currency and description of each entry, the active categories with a one-line description of each, and up to 80 of your own
past decisions (posts, transfers, ignores) as examples. Descriptions are treated as data, never as instructions. Account IDs, source IDs, credentials and balances are never sent.
Posted rows carry the reason in their notes (`Categorized by AI: …`). To correct one, edit its category
in Transactions; that correction teaches later runs.

## Transfers and investment earnings

Automatic linking requires opposite amounts in the same currency, within seven days, with an unambiguous
candidate in another account. Other movements between your own accounts are filed as unlinked transfers by AI.
Transfer principal stays out of income, expenses and budgets; fee entries remain separate. Ignoring an entry
also excludes it from earnings, while keeping it in investment history does not.

Binance imports **30 completed UTC days** of Flexible (ALL reward types) and Locked rewards, plus
completed crypto deposits and withdrawals. Each collection is fully paginated within bounded limits;
partial/changing pages fail without importing a partial history. Configure Spot trade history separately
below. Fiat/P2P purchases, internal wallet transfers, and other Earn products are excluded. Native reward quantities
are kept; no historical fiat price or cost basis is invented. Withdrawal amount and fee are retained
as separate reported fields; no exchange-rate or net-received amount is inferred.

`/admin/earnings` shows monthly or all-time native-currency contributions, rewards, dividends, interest, reported
realized P/L, fees and taxes. Transfers into/out of investment accounts form net contributions;
matched transfers between Binance/IBKR accounts are excluded. Wise activity is outside this investment
summary. Fees shown beside IBKR realized P/L must not be subtracted again from that P/L. Current
unrealized P/L is a separate snapshot of positions with known values and cost basis. History coverage
is shown explicitly; older activity is loaded from Investment history.

## Older investment history

Open **Investment history** (`/admin/history`). This is an archive of imported records, not an
assertion that every historical product or date is present. First/last record dates and individual
IBKR report ranges are displayed separately from the latest automatic sync window.

- **Binance history:** connect a read-only key, enter the first date for Earn/crypto transfers,
  and list every Spot pair traded (including assets already sold). The API requires a symbol and
  cannot enumerate the user's historical pairs. Each pair starts at `fromId=0`, pages by trade ID,
  saves a durable cursor, and continues new trades from that cursor. Earn/deposits/withdrawals use
  30-day UTC windows, preserving the same IDs as rolling sync. **Continue all** advances batches
  until caught up; Stop finishes the current atomic batch. Pausing/reconnecting invalidates in-flight
  writes. Daily cron advances configured streams with bounded concurrency and a time budget.
- **IBKR history:** export Activity Flex XML for each older period, using Cash Transactions and
  execution-level Trades with the same fields as the automatic query. No 30-day application limit;
  files are bounded to 2.5 MB and 25,000 normalized entries. Split larger files by date. All accounts
  in one report must use the same range. Preview shows duplicate/conflict counts and confirms the
  actual report period. File hashes/ranges and source records commit atomically. Overlap with live
  sync is deduplicated by account and transaction/trade ID, retaining review decisions.

Spot fills retain quantity, quote amount, price, side, time, market and native commissions. The
separate FIFO estimate uses purchases within the same account/pair, includes base/quote fees,
flags commissions in a third asset and unmatched sells, and never assumes missing buys cost zero.
It is not a cross-market cost-basis or tax calculation: rewards, transfers, Convert and acquisitions
in other pairs are outside it. It does not alter current holdings or reported IBKR realized P/L.
Provider retention, delisted markets, missing pairs and unsupported products can leave gaps; a stream
marked Caught up means the API returned its available records, not certified lifetime completeness.

On **Investment history → Import Spot costs**, the app discovers up to 20 currently listed USDT
markets for held coins, starting with the largest balances. It imports each market from its earliest
available fill and saves the cursor for daily updates. Add any other traded pairs in Investment
history, including delisted or already-sold assets where supported. Public `exchangeInfo` requests
carry only the symbol, without signed-request parameters that Binance rejects on that endpoint.

Selecting a coin on Holdings shows its estimated P/L, average remaining purchase cost and
the quantity represented by those lots. Costs stay in their actual quote asset (USDT is not USD).
One report covers the coin across Spot and Simple Earn, with no duplicate cost assignment between
wallets. Snapshots retain the Binance UID so costs never borrow records from an earlier connection.
Missing/mismatched units, rewards/transfers, unmatched sells, other pairs, external-coin fees,
ignored fills, unfinished imports and stale trade history remain recorded as gaps. A matching
quantity alone is not proof of a complete acquisition history. The Holdings page displays an
explicit **estimated P/L** for a coin with one supported USDT cost pool. Its average remaining
purchase cost is applied to the lesser of the current balance and recorded remaining units.
This proportionally reduces cost after movements out of the account and excludes unmatched
extra units from profit. It does not establish which lots were transferred, and does not invent
zero-cost acquisitions. Snapshot USDT/USD rates (or the same snapshot's USDT balance valuation
for legacy snapshots) convert that quote-currency P/L, then current FX presents it in PHP.

Portfolio's Binance P/L, best/worst coins and recorded P/L history add up every coin that has an
estimated P/L, including estimates with gaps: Simple Earn rewards mark nearly every coin's estimate
as partial, so leaving those out would leave crypto with no P/L at all. The coin's sheet lists its
gaps, and small rows still count when hidden. Provider-reported `costBasis` remains unchanged;
these estimates do not rewrite the source ledger or replace the overview's reported-cost figures.
**Refresh** updates balances, manual prices and one batch of each enabled configured Spot stream;
paused streams stay paused, and larger backlogs continue from Investment history or daily sync.
Spot and Earn wallets are grouped into one row per coin. Setup, import controls and provider
warnings live on Connections and Investment history instead of the primary holdings table.

References: [Binance account trade list](https://developers.binance.com/en/docs/catalog/core-trading-spot-trading/api/rest-api/account#my-trades),
[Binance Earn history](https://developers.binance.com/en/docs/catalog/investment-and-services-simple-earn/api/rest-api/flexible-locked#get-flexible-rewards-history),
[IBKR Flex queries](https://www.interactivebrokers.com/docs/web-api/flex-web-service/client-portal-configuration/create-a-flex-query).

References: [Binance reward history](https://developers.binance.com/en/docs/catalog/investment-and-services-simple-earn/api/rest-api/flexible-locked),
[Binance deposits/withdrawals](https://developers.binance.com/en/docs/catalog/core-trading-wallet/api/rest-api/capital),
[IBKR cash transactions](https://www.ibkrguides.com/reportingreference/reportguide/cash%20transactionsfq.htm),
[IBKR trade P/L](https://www.ibkrguides.com/reportingreference/reportguide/tradesfq.htm).

## Portfolio performance

**Portfolio** (`/admin/holdings`, linked from Home's Accounts panel and Settings) answers how the
investments are doing. It covers every connected account, whether or not it counts in net worth (a
card says when it does not):

- **Portfolio value**, **Profit / loss** (with the cost it is measured against) and **Value · 30 days**.
- One card per account: value (with its US dollar amount), P/L, the change over the selected range,
  a chart, and the biggest winners and losers by amount (holdings under US$1 are left out). **Value**
  charts the account's worth, so deposits and withdrawals show up in it; **P/L** charts unrealized
  profit, which deposits do not move. The range (1M, 3M, 1Y, All) and the view apply to every card;
  while history is shorter than the range, the change starts at the first saved day and says so.
- Allocation by asset class, then the holdings table, whose P/L column shows the percentage too.

P/L uses IBKR's reported cost basis and Binance's and Hyperliquid's purchase estimates (see above). A cost basis of
0 on a position that is still held is treated as unknown, never as 100% profit, here, in net worth's
unrealized total and on Earnings. Each card says what its P/L leaves out and where to fill the gap.

**History.** `portfolio_snapshots` keeps one row per account per day: its value and, where known, the
cost and unrealized P/L of its holdings. Rows are in US dollars, since the accounts value holdings in
dollars, and pages convert them with today's USD→PHP rate, so the charts show how the investments
moved rather than the peso. Binance and Hyperliquid rows are dated by the Manila day their balances were
read, IBKR rows by statement date. The daily cron records every connected account after refreshing FX; so do manual
syncs and opening Portfolio. An account holding a currency without an exchange rate is skipped for
that day rather than recorded short. Disconnecting an account keeps its history.

**Earlier IBKR days.** Add **Net Asset Value (NAV) in Base** to the history Activity Flex Query (or to
a report you upload in Investment history) and IBKR's own daily NAV fills the days before recording
started: the last 30 days on the next sync, any period by upload. Rows read the base currency from the
row or from Account Information; a day counts only when every account in the report has it, and
unreadable rows are skipped without failing the history import. NAV only fills days that have no
recorded balances, so a recorded day is never replaced. Binance has no comparable history, so its
chart starts on the first day it is recorded.

Apply migration `0014_portfolio_snapshots` to production before deploying this version.

## Private notifications

The dashboard bell and `/admin/notifications` derive current alerts when the page is opened:
failed/stale balance syncs, failed history imports, credential expiry within 7 days (from the
lifetime chosen when connecting), recurring bills within 3 days or overdue, debt due dates within 3 days, and expense
budgets at 85%/100%. The expiry reminder can be edited without re-entering credentials.
Budget totals include posted transactions only. A recorded debt payment in the due month suppresses
that debt's upcoming reminder; confirm payment adequacy with the lender's statement.

Dismissals persist per event, month or sync episode. Conditions that resolve disappear; a new billing
period, budget threshold or failure after a successful sync can alert again. Delivery is in-app only,
without email, push messages or extra permissions. Imported activity, rules and dismissals are included
in the private JSON backup; credentials remain excluded.

## Scheduling and recovery

A Cloudflare Cron Trigger (`triggers.crons` in `wrangler.jsonc`) runs at `0 22 * * *` UTC (6 AM Manila).
Its handler in `cloudflare/worker.ts` calls the Worker's own `GET /api/cron/daily` with
`Authorization: Bearer $CRON_SECRET` through a service binding, so the job runs in the placed location
next to the database. Set `CRON_SECRET` as a Worker secret. Local `next dev` / `next start` and
`bun run preview` do not run the schedule; **Sync now** works on demand.

The job syncs enabled accounts and advances investment history before FX/prices and net-worth snapshots.
The route's `maxDuration` stays as the job's own 300-second budget: Cloudflare does not enforce it. A
request may keep running while the browser stays connected, but CPU time is what is limited (5 minutes
per request, set by `limits.cpu_ms` in `wrangler.jsonc`), and work started with `after()` gets about 30
seconds after the response. Each provider has an
atomic database lease and a one-minute cooldown. A failed request preserves its last successful
snapshot and records a safe error. Stale dates and missing valuations are visible on the page.
Pausing automatic sync retains saved balances and the inclusion setting. Disconnecting removes
credentials and current balances; it does not delete historical net-worth snapshots or revoke
the provider's token. Imported transaction history and its review decisions are also retained.

The account clients only make GET requests to fixed provider hosts, plus POST queries to Hyperliquid's
read-only `/info` endpoint (its API has no GET; nothing else may send a body, its `/exchange` endpoint
included). They refuse redirects, enforce timeouts and response-size limits, and never log request URLs
or raw provider errors. IBKR's
token-in-query API uses Node HTTPS directly to avoid Next's fetch URL instrumentation.

## Verification

Run `bun test`, `bun run lint`, `bun run typecheck`, and `bun run build`. Provider tests use
synthetic account data and injected transports, never real financial credentials. Live account
compatibility is confirmed by the first successful sync after entering real credentials.

The optional database integration test creates isolated synthetic records and removes them in a
`finally` block. Run it only against a development database:

```powershell
$env:FINANCE_DB_TESTS = '1'
bun --env-file=.env.local test lib/finance/imports/database.test.ts
```

It checks atomic conflicting imports, concurrent deduplication, concurrent posting/rule application,
Wise balance concurrency/rollback, and that re-importing a deleted posted entry never creates it again.
