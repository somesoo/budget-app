# The year

Budget → *Plan the year* (in the running month), or `/year`. A calendar year
at a glance: what comes in, what the months are likely to cost, the big
bills, and the months that come up short. From October the screen opens on
the next year; the arrows reach a year back and a year ahead.

What you enter is saved for the whole household (migration
`0024_year_plans.sql`) and can be changed any time. Edits are a draft until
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

**Net only.** Without gross (and always on B2B) pay is taken as entered, and
the same months show as heads-ups with *Enter the new net pay*, until a
change for that person is entered within a month of it.

A *change in pay* sets new pay from a month on (a raise, a new job), gross
when the person has gross pay, or net; the latest change before a month
wins. A change can also move the person to another contract from that
month (say, from mandate to employment): the gross is then worked out under
the new one, with the year's limits carried on; a move to B2B takes net pay.
Its reason (*Raise*, *New job*, *Turned 26*, *Other*) is a label; only
*Raise* counts in the raise card below.

## The raise

What the changes marked *Raise* add over the year, and how much of it to
save: 0–100%, half by default ("save half the raise"). The saved share is
counted as savings in each month it comes in. A later change (turning 26)
that sets pay lower counts against it.

## Month by month

For every monthly category, the forecast is the larger of:

- its **usual month** (the middle of its last three, so one big bill isn't
  expected again) grown by **inflation** from now, plus the **bills** known
  to fall due that month in it;
- what the **same calendar month** cost the last time, when that was clearly
  above usual (December's presents).

The bills are the regular costs paid less often than monthly (monthly ones
are already in the usual month), and **yearly bills found in history**:
something with a note paid once, in that calendar month a year ago, that
isn't a regular cost, and only from 500 zł and 5% of a usual month's
spending, so small one-off purchases (shoes, a gift) stay out. Those are
marked so you can add them under Regular costs to be sure.

*Big expenses of the year* lists them biggest first, or by month; monthly
bills without a category count in the months' spending but aren't listed.

A month with **its own plan** uses the plan's limits, income and savings.
A **past month** is what was logged. *Savings* for the rest is what dated
goals need a month to be on time plus the raise's saved share. *Left* is
income − spending − savings; months below zero are listed at the top.

Spending also shows a **pricier year**: each category at its 75th percentile
of the last six months instead of its usual month.

## Big expenses and one-off changes

The rarer regular bills, the yearly ones found in history, and the dates of
savings goals, month by month. A **big planned purchase is a goal with a
date**: what it needs a month shows as savings, and on its date it's paid
from savings, not from the month.

A *one-off change* is something the history can't know: more (a wedding, a
new rent) or less spending in a month, in a category or not.

## From the year to the month

In the month planner, *Year plan* (next to *Typical*) fills the limits and
the income with the year's forecast for that month, once the year has a
saved plan.
