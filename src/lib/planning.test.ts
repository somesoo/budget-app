import { describe, expect, it } from 'vitest'
import type { BudgetPlan, Category, Expense, Income } from '../types'
import {
  sameCalendarMonth,
  draftFrom,
  evenShares,
  planBaseline,
  splitLeftover,
  type PlanBaseline,
} from './planning'

const baseline: PlanBaseline = { months: [], categories: [], typicalIncome: null, incomeHistory: [] }

const plan = (p: Partial<BudgetPlan>): BudgetPlan => ({
  month: '2026-10',
  income: 10_000,
  savings: 1_500,
  limits: {},
  allocations: [],
  carryover: [],
  carryover_keep: 0,
  note: null,
  updated_at: '2026-09-28T00:00:00Z',
  ...p,
})

describe('draftFrom', () => {
  it("drops a saved plan's lines to a deleted account, keeping the total", () => {
    const draft = draftFrom({
      source: 'defaults',
      categories: [],
      baseline,
      previousPlan: null,
      existing: plan({
        allocations: [
          { goal_id: null, account_id: 'ike', amount: 1_000 },
          { goal_id: null, account_id: 'gone', amount: 300 },
        ],
        carryover: [{ goal_id: 'trip', account_id: 'gone', share: 100 }],
      }),
      keepExisting: (a) => a.account_id !== 'gone',
    })
    expect(draft.allocations).toEqual([{ goal_id: null, account_id: 'ike', amount: 1_000 }])
    // the deleted line's 300 is now "other savings"
    expect(draft.savings).toBe(1_500)
    expect(draft.carryover).toEqual([])
  })

  it("carries last month's lines and leftover goal into a new plan", () => {
    const draft = draftFrom({
      source: 'previous',
      categories: [],
      baseline,
      previousPlan: plan({
        allocations: [
          { goal_id: 'trip', account_id: 'acc', amount: 500 },
          { goal_id: 'closed', account_id: 'acc', amount: 200 },
        ],
        carryover: [
          { goal_id: 'trip', account_id: 'acc', share: 60 },
          { goal_id: 'closed', account_id: 'acc', share: 40 },
        ],
      }),
      keepAllocation: (a) => a.goal_id !== 'closed',
    })
    expect(draft.allocations).toEqual([{ goal_id: 'trip', account_id: 'acc', amount: 500 }])
    // a closed goal's part goes to the goals still open
    expect(draft.carryover).toEqual([{ goal_id: 'trip', account_id: 'acc', share: 100 }])
  })
})

describe('splitting the leftover', () => {
  const c = (goal_id: string, share: number) => ({ goal_id, account_id: 'acc', share })

  it('evens shares out to whole percents adding up to 100', () => {
    expect(evenShares([c('a', 0), c('b', 0), c('c', 0)], true).map((x) => x.share)).toEqual([
      34, 33, 33,
    ])
    expect(evenShares([c('a', 62.5), c('b', 37.5)]).map((x) => x.share)).toEqual([63, 37])
  })

  it('splits whole złoty, the rounding going to the first goal', () => {
    expect(splitLeftover(1_000.8, [c('a', 34), c('b', 33), c('c', 33)])).toEqual([340, 330, 330])
    expect(splitLeftover(101, [c('a', 50), c('b', 50)])).toEqual([51, 50])
    expect(splitLeftover(500, [])).toEqual([])
  })

  it('takes set amounts first, then splits the rest by percent', () => {
    const fixed = (goal_id: string, amount: number) => ({ ...c(goal_id, 0), fixed: amount })
    expect(splitLeftover(1_000, [fixed('a', 300), c('b', 50), c('c', 50)])).toEqual([300, 350, 350])
    // set amounts only as far as the money goes
    expect(splitLeftover(400, [fixed('a', 300), fixed('b', 300)])).toEqual([300, 100])
    // with no percentages, the rest stays unassigned
    expect(splitLeftover(1_000, [fixed('a', 300)])).toEqual([300])
    // what's kept on the account comes off first
    expect(splitLeftover(1_000, [fixed('a', 300), c('b', 100)], 200)).toEqual([300, 500])
    expect(splitLeftover(150, [c('b', 100)], 200)).toEqual([0])
    // even shares leave set amounts alone
    expect(evenShares([fixed('a', 300), c('b', 0), c('c', 0)], true).map((x) => x.share)).toEqual([
      0, 50, 50,
    ])
  })
})

describe('planBaseline', () => {
  const income = (amount: number, date: string, one_off = false): Income => ({
    id: `${date}-${amount}`,
    amount,
    person: 'bubs',
    note: null,
    income_date: date,
    for_month: null,
    one_off,
    created_at: `${date}T08:00:00Z`,
  })
  const expense: Expense = {
    id: 'e1',
    amount: 100,
    category_id: 'food',
    person: 'bubs',
    note: null,
    expense_date: '2026-06-02',
    created_at: '2026-06-02T08:00:00Z',
  }

  it('leaves one-off money out of the typical income', () => {
    const b = planBaseline({
      target: '2026-08',
      expenses: [expense],
      incomes: [
        income(13_000, '2026-06-01'),
        income(13_000, '2026-07-01'),
        income(1_300, '2026-07-17', true),
      ],
      categories: [],
    })
    expect(b.typicalIncome).toBe(13_000)
    expect(b.incomeHistory).toEqual([13_000, 13_000])
  })

  it('skips months with nothing logged instead of counting them as zero', () => {
    const food = { ...expense, id: 'e2', expense_date: '2026-09-03', amount: 300 }
    const b = planBaseline({
      target: '2026-11',
      // June and September logged; July and August a gap in the record
      expenses: [{ ...expense, amount: 300 }, food],
      incomes: [],
      categories: [{ id: 'food' } as Category],
    })
    expect(b.months).toEqual(['2026-06', '2026-09'])
    expect(b.categories[0].typical).toBe(300)
  })
})

describe('sameCalendarMonth', () => {
  it('finds the latest month with the same calendar month', () => {
    const months = ['2025-12', '2026-01', '2026-02']
    expect(sameCalendarMonth(months, [900, 100, 200], '2027-12')).toBe(900)
    expect(sameCalendarMonth(months, [900, 100, 200], '2027-02')).toBe(200)
    expect(sameCalendarMonth(months, [900, 100, 200], '2027-05')).toBeNull()
  })
})

describe("draftFrom 'year'", () => {
  const c = (id: string, monthly_limit: number) =>
    ({ id, name: id, monthly_limit, archived: false, kind: 'monthly' }) as Category
  it("takes the year plan's forecast for the month, rounded up, and its income", () => {
    const draft = draftFrom({
      source: 'year',
      categories: [c('food', 900), c('new', 50)],
      baseline,
      previousPlan: null,
      yearMonth: { byCategory: { food: 1234 }, income: 8600 },
    })
    expect(draft.limits).toEqual({ food: 1240, new: 50 })
    expect(draft.income).toBe(8600)
  })
})
