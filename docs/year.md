# The year

Budget → *Plan the year* (in the running month), or `/year`. A calendar year
at a glance: what comes in, what the months are likely to cost, the big
bills, and the months that come up short. From October the screen opens on
the next year; the arrows reach a year back and a year ahead.

What you enter is saved for the whole household (migrations
`0024_year_plans.sql` and `0025_year_plan_dismissed.sql`) and can be changed any time. Edits are a draft until
*Save*; *Undo* drops them. The numbers themselves are worked out in the app
from the history every time (`src/lib/yearPlan.ts`), never by the AI.

## Pay through the year

Each person starts from their usual pay: the average of their latest three
months with pay, one-offs left out. For each person, enter the month they
turn 26, the month their student status ends, and the contract they're paid
on (months are picked from two lists, month and year: Safari has no month
picker).

**Gross pay.** On a contract of employment or of mandate, enter the gross
monthly pay, or press *Work out from … net* to find the gross that gives
today's usual net. The app then works out the net pay of every month by
Polish rules (`src/lib/plPay.ts`, 2026 rates): ZUS (pension 9.76%,
disability 1.5% up to the yearly cap, sickness 2.45% on employment only),
health 9%, costs of earning (250 zł a month on employment, 20% on mandate),
PIT 12% and 32% above 120,000 zł, 300 zł less a month with PIT-2. It shows
the result as runs ("Jan–Jun 6,400 zł · Jul–Sep 5,168 zł …"), and the
months the net changes as heads-ups with the amounts before and after:

- **Turning 26** ends the PIT relief for the young (*ulga dla młodych*):
  from the month after the birthday, pay is taxed (employment and mandate,
  not B2B).
- **The relief limit**: above 85,528 zł earned in the year, tax starts even
  before 26.
- **The end of studies** on a contract of mandate: a student under 26 pays
  no ZUS or health contribution; from the month after the status ends (or
  after turning 26) they start.

Bonuses, travel costs, PPK, a second job and the yearly tax return are not
counted: it is an estimate to check against a payslip.

**Recorded income.** For each person, regular pay in the income ledger
replaces that person's estimate in the assigned budget month. One-offs add
to it. A partial regular payment is treated as the entire pay until more
entries are logged. A salary received in the prior year for January uses
none of the new year's payroll limits. Otherwise gross payroll estimates
still drive the limits. A saved monthly plan with positive income takes
precedence over the projection. Past months show actuals.

**Net only.** Without gross or invoice assumptions pay is taken as entered, and
the same months show as heads-ups with *Enter the new net pay*, until a
change for that person is entered within a month of it.

A *change in pay* sets new pay from a month on (a raise, a new job), gross
when the person has gross pay, or net; the latest change before a month
wins. A change can also move the person to another contract from that
month (say, from mandate to employment): the gross is then worked out under
the new one, with the year's limits carried on; a move to B2B uses the amount available to the household.
Its reason (*Raise*, *New job*, *Turned 26*, *Other*) is a label; only
*Raise* counts in the raise card below.

## Business income

Edit an existing change with the pencil or add one from the first month of
business income. Choose take-home pay or invoice. For an invoice, enter
the VAT percentage included in the figure (zero if invoiced separately),
a tax reserve as a percentage of sales excluding VAT, social contributions,
health insurance and business costs. Enter another change when these vary.
This is a budget estimate without tax deductions or rules for eligibility.
The assumptions live in the optional `invoice` object on the income step.
Its `net` stores the calculated result for existing readers. Legacy B2B
changes stay at the recorded net and invite review until edited.

The payment delay preview pauses outstanding savings for that month and
shows both the immediate cash requirement and the gap after earlier planned
balances. It skips confirmed pay and saved monthly plans. It does not move
the payment into the following month or change any saved records.

## The raise

What the changes marked *Raise* add over the year, and how much of it to
save: 0–100%, half by default ("save half the raise"). Goal contributions count toward the chosen share.
Only the difference is added, capped at the available cash after the
monthly buffer. The buffer is stored as a `buffer` adjustment in each
editable month and remains part of its free balance. A later change (turning 26)
that sets pay lower counts against it.

## Reading the year

The Budget card shows the saved year's balance, the first short month and
any starting reserve needed. In the year screen, select a bar to see that
month's breakdown, add an expense or open an existing monthly plan.
Past months use logged amounts. A saved monthly plan supplies its category
limits, income and savings. In the running month the forecast cannot go
below spending already recorded. For past and current months with a plan
you can compare logged spending with the original limits.

The annual balance includes all twelve months. The reserve calculation
starts at zero in the first remaining month of the selected year. It carries
each month's income less spending and savings forward. The deepest negative
running balance is the minimum starting reserve. For example, +500, −800,
+900 needs 300 at the start, even though the year finishes positive.
No account balances or past surpluses are assumed. The calculation works
by month and cannot predict an overdraft between two paydays.

## Setting spending by category

Expand a category for a twelve-month breakdown. Set a monthly amount for
any range of remaining months, or restore automatic estimates for the range.
Past months and months with their own plans are skipped. Zero is a valid
amount. Each override is an entry with `kind: "base"`, a category, month
and amount in the existing `year_plans.adjustments` JSON array. Entries
without a kind are still one-off changes.

The automatic estimate uses the median of the latest three complete months,
or the category's default limit without history. A peak from just one prior year is used only in the higher-cost preview. Known monthly bills
in a category set a floor. Inflation applies to the variable part. A manual
amount replaces this estimate, including inflation and seasonality.
Less frequent bills and one-off changes are added separately. Costs with
no active category appear in the other spending line.

The higher-cost preview uses at least the 75th percentile of each category's
last six available months for automatic estimates. It recalculates the chart,
breakdowns, deficits and reserve while leaving saved inputs alone.

## Big expenses of the year

The card says what to do, in three parts:

- **Sure**: rarer regular bills and one-off changes still ahead, their
  total and a schedule starting in the first remaining month of the selected
  year. Each amount is spread through its due month. A bill marked paid
  drops out of this schedule. This assumes an empty fund. The funding amounts
  are not deducted again from the monthly balance.
- **To check**: big payments from a year ago that may come again
  (something with a note, paid once, in that calendar month, not a regular
  cost, from 500 zł and 5% of a usual month). They are **not counted** until
  answered: *Every year* adds a yearly regular cost, *Only in <year>* enters
  a one-off change in that month, *One-off* hides it for good (stored in
  `year_plans.dismissed`, migration `0025`). Restore dismissed questions to
  reconsider them. Detected amounts are removed from the historical category
  before calculating seasonality, so a confirmation adds them once.
  Creating a recurring bill saves it immediately, separately from the year
  draft.
- **Goals due this year**: savings, not spending; what they need a month
  is in the savings column.

## Funding deadlines

The planner starts with each active dated goal's remaining amount, after
money already saved and project purchases. Existing monthly allocations
count toward the goal after subtracting deposits already made this month.
Current deposits avoid counting the previous month's leftover twice.
Automatic contributions use available cash in deadline order. The last
eligible month is the one before the deadline. The planner spreads
payments across those months and uses spare capacity in earlier months
if later income falls short. Goals beyond this year receive a proportional
share and show the monthly pace needed from next January.

An unfunded goal is shown separately from cash deficits. Expand a goal for
its schedule. Alternative dates use the free balance after buffers and other
planned transfers, including later deficits. Each suggestion moves only
that one goal. The dashboard never changes a goal date automatically.

## Big planned purchases and one-off changes

A **big planned purchase is a goal with a date**: what it needs a month
shows as savings, and on its date it's paid from savings, not from the month.

A *one-off change* is something the history can't know: more (a wedding, a
new rent) or less spending in a month, in a category or not.

## From the year to the month

Save the year's forecast, even if you have no edits. In the month planner,
*Year plan* fills the category limits, income and savings target. Existing
allocations and loan instalments stay in place and set a lower bound for
savings. The import fills missing goal lines up to the remaining target.
Review the split if existing lines leave little room. The month planner warns about amounts outside category limits.
Assign a category in the year plan to transfer those amounts.

## Development

See the [annual planner roadmap and handoff](year-roadmap.md).
