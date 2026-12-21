# Annual planner — implementation and handoff

Start here when resuming work on /year. Read [the current behaviour](year.md),
run `git status -sb`, inspect `git diff` and the last commit. Continue at the
first unchecked item after checking what is already in the tree. Keep this
checklist current. The original baseline is 04337d4.

The goal is a credible monthly cash plan. A household should know how much
it can spend and save, which deadlines are at risk and how much liquid cash
it needs before its first invoice clears. A positive year total alone is
insufficient. Keep household amounts, exports and credentials out of Git.
On the original machine, private assumptions and the workbook location
are in the ignored file `year-handoff.local`.

## Delivery order and acceptance checks

- [x] **Income.** Reconcile each person's pay with entries assigned to that
  month, including pay received in December for January. Count one-offs
  once. Keep the second person's estimate. Preserve payroll limits when
  replacing a net amount and skip prior-year pay in the new tax year.
- [x] **B2B.** Edit existing pay changes. Explicitly distinguish home net
  from invoice amounts, VAT included, tax reserve, social, health and company
  costs. Show the resulting home amount and warn on ambiguous legacy values.
  Round trip the JSON without converting old net pay automatically.
- [x] **Spending.** Keep isolated peaks out of the usual forecast while
  retaining them in a stress test. Respect fixed costs and manual budgets.
- [x] **Savings.** Fund earlier deadlines first within disposable cash.
  Report unfunded goals, also those due after December. Account for planned
  allocations and past deposits once. Count the raise share toward the
  savings target and limit it to available cash.
- [x] **Dashboard.** Surface funding gaps, remaining pace, a missed first
  payment simulation and actions. Check the monthly import and Budget card.
- [x] **Verification.** Test boundary months, partial data, saved plans,
  high costs, editing and restoring drafts. Run the commands below.
- [ ] **Follow-up.** Per-goal priority, date and monthly overrides with
  simultaneous rescheduling. Single-goal date suggestions are available. Preview before applying to the savings module.
  Map debts to categories or separate payments explicitly. Check for overlap
  with recurring bills and instalments on loans from savings.
- [ ] **Follow-up.** Payment dates across year boundaries, opening cash,
  full scenario comparison, payroll rule updates and plan vs actual tracking.
  Retain the original plan for comparison when rolling forecasts forward.

## Code map and checks

- `src/hooks/useYearData.ts` feeds the year screen, budget card and month import.
- `src/lib/yearPlan.ts` owns the forecast. `src/lib/plPay.ts` handles payroll.
- `src/types/index.ts` and `src/hooks/useYearPlan.ts` define and decode JSON.
- `src/pages/YearPage.tsx`, `src/components/year/`, `src/locales/{pl,en}/year.json`.
- Run `npm test`, `npm run i18n -- --check`, `VERCEL_ENV=preview MIGRATE_PREVIEWS=0 npm run build`.
  Use synthetic data for UI checks. Save and Undo should operate on the
  annual draft. A calculation or preview must never write to Supabase.

## Checkpoint on 2026-12-21

The first six items are implemented. The new helpers are in
`src/lib/yearInvoice.ts` and `src/lib/yearFunding.ts`. Input and display
live in `InvoiceFields.tsx`, `PayCard.tsx` and `YearFunding.tsx`.
The buffer uses the existing adjustments JSON. No migration needed.

264 tests passed. Type checking, translation checks and the preview build
passed with the existing bundle size warning. A local Chromium smoke test
with a mocked backend checked Polish UI at 320, 390 and desktop widths,
B2B editing, Undo, save, reload, cash buffer, monthly import, the Budget
card, changing years and empty history. No production plan edits.

**Resume with the first follow-up.** Add a preview for per-goal dates,
priorities and fixed contributions, including an explicit way to fund an
overdue goal. Reuse fundYearGoals. Keep alternative dates independent until
the full set is recomputed. Verify two conflicting deadlines, an early
January goal, changes in income midyear and duplicate instalments. Compare
against the private workbook only after matching the category assumptions,
debt coverage and payment timing. Update this file at each checkpoint.
