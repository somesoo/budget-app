import { describe, expect, it } from 'vitest'
import type { BudgetPlan, Category, Expense, IncomeStep, RecurringCost, YearPersonFacts } from '../types'
import { invoiceHomePay, readInvoice } from './yearInvoice'
import { addYearAllocations, alternativeDeadline, paymentGap } from './yearFunding'
import type { PlanBaseline } from './planning'
import type { GoalSummary } from './savings'
import {
  billFunding,
  cashOutlook,
  dueDatesInYear,
  planningYear,
  pricierYear,
  setCategoryBase,
  payInMonth,
  payMilestones,
  raiseEffect,
  yearForecast,
  yearIncome,
  yearMonths,
} from './yearPlan'

const step = (person: string, from: string, net: number, reason: IncomeStep['reason'] = 'raise'): IncomeStep => ({
  person,
  from,
  net,
  reason,
  note: null,
})

describe('yearMonths', () => {
  it('lists January to December', () => {
    const m = yearMonths(2027)
    expect(m).toHaveLength(12)
    expect(m[0]).toBe('2027-01')
    expect(m[11]).toBe('2027-12')
  })
})

describe('payInMonth', () => {
  it('uses the usual pay until a step, then the latest step', () => {
    const steps = [step('a', '2027-03', 6000), step('a', '2027-10', 5400, 'turns_26')]
    expect(payInMonth('a', '2027-02', 5000, steps)).toBe(5000)
    expect(payInMonth('a', '2027-03', 5000, steps)).toBe(6000)
    expect(payInMonth('a', '2027-12', 5000, steps)).toBe(5400)
  })

  it('takes a step from before the year, and the later-entered of two in a month', () => {
    const steps = [step('a', '2026-06', 4000), step('a', '2027-05', 4500), step('a', '2027-05', 4600)]
    expect(payInMonth('a', '2027-01', null, steps)).toBe(4000)
    expect(payInMonth('a', '2027-05', null, steps)).toBe(4600)
  })

  it("ignores other people's steps and counts no history as nothing", () => {
    expect(payInMonth('b', '2027-05', null, [step('a', '2027-01', 9000)])).toBe(0)
  })
})

describe('yearIncome', () => {
  it('adds up per person and for the household', () => {
    const r = yearIncome({
      year: 2027,
      people: ['a', 'b'],
      basePay: { a: 5000, b: 2000 },
      steps: [step('a', '2027-07', 6000)],
    })
    expect(r.byPerson.a[5]).toBe(5000)
    expect(r.byPerson.a[6]).toBe(6000)
    expect(r.total[0]).toBe(7000)
    expect(r.yearTotal).toBe(6 * 7000 + 6 * 8000)
  })
})

describe('raiseEffect', () => {
  it('splits the extra a raise brings by the share saved', () => {
    const r = raiseEffect({
      year: 2027,
      people: ['a'],
      basePay: { a: 5000 },
      steps: [step('a', '2027-04', 6000)],
      saveShare: 50,
    })
    expect(r.perMonth.slice(0, 3)).toEqual([0, 0, 0])
    expect(r.extra).toBe(9 * 1000)
    expect(r.toSave).toBe(4500)
    expect(r.toSpend).toBe(4500)
  })

  it('counts only what a later cut leaves of the raise', () => {
    // raise to 6000 in April, then pay after turning 26 is 5400 from October:
    // the later step sets pay outright, so from October the raise adds nothing
    // over the pay without it (which is the same 5400 step)
    const r = raiseEffect({
      year: 2027,
      people: ['a'],
      basePay: { a: 5000 },
      steps: [step('a', '2027-04', 6000), step('a', '2027-10', 5400, 'turns_26')],
      saveShare: 100,
    })
    expect(r.extra).toBe(6 * 1000)
    expect(r.toSave).toBe(6000)
    expect(r.toSpend).toBe(0)
  })
})

describe('payMilestones', () => {
  const facts = (f: Partial<YearPersonFacts> & { person: string }): YearPersonFacts => ({
    turns26: null,
    studentUntil: null,
    contract: null,
    gross: null,
    pit2: true,
    ...f,
  })

  it('a student on a contract of mandate who finishes in June and turns 26 in September', () => {
    const m = payMilestones(2027, [facts({ person: 'me', contract: 'mandate', studentUntil: '2027-06', turns26: '2027-09' })], [])
    expect(m.map((x) => [x.kind, x.month])).toEqual([
      ['zus_starts', '2027-07'],
      ['pit_relief_ends', '2027-10'],
    ])
    expect(m.every((x) => x.needsStep && !x.covered)).toBe(true)
  })

  it('on a contract of employment, the end of studies changes nothing, turning 26 does', () => {
    const m = payMilestones(2027, [facts({ person: 'me', contract: 'employment', studentUntil: '2027-06', turns26: '2027-09' })], [])
    expect(m.map((x) => [x.kind, x.month, x.needsStep])).toEqual([
      ['student_ends_no_change', '2027-07', false],
      ['pit_relief_ends', '2027-10', true],
    ])
  })

  it('the student exemption ends at 26 even while still studying', () => {
    const m = payMilestones(2027, [facts({ person: 'w', contract: 'mandate', studentUntil: '2029-06', turns26: '2027-03' })], [])
    expect(m.map((x) => [x.kind, x.month])).toEqual([
      ['zus_starts', '2027-04'],
      ['pit_relief_ends', '2027-04'],
    ])
  })

  it('nothing for someone still studying and under 26 all year, or on B2B', () => {
    expect(
      payMilestones(2027, [
        facts({ person: 'w', contract: 'mandate', studentUntil: '2029-06', turns26: '2028-11' }),
        facts({ person: 'x', contract: 'b2b', turns26: '2027-05' }),
      ], []),
    ).toEqual([])
  })

  it('is covered once a step for that person is entered near the month', () => {
    const m = payMilestones(
      2027,
      [facts({ person: 'me', contract: 'employment', turns26: '2027-09' })],
      [step('me', '2027-09', 5400, 'turns_26'), step('other', '2027-10', 1)],
    )
    expect(m[0].covered).toBe(true)
  })

  it('a birthday in December moves the change into January, outside the year', () => {
    expect(payMilestones(2027, [facts({ person: 'me', contract: 'employment', turns26: '2027-12' })], [])).toEqual([])
  })
})

/* ---------- the forecast ---------- */


const category = (id: string, monthly_limit = 0): Category => ({
  id,
  name: id,
  color: '#3987e5',
  monthly_limit,
  sort_order: 0,
  archived: false,
  show_in_chart: true,
  kind: 'monthly',
  budget_total: null,
  starts_on: null,
  ends_on: null,
  goal_id: null,
  owner: null,
  spending_group: null,
})

const cost = (c: Partial<RecurringCost>): RecurringCost => ({
  id: 'rc',
  name: 'Car insurance',
  kind: 'bill',
  amount: 1200,
  every_months: 12,
  due_on: '2026-03-15',
  category_id: 'car',
  owner: null,
  archived: false,
  reviewed_on: null,
  note: null,
  auto_log: false,
  created_at: '2026-01-01T00:00:00Z',
  ...c,
})

// a year of history, Dec 2025 – Nov 2026: food steady at 1000, December 2025
// at 2500 (presents), car 200 a month
const months = Array.from({ length: 12 }, (_, i) => `${i === 0 ? '2025-12' : `2026-${String(i).padStart(2, '0')}`}`)
const baseline = (): PlanBaseline => ({
  months,
  categories: [
    { category: category('food'), history: months.map((m) => (m === '2025-12' ? 2500 : 1000)), typical: 1000, last: 1000, sameMonthLastYear: null },
    { category: category('car'), history: months.map(() => 200), typical: 200, last: 200, sameMonthLastYear: null },
  ],
  typicalIncome: 6000,
  incomeHistory: months.map(() => 6000),
})

const base = {
  year: 2027,
  now: '2026-12',
  categories: [category('food', 900), category('car', 150)],
  historyExpenses: [] as Expense[],
  recurring: [] as RecurringCost[],
  plans: [] as BudgetPlan[],
  income: Array(12).fill(6000),
  raisePerMonth: Array(12).fill(0),
  raiseSaveShare: 50,
  goals: [] as GoalSummary[],
  adjustments: [],
  inflation: 0,
  actuals: {},
}

describe('dueDatesInYear', () => {
  it('finds each due date in the year, from a date before or after it', () => {
    expect(dueDatesInYear({ due_on: '2026-03-15', every_months: 12 }, 2027)).toEqual(['2027-03-15'])
    expect(dueDatesInYear({ due_on: '2028-01-31', every_months: 6 }, 2027)).toEqual(['2027-01-31', '2027-07-31'])
    expect(dueDatesInYear({ due_on: '2026-11-10', every_months: 3 }, 2027)).toEqual(['2027-02-10', '2027-05-10', '2027-08-10', '2027-11-10'])
  })
})

describe('yearForecast', () => {
  it('reserves a single December peak for the stress scenario', () => {
    const f = yearForecast({ ...base, baseline: baseline() })
    expect(f.months[0].byCategory).toEqual({ food: 1000, car: 200 })
    expect(f.months[11].byCategory.food).toBe(1000)
    expect(pricierYear(f).months[11].byCategory.food).toBe(2500)
    expect(f.months[0].leftover).toBe(6000 - 1200)
    expect(f.totals.spending).toBe(12 * 1200)
    expect(f.short).toEqual([])
  })

  it('adds a yearly bill on its month, once', () => {
    const f = yearForecast({ ...base, baseline: baseline(), recurring: [cost({})] })
    expect(f.months[2].byCategory.car).toBe(1400)
    expect(f.months[3].byCategory.car).toBe(200)
    expect(f.events).toEqual([
      { month: '2027-03', kind: 'bill', name: 'Car insurance', amount: 1200, categoryId: 'car', refId: 'rc' },
    ])
  })

  it('grows by inflation from now', () => {
    const f = yearForecast({ ...base, baseline: baseline(), inflation: 12 })
    // twelve months from December 2026 to December 2027: the full 12%
    expect(f.months[11].byCategory.car).toBe(224)
  })

  it("a month's own plan wins: its limits, the default for the rest, its income and savings", () => {
    const plan: BudgetPlan = {
      month: '2027-02',
      income: 6500,
      savings: 1000,
      limits: { food: 800 },
      allocations: [],
      carryover: [],
      carryover_keep: 0,
      note: null,
      updated_at: '',
    }
    const m = yearForecast({ ...base, baseline: baseline(), plans: [plan] }).months[1]
    expect(m.planned).toBe(true)
    expect(m.byCategory).toEqual({ food: 800, car: 150 })
    expect(m.income).toBe(6500)
    expect(m.leftover).toBe(6500 - 950 - 1000)
  })

  it('funds goals before the due month and counts them toward the raise share', () => {
    const goal = {
      goal: { id: 'g', name: 'Laptop', target_amount: 3000, target_date: '2027-06-30', archived: false },
      remaining: 3000, status: { kind: 'on-track', neededPerMonth: 500 },
    } as unknown as GoalSummary
    const f = yearForecast({
      ...base,
      baseline: baseline(),
      raisePerMonth: [0, 0, 0, ...Array(9).fill(1000)],
      goals: [goal],
    })
    expect(f.months[0].savings).toBe(600)
    expect(f.months[3].savings).toBe(600)
    expect(f.funding[0].contributions[5]).toBe(0)
    expect(f.months[6].savings).toBe(500)
    expect(f.events.find((e) => e.kind === 'goal')).toMatchObject({ month: '2027-06', name: 'Laptop', amount: 3000 })
  })

  it('flags a month that comes up short, and adds adjustments', () => {
    const f = yearForecast({
      ...base,
      baseline: baseline(),
      adjustments: [{ month: '2027-08', category_id: null, amount: 7000, note: 'Wedding' }],
    })
    expect(f.months[7].other).toBe(7000)
    expect(f.short).toEqual(['2027-08'])
    expect(f.months[11].cumulative).toBe(f.totals.leftover)
  })

  it('a past month is what was logged', () => {
    const f = yearForecast({
      ...base,
      baseline: baseline(),
      now: '2027-03',
      actuals: { '2027-01': { spent: 1500, byCategory: { food: 1300, car: 200 }, income: 5800, saved: 300 } },
    })
    expect(f.months[0]).toMatchObject({ status: 'past', spending: 1500, income: 5800, savings: 300, leftover: 4000 })
    expect(f.months[2].status).toBe('current')
  })
})

describe('yearForecast: bills found in history', () => {
  const ex = (id: string, month: string, amount: number, note: string, category_id = 'food'): Expense => ({
    id,
    amount,
    category_id,
    person: 'a',
    note,
    expense_date: `${month}-10`,
    created_at: `${month}-10T00:00:00Z`,
  })

  it('finds a bill paid once a year ago, but not one paid every month', () => {
    const historyExpenses = [
      ex('1', '2026-05', 900, 'Festival tickets'),
      ...months.map((m, i) => ex(`r${i}`, m, 300, 'Groceries box')),
    ]
    const f = yearForecast({ ...base, baseline: baseline(), historyExpenses })
    expect(f.events.map((e) => [e.month, e.name, e.seenIn])).toEqual([['2027-05', 'Festival tickets', '2026-05']])
    // a question until answered: not counted on a guess
    expect(f.months[4].byCategory.food).toBe(1000)

    // "this year too": a change entered for it, counted, no longer asked
    const once = yearForecast({
      ...base,
      baseline: baseline(),
      historyExpenses,
      adjustments: [{ month: '2027-05', category_id: 'food', amount: 900, note: 'Festival tickets' }],
    })
    expect(once.events).toEqual([])
    expect(once.months[4].byCategory.food).toBe(1900)

    // "a one-off": not asked again
    const key = f.events[0].key!
    expect(yearForecast({ ...base, baseline: baseline(), historyExpenses, dismissed: [key] }).events).toEqual([])
  })
})

describe('pay worked out from gross', () => {
  const bubs: YearPersonFacts = {
    person: 'b',
    turns26: '2027-09',
    studentUntil: '2027-06',
    contract: 'mandate',
    gross: 11_367,
    pit2: true,
  }

  it('changes on its own as the year goes, and says when', () => {
    const income = yearIncome({ year: 2027, people: ['b'], basePay: { b: 11_367 }, steps: [], facts: [bubs] })
    const pay = income.byPerson.b
    expect(pay[0]).toBe(11_367)
    expect(pay[6]).toBeLessThan(pay[5]) // July: ZUS
    expect(pay[7]).toBeLessThan(pay[6]) // August: past the relief's limit
    const m = payMilestones(2027, [bubs], [], income)
    expect(m.map((x) => [x.kind, x.month, x.covered, x.needsStep])).toEqual([
      ['zus_starts', '2027-07', true, false],
      ['relief_limit', '2027-08', true, false],
      ['pit_relief_ends', '2027-10', true, false],
    ])
    expect(m[0]).toMatchObject({ before: 11_367, after: pay[6] })
  })

  it('a raise in gross is worked out too, and a net step still sets net outright', () => {
    const steps: IncomeStep[] = [
      { person: 'b', from: '2027-03', net: 0, gross: 13_000, reason: 'raise', note: null },
      { person: 'b', from: '2027-11', net: 7000, reason: 'other', note: null },
    ]
    const income = yearIncome({ year: 2027, people: ['b'], basePay: { b: 11_367 }, steps, facts: [bubs] })
    expect(income.byPerson.b[2]).toBe(13_000)
    expect(income.byPerson.b[10]).toBe(7000)
    expect(income.computed.b?.[10]).toBeNull()
    const r = raiseEffect({ year: 2027, people: ['b'], basePay: { b: 11_367 }, steps, facts: [bubs], saveShare: 50 })
    expect(r.perMonth[2]).toBe(13_000 - 11_367)
    expect(r.perMonth[10]).toBe(0)
  })

  it('without a gross, or on B2B, pay stays as entered', () => {
    const b2b = { ...bubs, contract: 'b2b' as const }
    const income = yearIncome({ year: 2027, people: ['b'], basePay: { b: 9000 }, steps: [], facts: [b2b] })
    expect(income.byPerson.b.every((x) => x === 9000)).toBe(true)
    expect(income.computed.b).toBeNull()
  })

  it('a change can move to another contract: same gross, worked out under the new one', () => {
    const steps: IncomeStep[] = [
      { person: 'b', from: '2027-07', net: 0, gross: 11_367, contract: 'employment', reason: 'new_job', note: null },
    ]
    const income = yearIncome({ year: 2027, people: ['b'], basePay: { b: 11_367 }, steps, facts: [bubs] })
    const mandate = yearIncome({ year: 2027, people: ['b'], basePay: { b: 11_367 }, steps: [], facts: [bubs] })
    // employment adds sickness insurance and has smaller costs of earning
    expect(income.byPerson.b[5]).toBe(11_367)
    expect(income.byPerson.b[6]).toBeLessThan(mandate.byPerson.b[6])
    // studies end in June and the move to employment comes in July: the move is the change, no separate heads-up
    const m = payMilestones(2027, [bubs], steps, income).map((x) => x.kind)
    expect(m).not.toContain('zus_starts')
    expect(m).not.toContain('student_ends_no_change')
    const later: IncomeStep[] = [{ ...steps[0], from: '2027-03' }]
    const m2 = payMilestones(2027, [bubs], later, yearIncome({ year: 2027, people: ['b'], basePay: { b: 11_367 }, steps: later, facts: [bubs] }))
    expect(m2.map((x) => x.kind)).toContain('student_ends_no_change')
    expect(m2.map((x) => x.kind)).not.toContain('zus_starts')
  })

  it('a move to B2B takes the net given', () => {
    const steps: IncomeStep[] = [{ person: 'b', from: '2027-10', net: 15_000, contract: 'b2b', reason: 'new_job', note: null }]
    const income = yearIncome({ year: 2027, people: ['b'], basePay: { b: 11_367 }, steps, facts: [bubs] })
    expect(income.byPerson.b[9]).toBe(15_000)
    expect(income.computed.b?.[9]).toBeNull()
    expect(income.computed.b?.[8]).not.toBeNull()
  })
})

describe('annual spending decisions', () => {
  it('switches the budget card and planner together in October', () => {
    expect(planningYear('2026-09')).toBe(2026)
    expect(planningYear('2026-10')).toBe(2027)
  })

  it('funds overlapping bills on time and stops after the last due month', () => {
    expect(billFunding('2027-01', [
      { month: '2027-03', amount: 100 },
      { month: '2027-01', amount: 150 },
      { month: '2026-12', amount: 500 },
    ])).toEqual([
      { month: '2027-01', amount: 184 },
      { month: '2027-02', amount: 33 },
      { month: '2027-03', amount: 33 },
    ])
    expect(billFunding('2027-12', [])).toEqual([])
  })

  it('counts a known bill once even when it made the same month expensive', () => {
    const b = baseline()
    b.categories[1].history[3] = 1400
    const f = yearForecast({
      ...base, baseline: b, recurring: [cost({})], inflation: 12,
      historyExpenses: [{
        id: 'x', category_id: 'car', amount: 1200, note: 'Car insurance',
        expense_date: '2026-03-15', created_at: '', person: 'a',
      }],
      paid: [{ recurring_id: 'rc', recurring_due: '2027-03-15' }],
      now: '2027-03',
    })
    expect(f.events).toHaveLength(1)
    expect(f.events[0].paid).toBe(true)
    expect(f.months[2].byCategory.car).toBe(1400)
    expect(b.categories[1].history[3]).toBe(1400)
  })

  it('does not reintroduce a dismissed purchase through a seasonal peak or stack it on confirmation', () => {
    const b = baseline()
    b.categories[0].history[5] = 2400
    const args = {
      ...base, baseline: b, historyExpenses: [{
        id: 'x', category_id: 'food', amount: 1400, note: '  PARTY ',
        expense_date: '2026-05-01', created_at: '', person: 'a',
      }],
    }
    const pending = yearForecast(args)
    expect(pending.months[4].byCategory.food).toBe(1000)
    expect(pending.events[0].key).toBe('food:party')
    const dismissed = yearForecast({ ...args, dismissed: ['food:party'] })
    expect(dismissed.months[4].byCategory.food).toBe(1000)
    expect(dismissed.events).toEqual([])
    const confirmed = yearForecast({ ...args, adjustments: [
      { month: '2027-05', category_id: 'food', amount: 1400, note: 'Party' },
    ] })
    expect(confirmed.months[4].byCategory.food).toBe(2400)
    expect(confirmed.events).toEqual([])
  })

  it('asks about a different payment even in the same category and month as a known bill', () => {
    const f = yearForecast({
      ...base, baseline: baseline(), recurring: [cost({})], historyExpenses: [{
        id: 'x', category_id: 'car', amount: 950, note: 'Tyres',
        expense_date: '2026-03-01', created_at: '', person: 'a',
      }],
    })
    expect(f.events.map((e) => e.name)).toEqual(['Car insurance', 'Tyres'])
  })

  it('starts from limits without history and counts monthly bills as a floor', () => {
    const f = yearForecast({
      ...base, baseline: { ...baseline(), months: [], categories: [] },
      recurring: [cost({ every_months: 1 }), cost({ id: 'food', category_id: 'food', every_months: 1, amount: 100 })],
    })
    expect(f.months[0].byCategory).toEqual({ food: 900, car: 1200 })
    expect(f.totals.spending).toBe(12 * 2100)
    expect(f.events).toEqual([])
  })

  it('can set, overwrite and clear monthly bases without losing one-offs or rare bills', () => {
    const entry = { month: '2027-03', category_id: 'car', note: 'Tyres', amount: 80 }
    const initial = setCategoryBase([entry], 'car', ['2027-02', '2027-03', '2027-04'], 300)
    const changed = setCategoryBase(initial, 'car', ['2027-03'], 0)
    const adjustments = setCategoryBase(changed, 'car', ['2027-04'], null)
    expect(adjustments).toHaveLength(3)
    const f = yearForecast({ ...base, baseline: baseline(), adjustments, recurring: [cost({})] })
    expect(f.months.slice(1, 4).map((m) => m.byCategory.car)).toEqual([300, 1280, 200])
  })

  it('keeps logged spending and never creates negative spending from a reduction', () => {
    const f = yearForecast({
      ...base, baseline: baseline(), now: '2027-01',
      adjustments: ['2027-01', '2027-02'].map((month) => ({ month, amount: -3000, category_id: null, note: null })),
      actuals: { '2027-01': { income: 1000, spent: 415, saved: 0, byCategory: { food: 415 } } },
    })
    expect(f.months[0].spending).toBe(415)
    expect(f.months[1].spending).toBe(0)
  })

  it('uses the deepest future cumulative gap, excluding past balances and later pay', () => {
    const f = yearForecast({
      ...base, baseline: baseline(), now: '2027-02',
      actuals: { '2027-01': { spent: 0, income: 10000, saved: 0, byCategory: {} } },
      income: [0, 1500, 700, 1100, ...Array(8).fill(6000)],
    })
    const outlook = cashOutlook(f.months)
    expect(outlook.reserve).toBe(300)
    expect(outlook.lowest).toBe('2027-04')
    expect(outlook.deficits.map((m) => m.month)).toEqual(['2027-03', '2027-04'])
    expect(cashOutlook(f.months.slice(4)).reserve).toBe(0)
  })

  it('recomputes balances and deficits under higher costs without mutating the plan', () => {
    const b = baseline()
    b.categories[0].history.splice(-6, 6, 1500, 1500, 1500, 1000, 1000, 1000)
    const f = yearForecast({ ...base, baseline: b, income: Array(12).fill(1300) })
    const high = pricierYear(f)
    expect(f.months[0].leftover).toBe(100)
    expect(high.months[0].leftover).toBe(-400)
    expect(high.months[0].byCategory.food).toBe(1500)
    expect(high.short).toContain('2027-01')
    expect(high.months[11].cumulative).toBe(high.totals.leftover)
    expect(high.totals.spending).toBe(f.totals.spendingHigh)
  })
})

describe('annual cash and deadlines', () => {
  const invoice = { amount: 12300, vatIncluded: 23, tax: 10, social: 1000, health: 700, costs: 200 }
  const goal = (id: string, remaining: number, due: string) => ({
    goal: { id, name: id, target_date: due + '-01', target_amount: remaining, archived: false },
    remaining,
  } as GoalSummary)

  it('keeps prior-year pay out of payroll limits while retaining other people and bonuses', () => {
    const row = { id: 'pay', person: 'p', income_date: '2026-12-29', for_month: '2027-01',
      note: null, amount: 7000, one_off: false, created_at: '' }
    const income = yearIncome({
      year: 2027, people: ['p', 'q'], basePay: { p: 0, q: 2000 }, steps: [],
      facts: [{ person: 'p', gross: 18000, contract: 'mandate', turns26: '2028-05', studentUntil: '2028-01', pit2: false }],
      logged: [row, { ...row, amount: 500, one_off: true }, { ...row, amount: 25, one_off: true, for_month: '2027-02' }],
    })
    expect(income.total.slice(0, 5)).toEqual([9500, 20025, 20000, 20000, 20000])
    expect(income.computed.p?.[0]).toBeNull()
    expect(income.computed.p?.[5]?.tax).toBeGreaterThan(0)
  })

  it('derives home pay from the saved invoice, even if the cached net is stale', () => {
    expect(readInvoice(JSON.parse(JSON.stringify(invoice)))).toEqual(invoice)
    expect(invoiceHomePay(invoice)).toBe(7100)
    expect(invoiceHomePay({ ...invoice, vatIncluded: 0 })).toBe(9170)
    const result = yearIncome({ year: base.year, people: ['a'], basePay: { a: 4000 },
      steps: [{ ...step('a', '2027-03', 12300), contract: 'b2b', invoice }] })
    expect(result.byPerson.a.slice(1, 4)).toEqual([4000, 7100, 7100])
    expect(readInvoice(null)).toBeUndefined()
    expect(readInvoice({})).toBeUndefined()
    for (const bad of [{ tax: -1 }, { costs: Infinity }, { social: 20000 }, { vatIncluded: 101 }]) {
      expect(readInvoice({ ...invoice, ...bad })).toBeUndefined()
    }
  })

  it('prioritises nearer dates, recovers spare capacity and discloses unmet targets', () => {
    const f = yearForecast({ ...base, baseline: baseline(), income: [1900, 1200, 1400, ...Array(9).fill(1200)],
      goals: [goal('later', 500, '2027-04'), goal('first', 600, '2027-03'), goal('now', 100, '2027-01')] })
    expect(f.funding.map((g) => [g.id, g.funded, g.gap])).toEqual([
      ['now', 0, 100], ['first', 600, 0], ['later', 300, 200],
    ])
    expect(f.months.slice(0, 3).map((m) => m.savings)).toEqual([700, 0, 200])
    expect(f.short).toEqual([])
  })

  it('counts planned deposits once, subtracting what was already posted this month', () => {
    const plan = { month: '2027-01', income: 3000, savings: 400, limits: {},
      allocations: [{ goal_id: 'bike', amount: 400, account_id: null }] } as BudgetPlan
    const f = yearForecast({ ...base, baseline: baseline(), now: '2027-01', plans: [plan],
      goals: [goal('bike', 600, '2027-03')],
      actuals: { '2027-01': { saved: 150, spent: 0, byCategory: {}, income: 0, goalDeposits: { bike: 150 } } },
    })
    expect(f.funding[0].contributions.slice(0, 3)).toEqual([250, 350, 0])
    expect(f.totals.savings).toBe(750)
  })

  it('shows the remaining pace for next year without exceeding available cash', () => {
    const f = yearForecast({ ...base, baseline: baseline(), income: Array(12).fill(1300),
      goals: [goal('later', 2200, '2028-06')], raisePerMonth: Array(12).fill(1000) })
    expect(f.funding[0]).toMatchObject({ funded: 1200, gap: 1000, nextPace: 200 })
    expect(f.totals.leftover).toBe(0)
    expect(f.months[0].raiseTopUp).toBe(0)
  })

  it('protects the cash buffer before both goal deposits and extra savings', () => {
    const f = yearForecast({ ...base, baseline: baseline(), income: Array(12).fill(2100),
      goals: [goal('trip', 800, '2027-02')], raisePerMonth: [4000, 4000],
      adjustments: ['2027-01', '2027-02'].map((month) =>
        ({ kind: 'buffer', month, amount: 350, category_id: null, note: null })) })
    expect(f.funding[0].gap).toBe(250)
    expect(f.months[0]).toMatchObject({ savings: 550, leftover: 350, raiseTopUp: 0 })
    expect(f.months[1]).toMatchObject({ savings: 550, leftover: 350, raiseTopUp: 550 })
  })

  it('imports only missing allocations into the space left by loan instalments', () => {
    const f = yearForecast({ ...base, baseline: baseline(), goals: [goal('trip', 800, '2027-02')] })
    const existing = [{ loan_id: 'loan', goal_id: 'trip', amount: 100, account_id: 'a' }]
    const imported = addYearAllocations(f.months[0], 0, f.funding, existing, () => 'b')
    expect(imported).toEqual([...existing, { goal_id: 'trip', account_id: 'b', amount: 700 }])
    expect(addYearAllocations(f.months[0], 0, f.funding, imported, () => 'b')).toEqual(imported)
    expect(existing).toHaveLength(1)
  })

  it('suggests a later deadline only after the remaining amount fits above the buffer', () => {
    const f = yearForecast({ ...base, baseline: baseline(), income: Array(12).fill(1500),
      goals: [goal('trip', 250, '2027-01')],
      adjustments: [{ kind: 'buffer', month: '2027-01', amount: 100, category_id: null, note: null }] })
    expect(alternativeDeadline(f.months, f.funding[0])).toBe('2027-03')
    expect(alternativeDeadline(f.months, { ...f.funding[0], gap: 5000 })).toBeNull()
    const tight = f.months.map((m, i) => i === 2 ? { ...m, leftover: -400 } : m)
    expect(alternativeDeadline(tight, f.funding[0])).toBe('2027-05')
    expect(f.funding[0].due).toBe('2027-01')
  })

  it('simulates one missing payment after pausing transfers and using prior balances', () => {
    const f = yearForecast({ ...base, baseline: baseline(), income: [1400, 4000, ...Array(10).fill(1200)],
      raisePerMonth: [0, 1000] })
    expect(paymentGap(f.months, 1, 3500)).toEqual({ need: 700, uncovered: 500 })
    expect(f.months[1].savings).toBe(500)
  })
})
