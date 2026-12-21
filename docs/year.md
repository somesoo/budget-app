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

Pay is entered **net**, as it lands on the account. Each person starts from
their usual pay: the average of their latest three months with pay, one-offs
left out. A *change in pay* sets a new net amount from a month on (a raise, a
new job, pay after turning 26); the latest change before a month wins.

The app knows when Polish pay changes, so it can ask for the new amount at
the right month. For each person, enter the month they turn 26, the month
their student status ends, and the contract they're paid on:

- **Turning 26** ends the PIT relief for the young (*ulga dla młodych*):
  from the month after the birthday, pay is taxed. This covers contracts of
  employment and of mandate, not a business (B2B). The relief also stops
  above 85,528 zł earned in the year, which the app can't check from net pay.
- **The end of studies** matters on a **contract of mandate**: a student
  under 26 pays no ZUS or health contribution, and from the month after the
  status ends (or after turning 26, whichever is first) they start, and net
  pay drops noticeably. On a contract of employment it changes nothing.

Each such month shows as a heads-up with *Enter the new net pay*, until a
change for that person is entered within a month of it.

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
isn't a regular cost. Those are marked so you can add them under Regular
costs to be sure.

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
